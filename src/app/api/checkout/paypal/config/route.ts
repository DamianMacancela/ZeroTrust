/**
 * /api/checkout/paypal/config — Expone el PayPal Client ID al frontend.
 *
 * El Client ID no es un secreto (aparece en el HTML público del SDK de PayPal),
 * pero NUNCA debe estar hardcodeado en el código fuente.
 * Este endpoint permite que el frontend lo obtenga de forma dinámica
 * desde la variable de entorno del servidor.
 *
 * Seguridad:
 * - Solo expone el Client ID (público), NUNCA el Secret
 * - Retorna 503 si la variable no está configurada (fail-secure)
 */

import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function GET() {
  // Soporta tanto la variable pública (browser) como la privada (server-only)
  const clientId =
    process.env.PAYPAL_CLIENT_ID ??
    process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID ??
    null;

  const planId =
    process.env.PAYPAL_PLAN_ID ??
    process.env.NEXT_PUBLIC_PAYPAL_PLAN_ID ??
    null;

  if (!clientId) {
    console.error('[PAYPAL_CONFIG] PAYPAL_CLIENT_ID no configurado en variables de entorno.');
    return NextResponse.json(
      { error: 'Pasarela de pago no configurada. Contacte al administrador.' },
      { status: 503 }
    );
  }

  return NextResponse.json({ clientId, planId });
}
