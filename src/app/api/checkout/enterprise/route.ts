/**
 * /api/checkout/enterprise — Checkout Enterprise vía Strategy Pattern.
 *
 * Selecciona automáticamente la pasarela activa según ACTIVE_PAYMENT_GATEWAY.
 * Soporta bypass directo via DIRECT_CHECKOUT_URL para gateways externos.
 *
 * Actualmente el gateway activo es PayPal (botón en el frontend).
 * Este endpoint se usa para el checkout vía link (WhatsApp, email) sin el SDK.
 */

import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

// GET: Redirección directa al checkout (compatible con <a href> y window.location)
export async function GET(req: NextRequest) {
  // 1. Bypass directo a URL externa si se define (Gumroad, PayPhone, etc.)
  const directUrl = process.env.DIRECT_CHECKOUT_URL ?? null;
  if (directUrl) {
    return NextResponse.redirect(directUrl, 303);
  }

  // 2. Intentar LemonSqueezy si está configurado
  const lsApiKey    = process.env.LEMONSQUEEZY_API_KEY   ?? null;
  const lsStoreId   = process.env.LEMONSQUEEZY_STORE_ID  ?? null;
  const lsVariantId = process.env.LEMONSQUEEZY_VARIANT_ID ?? null;

  if (lsApiKey && lsStoreId && lsVariantId) {
    try {
      const { lemonSqueezySetup, createCheckout } = await import('@lemonsqueezy/lemonsqueezy.js');
      lemonSqueezySetup({ apiKey: lsApiKey });

      const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? new URL('/', req.url).origin;
      const { data, error } = await createCheckout(lsStoreId, lsVariantId, {
        checkoutOptions: { embed: false, media: false, buttonColor: '#0EA5E9' },
        checkoutData:    { custom: { source: 'enterprise-link' } },
      } as Parameters<typeof createCheckout>[2]);

      if (!error && data?.data?.attributes?.url) {
        return NextResponse.redirect(data.data.attributes.url, 303);
      }
      console.error('[CHECKOUT_ENTERPRISE] LemonSqueezy error:', error);
    } catch (err) {
      console.error('[CHECKOUT_ENTERPRISE] LemonSqueezy exception:', err instanceof Error ? err.message : err);
    }
  }

  // 3. Fallback: redirigir a la landing con anchor de pricing (el usuario usa el botón PayPal)
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? new URL('/', req.url).origin;
  console.warn('[CHECKOUT_ENTERPRISE] No hay gateway configurado. Redirigiendo a landing.');
  return NextResponse.redirect(`${appUrl}/#adquisicion`, 303);
}
