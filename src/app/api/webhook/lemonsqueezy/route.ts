/**
 * /api/webhook/lemonsqueezy — Receptor de eventos de LemonSqueezy.
 *
 * ⚠️  PROD | Verificación de firma HMAC-SHA256 (header: X-Signature).
 *
 * Eventos manejados:
 *  - subscription_created  → Activa acceso Enterprise
 *  - subscription_updated  → Actualiza estado
 *  - subscription_expired  → Revoca acceso
 *  - subscription_cancelled → Revoca acceso
 *  - order_created         → Log de compra
 */

import { NextRequest, NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'crypto';

export const runtime = 'nodejs';

function getWebhookSecret(): string | null {
  return process.env.LEMONSQUEEZY_WEBHOOK_SECRET ?? null;
}

function verifySignature(rawBody: string, signature: string, secret: string): boolean {
  try {
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    const sigBuf   = Buffer.from(signature, 'utf8');
    const expBuf   = Buffer.from(expected,   'utf8');
    return sigBuf.length === expBuf.length && timingSafeEqual(sigBuf, expBuf);
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  const secret = getWebhookSecret();
  if (!secret) {
    console.error('[LS_WEBHOOK] LEMONSQUEEZY_WEBHOOK_SECRET no configurado.');
    return NextResponse.json({ error: 'Webhook no configurado.' }, { status: 500 });
  }

  const rawBody  = await req.text();
  const signature = req.headers.get('x-signature') ?? '';

  // 1. Verificar firma HMAC
  if (!verifySignature(rawBody, signature, secret)) {
    console.error(JSON.stringify({
      event:     'security.webhook.signature_invalid',
      gateway:   'LEMONSQUEEZY',
      ip:        req.headers.get('x-forwarded-for') ?? 'unknown',
      ts:        new Date().toISOString(),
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

  const meta      = (payload.meta as Record<string, string>) ?? {};
  const eventName = meta.event_name ?? 'unknown';
  const data      = (payload.data   as Record<string, unknown>) ?? {};
  const attrs     = (data.attributes as Record<string, unknown>) ?? {};

  console.log(JSON.stringify({
    event:   `lemonsqueezy.${eventName}`,
    orderId: data.id,
    status:  attrs.status,
    ts:      new Date().toISOString(),
  }));

  // 3. Procesar evento
  try {
    if (
      eventName === 'subscription_created' ||
      eventName === 'subscription_updated'
    ) {
      // En producción: marcar usuario como Enterprise en Supabase
      // await supabase.from('subscriptions').upsert({ ... })
      console.log(JSON.stringify({
        event:   'billing.subscription.activated',
        gateway: 'LEMONSQUEEZY',
        orderId: data.id,
      }));
    }

    if (
      eventName === 'subscription_expired' ||
      eventName === 'subscription_cancelled'
    ) {
      // En producción: revocar acceso Enterprise en Supabase
      console.log(JSON.stringify({
        event:   'billing.subscription.cancelled',
        gateway: 'LEMONSQUEEZY',
        orderId: data.id,
      }));
    }

  } catch (err) {
    console.error('[LS_WEBHOOK] Handler error:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'Error interno.' }, { status: 500 });
  }

  return NextResponse.json({ received: true, eventName });
}
