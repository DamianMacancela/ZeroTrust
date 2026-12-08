/**
 * /api/webhook/paypal — Receptor de eventos de suscripción de PayPal.
 *
 * ⚠️  PROD | Verificación de firma criptográfica contra la API oficial de PayPal.
 *
 * Eventos manejados:
 *  - BILLING.SUBSCRIPTION.ACTIVATED   → Activa registro en Supabase
 *  - BILLING.SUBSCRIPTION.CANCELLED   → Marca suscripción como cancelada
 *  - BILLING.SUBSCRIPTION.SUSPENDED   → Suspende acceso
 *  - BILLING.SUBSCRIPTION.EXPIRED     → Expira acceso
 *  - PAYMENT.SALE.COMPLETED            → Log de pago recibido
 *  - PAYMENT.SALE.DENIED               → Alerta de fraude
 *
 * Seguridad:
 *  - Verificación de firma delegada a la API de PayPal (no HMAC local)
 *  - Idempotencia: upsert por subscription_id previene duplicados
 *  - PAYPAL_WEBHOOK_ID requerido (fail-secure si falta)
 *  - Nunca confiar en el body sin verificar firma primero
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export const runtime = 'nodejs';

const PAYPAL_API_BASE =
  process.env.NODE_ENV === 'production'
    ? 'https://api-m.paypal.com'
    : 'https://api-m.sandbox.paypal.com';

// ── Logging estructurado ─────────────────────────────────────────────────────

function log(
  level: 'INFO' | 'WARN' | 'ERROR',
  event: string,
  meta: Record<string, unknown> = {}
) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: 'paypal-webhook',
    event,
    ...meta,
  };
  if (level === 'ERROR') console.error(JSON.stringify(entry));
  else console.log(JSON.stringify(entry));
}

// ── Obtener Access Token de PayPal ──────────────────────────────────────────

async function getPayPalAccessToken(): Promise<string> {
  const clientId =
    process.env.PAYPAL_CLIENT_ID ??
    process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID ??
    null;
  const secret = process.env.PAYPAL_SECRET ?? null;

  if (!clientId || !secret) {
    throw new Error('Credenciales de PayPal no configuradas (PAYPAL_CLIENT_ID / PAYPAL_SECRET).');
  }

  const auth = Buffer.from(`${clientId}:${secret}`).toString('base64');
  const res = await fetch(`${PAYPAL_API_BASE}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });

  if (!res.ok) throw new Error(`Failed to get PayPal access token: ${res.status}`);
  const { access_token } = await res.json() as { access_token: string };
  return access_token;
}

// ── Verificación de firma contra la API oficial de PayPal ────────────────────
// Este método es más seguro que HMAC local porque PayPal valida la cadena completa
// incluyendo el certificado, timestamp y transmission_id.

async function verifyPayPalSignature(
  accessToken: string,
  reqHeaders: Record<string, string>,
  rawBody: string,
  webhookId: string
): Promise<boolean> {
  const res = await fetch(`${PAYPAL_API_BASE}/v1/notifications/verify-webhook-signature`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      auth_algo:       reqHeaders['paypal-auth-algo'],
      cert_url:        reqHeaders['paypal-cert-url'],
      transmission_id: reqHeaders['paypal-transmission-id'],
      transmission_sig: reqHeaders['paypal-transmission-sig'],
      transmission_time: reqHeaders['paypal-transmission-time'],
      webhook_id:      webhookId,
      webhook_event:   JSON.parse(rawBody),
    }),
  });

  if (!res.ok) {
    log('ERROR', 'webhook.verify_api_error', { status: res.status });
    return false;
  }

  const result = await res.json() as { verification_status: string };
  return result.verification_status === 'SUCCESS';
}

// ── GET: Healthcheck del endpoint ────────────────────────────────────────────

export async function GET() {
  const isConfigured =
    !!(process.env.PAYPAL_WEBHOOK_ID) &&
    !!(process.env.PAYPAL_CLIENT_ID ?? process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID) &&
    !!(process.env.PAYPAL_SECRET);

  return NextResponse.json({
    status:    'active',
    endpoint:  'PayPal Webhook Handler',
    ready:     isConfigured,
    message:   'Este endpoint está activo y escucha peticiones POST enviadas por PayPal.',
    timestamp: new Date().toISOString(),
  });
}

// ── POST: Recibir y procesar eventos de PayPal ───────────────────────────────

export async function POST(req: NextRequest) {
  const webhookId = process.env.PAYPAL_WEBHOOK_ID ?? null;

  if (!webhookId) {
    log('ERROR', 'webhook.config_missing', { hasWebhookId: false });
    return NextResponse.json({ error: 'Webhook no configurado.' }, { status: 500 });
  }

  // 1. Leer body raw ANTES de cualquier parseo (necesario para verificar firma)
  const rawBody = await req.text();

  // 2. Verificar firma contra la API oficial de PayPal
  try {
    const accessToken = await getPayPalAccessToken();
    const headers: Record<string, string> = {
      'paypal-auth-algo':       req.headers.get('paypal-auth-algo')       ?? '',
      'paypal-cert-url':        req.headers.get('paypal-cert-url')        ?? '',
      'paypal-transmission-id': req.headers.get('paypal-transmission-id') ?? '',
      'paypal-transmission-sig': req.headers.get('paypal-transmission-sig') ?? '',
      'paypal-transmission-time': req.headers.get('paypal-transmission-time') ?? '',
    };

    const isValid = await verifyPayPalSignature(accessToken, headers, rawBody, webhookId);

    if (!isValid) {
      log('ERROR', 'webhook.signature_invalid', {
        transmissionId: headers['paypal-transmission-id'],
        ip: req.headers.get('x-forwarded-for') ?? 'unknown',
      });
      return NextResponse.json({ error: 'Firma de webhook inválida.' }, { status: 400 });
    }
  } catch (authErr) {
    log('ERROR', 'webhook.auth_failed', { error: String(authErr) });
    return NextResponse.json({ error: 'Error de autenticación con PayPal.' }, { status: 502 });
  }

  // 3. Parsear evento
  let event: Record<string, unknown>;
  try {
    event = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Body JSON inválido.' }, { status: 400 });
  }

  const eventType = event.event_type as string;
  const eventId   = event.id         as string;
  const resource  = (event.resource  as Record<string, unknown>) ?? {};

  log('INFO', 'webhook.received', { eventType, eventId });

  // 4. Procesar evento (idempotente — upsert por subscription_id)
  try {
    const supabase = getSupabaseAdmin();

    // ── Suscripción activada ─────────────────────────────────────────────────
    if (eventType === 'BILLING.SUBSCRIPTION.ACTIVATED') {
      const subscriptionId   = resource.id as string;
      const subscriberEmail  = (resource.subscriber as Record<string, string>)?.email_address;
      const planId           = resource.plan_id as string;

      if (!subscriptionId) {
        log('WARN', 'webhook.missing_subscription_id', { eventType });
        return NextResponse.json({ received: true, note: 'No subscription ID' });
      }

      const { error: dbErr } = await supabase
        .from('paypal_subscriptions')
        .upsert(
          {
            subscription_id: subscriptionId,
            email:           subscriberEmail ?? null,
            plan_id:         planId          ?? null,
            status:          'ACTIVE',
            updated_at:      new Date().toISOString(),
          },
          { onConflict: 'subscription_id' }
        );

      if (dbErr) {
        log('ERROR', 'webhook.db_upsert_failed', { code: dbErr.code, msg: dbErr.message, eventType });
        return NextResponse.json({ error: 'Error de base de datos.' }, { status: 500 });
      }

      log('INFO', 'subscription.activated', { subscriptionId, email: subscriberEmail });
    }

    // ── Suscripción cancelada / suspendida / expirada ────────────────────────
    if (
      eventType === 'BILLING.SUBSCRIPTION.CANCELLED' ||
      eventType === 'BILLING.SUBSCRIPTION.SUSPENDED' ||
      eventType === 'BILLING.SUBSCRIPTION.EXPIRED'
    ) {
      const subscriptionId = resource.id as string;
      const newStatus = eventType.split('.').pop() ?? 'CANCELLED'; // CANCELLED | SUSPENDED | EXPIRED

      const { error: dbErr } = await supabase
        .from('paypal_subscriptions')
        .update({ status: newStatus, updated_at: new Date().toISOString() })
        .eq('subscription_id', subscriptionId);

      if (dbErr) log('ERROR', 'subscription.update_failed', { code: dbErr.code });
      else log('INFO', 'subscription.deactivated', { subscriptionId, newStatus });
    }

    // ── Pago completado (ciclo de facturación) ───────────────────────────────
    if (eventType === 'PAYMENT.SALE.COMPLETED') {
      const saleId   = resource.id as string;
      const amount   = (resource.amount as Record<string, string>)?.total;
      const currency = (resource.amount as Record<string, string>)?.currency;
      log('INFO', 'payment.completed', { saleId, amount, currency });
    }

    // ── Pago denegado (alerta de fraude) ─────────────────────────────────────
    if (eventType === 'PAYMENT.SALE.DENIED') {
      const saleId = resource.id as string;
      log('ERROR', 'payment.denied', { saleId });
    }

  } catch (handlerErr) {
    log('ERROR', 'webhook.handler_exception', {
      eventType,
      error: handlerErr instanceof Error ? handlerErr.message : String(handlerErr),
    });
    return NextResponse.json({ error: 'Error interno al procesar el evento.' }, { status: 500 });
  }

  return NextResponse.json({ received: true, eventType });
}
