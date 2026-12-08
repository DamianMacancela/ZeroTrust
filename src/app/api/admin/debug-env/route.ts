/**
 * /api/admin/debug-env — Debug de variables de entorno (SOLO ADMIN).
 *
 * ⚠️  PROTEGIDO: Requiere x-admin-token = ADMIN_SECRET_TOKEN (middleware.ts)
 * Nunca expone los valores reales de secretos — solo muestra si están presentes.
 */

import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function GET() {
  // El middleware ya verificó el token admin antes de llegar aquí
  const vars = [
    'PAYPAL_CLIENT_ID',
    'NEXT_PUBLIC_PAYPAL_CLIENT_ID',
    'PAYPAL_SECRET',
    'PAYPAL_WEBHOOK_ID',
    'NEXT_PUBLIC_PAYPAL_PLAN_ID',
    'STRIPE_SECRET_KEY',
    'STRIPE_PRICE_ID_PRO',
    'STRIPE_WEBHOOK_SECRET',
    'SUPABASE_SERVICE_ROLE_KEY',
    'NEXT_PUBLIC_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    'USAGE_HMAC_SECRET',
    'AUDIT_INTERNAL_SECRET',
    'LEMONSQUEEZY_API_KEY',
    'LEMONSQUEEZY_STORE_ID',
    'LEMONSQUEEZY_VARIANT_ID',
    'ADMIN_SECRET_TOKEN',
    'NEXT_PUBLIC_APP_URL',
    'NODE_ENV',
  ];

  const status = vars.reduce<Record<string, string>>((acc, name) => {
    const value = process.env[name];
    if (!value) {
      acc[name] = '❌ NO CONFIGURADA';
    } else if (name.includes('SECRET') || name.includes('KEY') || name.includes('TOKEN') || name.includes('PASS')) {
      // Mostrar solo los últimos 4 caracteres para verificación sin exponer el valor
      acc[name] = `✅ Configurada (termina en ...${value.slice(-4)})`;
    } else {
      acc[name] = `✅ ${value}`;
    }
    return acc;
  }, {});

  return NextResponse.json({
    environment: process.env.NODE_ENV,
    timestamp:   new Date().toISOString(),
    variables:   status,
  });
}
