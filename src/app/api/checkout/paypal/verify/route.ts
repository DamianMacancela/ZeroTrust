/**
 * /api/checkout/paypal/verify — Verifica una suscripción PayPal y activa acceso Enterprise.
 *
 * ⚠️  CORRECCIÓN CRÍTICA: Este endpoint verifica SUSCRIPCIONES (plan recurrente),
 *     NO órdenes de pago único. El SDK de PayPal en el frontend usa
 *     `createSubscription` → `onApprove(data)` donde `data.subscriptionID` es un
 *     ID del tipo "I-XXXXXXXXXXX" (Billing Agreement).
 *
 * El endpoint anterior usaba `/v2/checkout/orders/{orderID}` que es INCOMPATIBLE
 * con suscripciones. Este error hacía que el usuario pagara pero nunca recibiera acceso.
 *
 * Flujo correcto:
 *  1. Frontend llama a actions.subscription.create({ plan_id })
 *  2. Usuario aprueba en PayPal
 *  3. onApprove({ subscriptionID }) → POST /api/checkout/paypal/verify
 *  4. Backend consulta /v1/billing/subscriptions/{subscriptionID}
 *  5. Si status === 'ACTIVE' → emite cookie Enterprise HMAC firmada
 *  6. Frontend recibe { success: true } → activa isProActive
 *
 * Seguridad:
 * - Verificación del estado directamente contra la API de PayPal (no se confía en el cliente)
 * - Cookie httpOnly + secure + sameSite=strict
 * - HMAC-SHA256 sobre 'enterprise_active' — imposible de forjar sin el secret
 * - Fail-secure: si faltan credenciales → 503 (no activa acceso)
 */

import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createHmac } from 'crypto';

export const runtime = 'nodejs';

const PAYPAL_API_BASE =
  process.env.NODE_ENV === 'production'
    ? 'https://api-m.paypal.com'
    : 'https://api-m.sandbox.paypal.com';

// ── Helpers ──────────────────────────────────────────────────────────────────

function getPayPalCredentials(): { clientId: string; secret: string } | null {
  const clientId =
    process.env.PAYPAL_CLIENT_ID ??
    process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID ??
    null;
  const secret = process.env.PAYPAL_SECRET ?? null;

  if (!clientId || !secret) return null;
  return { clientId, secret };
}

async function getAccessToken(clientId: string, secret: string): Promise<string> {
  const auth = Buffer.from(`${clientId}:${secret}`).toString('base64');
  const res = await fetch(`${PAYPAL_API_BASE}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`PayPal auth failed (${res.status}): ${text}`);
  }
  const { access_token } = await res.json() as { access_token: string };
  return access_token;
}

// ── POST /api/checkout/paypal/verify ────────────────────────────────────────

export async function POST(req: NextRequest) {
  // 1. Obtener credenciales — fail-secure si faltan
  const creds = getPayPalCredentials();
  if (!creds) {
    console.error('[PAYPAL_VERIFY] Credenciales de PayPal no configuradas en variables de entorno.');
    return NextResponse.json(
      { error: 'Pasarela de pago no configurada. Contacte al administrador.' },
      { status: 503 }
    );
  }

  const usageSecret = process.env.USAGE_HMAC_SECRET ?? null;
  if (!usageSecret) {
    console.error('[PAYPAL_VERIFY] USAGE_HMAC_SECRET no configurado.');
    return NextResponse.json(
      { error: 'Configuración interna incompleta.' },
      { status: 503 }
    );
  }

  // 2. Parsear body — esperamos { subscriptionID }
  let subscriptionID: string | undefined;
  try {
    const body = await req.json() as { subscriptionID?: string };
    subscriptionID = body.subscriptionID;
  } catch {
    return NextResponse.json({ error: 'Body JSON inválido.' }, { status: 400 });
  }

  if (!subscriptionID || typeof subscriptionID !== 'string') {
    return NextResponse.json(
      { error: 'Se requiere el campo subscriptionID.' },
      { status: 400 }
    );
  }

  // Sanitizar — los subscription IDs de PayPal tienen el formato "I-XXXXXXXXXXXX"
  if (!/^I-[A-Z0-9]{10,20}$/.test(subscriptionID)) {
    console.error(`[PAYPAL_VERIFY] subscriptionID con formato inválido: ${subscriptionID}`);
    return NextResponse.json(
      { error: 'ID de suscripción con formato inválido.' },
      { status: 400 }
    );
  }

  try {
    // 3. Obtener access token de PayPal
    const accessToken = await getAccessToken(creds.clientId, creds.secret);

    // 4. Consultar el estado de la suscripción directamente en PayPal
    //    (Endpoint: GET /v1/billing/subscriptions/{id})
    const subRes = await fetch(`${PAYPAL_API_BASE}/v1/billing/subscriptions/${subscriptionID}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
    });

    if (!subRes.ok) {
      const errText = await subRes.text();
      console.error(`[PAYPAL_VERIFY] Error al consultar suscripción (${subRes.status}): ${errText}`);
      return NextResponse.json(
        { error: 'No se pudo verificar la suscripción con PayPal.' },
        { status: 502 }
      );
    }

    const subData = await subRes.json() as {
      id: string;
      status: string;
      plan_id?: string;
      subscriber?: { email_address?: string };
      billing_info?: { last_payment?: { amount?: { value?: string } } };
    };

    // 5. Verificar que la suscripción esté activa o aprobada
    //    PayPal usa 'ACTIVE' para suscripciones en curso y 'APPROVED' si fue aprobada recientemente en checkout
    if (subData.status !== 'ACTIVE' && subData.status !== 'APPROVED') {
      console.warn(`[PAYPAL_VERIFY] Suscripción ${subscriptionID} no está activa. Estado: ${subData.status}`);
      return NextResponse.json(
        { error: `La suscripción no está activa. Estado actual: ${subData.status}` },
        { status: 403 }
      );
    }

    // 6. Emitir cookie Enterprise firmada con HMAC
    const sig = createHmac('sha256', usageSecret).update('enterprise_active').digest('hex');
    const cookiePayload = Buffer.from(
      JSON.stringify({
        status:         'active',
        sig,
        subscriptionId: subscriptionID,
        planId:         subData.plan_id ?? '',
        email:          subData.subscriber?.email_address ?? '',
        activatedAt:    new Date().toISOString(),
      })
    ).toString('base64');

    const cookieStore = await cookies();
    cookieStore.set('grc_enterprise_token', cookiePayload, {
      httpOnly: true,
      secure:   process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge:   60 * 60 * 24 * 365, // 1 año — la renovación real la gestiona el webhook
      path:     '/',
    });

    console.log(JSON.stringify({
      event:          'billing.subscription.activated',
      subscriptionId: subscriptionID,
      planId:         subData.plan_id,
      ts:             new Date().toISOString(),
    }));

    return NextResponse.json({
      success:        true,
      message:        'Suscripción verificada. Acceso Enterprise activado.',
      subscriptionId: subscriptionID,
    });

  } catch (err) {
    console.error('[PAYPAL_VERIFY] Excepción inesperada:', err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: 'Error interno al verificar el pago.' },
      { status: 500 }
    );
  }
}
