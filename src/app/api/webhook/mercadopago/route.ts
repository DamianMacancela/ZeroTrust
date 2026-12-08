/**
 * /api/webhook/mercadopago — Receptor de eventos de MercadoPago.
 *
 * ⚠️  PROD | Verificación de firma HMAC-SHA256 (header: x-signature).
 *
 * MercadoPago envía la firma en el formato:
 *   x-signature: ts=<timestamp>,v1=<hmac_hex>
 *
 * La cadena a firmar es: "id:<payment_id>;request-id:<header_x-request-id>;ts:<ts>"
 *
 * Referencia: https://www.mercadopago.com/developers/en/docs/your-integrations/notifications/webhooks
 */

import { NextRequest, NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'crypto';

export const runtime = 'nodejs';

function getWebhookSecret(): string | null {
  return process.env.MERCADOPAGO_WEBHOOK_SECRET ?? null;
}

/** Verifica la firma HMAC de MercadoPago según su protocolo oficial */
function verifyMercadoPagoSignature(
  req: NextRequest,
  rawBody: string,
  secret: string
): boolean {
  try {
    const xSignature  = req.headers.get('x-signature')  ?? '';
    const xRequestId  = req.headers.get('x-request-id') ?? '';

    // Parsear "ts=XXXX,v1=YYYY"
    const parts: Record<string, string> = {};
    xSignature.split(',').forEach(part => {
      const [k, v] = part.split('=');
      if (k && v) parts[k.trim()] = v.trim();
    });

    const ts  = parts['ts']  ?? '';
    const sig = parts['v1'] ?? '';
    if (!ts || !sig) return false;

    // Extraer el ID del recurso del body
    let resourceId = '';
    try {
      const body = JSON.parse(rawBody) as { data?: { id?: string } };
      resourceId = String(body.data?.id ?? '');
    } catch { /* ignore */ }

    // Construir la cadena a firmar según la spec de MercadoPago
    const manifest = `id:${resourceId};request-id:${xRequestId};ts:${ts}`;
    const expected = createHmac('sha256', secret).update(manifest).digest('hex');

    const sigBuf = Buffer.from(sig,      'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    return sigBuf.length === expBuf.length && timingSafeEqual(sigBuf, expBuf);
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  const secret = getWebhookSecret();
  if (!secret) {
    console.error('[MP_WEBHOOK] MERCADOPAGO_WEBHOOK_SECRET no configurado.');
    return NextResponse.json({ error: 'Webhook no configurado.' }, { status: 500 });
  }

  const rawBody = await req.text();

  // 1. Verificar firma
  if (!verifyMercadoPagoSignature(req, rawBody, secret)) {
    console.error(JSON.stringify({
      event:   'security.webhook.signature_invalid',
      gateway: 'MERCADOPAGO',
      ip:      req.headers.get('x-forwarded-for') ?? 'unknown',
      ts:      new Date().toISOString(),
    }));
    return NextResponse.json({ error: 'Firma inválida.' }, { status: 400 });
  }

  // 2. Parsear evento
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Body JSON inválido.' }, { status: 400 });
  }

  const action = (payload.action as string) ?? 'unknown';
  const data   = (payload.data   as Record<string, string>) ?? {};

  console.log(JSON.stringify({
    event:   `mercadopago.${action}`,
    id:      data.id,
    ts:      new Date().toISOString(),
  }));

  if (action === 'payment.created' || action === 'payment.updated') {
    // En producción: consultar la API de MP con el payment ID para verificar el estado
    // y activar el acceso Enterprise si el pago está aprobado.
    console.log(JSON.stringify({ event: 'billing.payment.received', gateway: 'MERCADOPAGO', id: data.id }));
  }

  return NextResponse.json({ received: true, action });
}
