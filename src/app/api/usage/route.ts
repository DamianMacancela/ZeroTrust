/**
 * /api/usage — Estado de acceso del usuario (trial + suscripción Enterprise).
 *
 * GET  → Retorna { count, allowed, subscriptionActive }
 * POST → Incrementa el contador de uso del trial (legacy, no usado actualmente)
 *
 * Seguridad:
 * - Cookies httpOnly firmadas con HMAC-SHA256 para prevenir tampering
 * - Si el secret no está configurado → fallo seguro (503), NUNCA usa fallback hardcodeado
 * - La cookie Enterprise se emite solo desde /api/checkout/paypal/verify (backend)
 */

import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createHmac, timingSafeEqual } from 'crypto';

export const runtime = 'nodejs';

// ── Fail-secure: si falta el secret, retorna 503 ────────────────────────────
function getSecret(): string | null {
  return process.env.USAGE_HMAC_SECRET ?? null;
}

const FREE_LIMIT    = 1;
const TRIAL_COOKIE  = 'ztr_secure_session';
const ENT_COOKIE    = 'grc_enterprise_token';

// ── Helpers de firma HMAC ────────────────────────────────────────────────────
function sign(value: string, secret: string): string {
  return createHmac('sha256', secret).update(value).digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  try {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

// ── Leer y validar cookie de trial ──────────────────────────────────────────
async function getTrialCount(secret: string): Promise<number> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(TRIAL_COOKIE)?.value;
  if (!raw) return 0;

  try {
    const payload = Buffer.from(raw, 'base64').toString('utf8');
    const { count, sig } = JSON.parse(payload) as { count: unknown; sig: unknown };
    if (typeof count !== 'number' || typeof sig !== 'string') return FREE_LIMIT;

    const expectedSig = sign(String(count), secret);
    if (!safeEqual(sig, expectedSig)) {
      // Cookie manipulada → bloquear inmediatamente
      console.error(JSON.stringify({
        event: 'security.usage.tampered',
        ts: new Date().toISOString(),
      }));
      return FREE_LIMIT;
    }
    return count;
  } catch {
    return FREE_LIMIT;
  }
}

// ── Leer y validar cookie Enterprise (emitida por /api/checkout/paypal/verify) ─
async function checkEnterpriseToken(secret: string): Promise<boolean> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(ENT_COOKIE)?.value;
  if (!raw) return false;

  try {
    const payload = Buffer.from(raw, 'base64').toString('utf8');
    const { status, sig } = JSON.parse(payload) as { status: unknown; sig: unknown };
    if (typeof status !== 'string' || typeof sig !== 'string') return false;

    // La firma se genera sobre la cadena fija 'enterprise_active'
    const expectedSig = sign('enterprise_active', secret);
    return safeEqual(sig, expectedSig) && status === 'active';
  } catch {
    return false;
  }
}

// ── GET: Retorna el estado actual del usuario ────────────────────────────────
export async function GET() {
  const secret = getSecret();
  if (!secret) {
    console.error('[USAGE] USAGE_HMAC_SECRET no configurado');
    return NextResponse.json(
      { error: 'Servicio temporalmente no disponible.' },
      { status: 503 }
    );
  }

  const [isEnterprise, trialCount] = await Promise.all([
    checkEnterpriseToken(secret),
    getTrialCount(secret),
  ]);

  return NextResponse.json({
    count:              trialCount,
    allowed:            isEnterprise || trialCount < FREE_LIMIT,
    subscriptionActive: isEnterprise,
  });
}

// ── POST: Incrementa el contador de trial (para compatibilidad legacy) ───────
export async function POST() {
  const secret = getSecret();
  if (!secret) {
    return NextResponse.json({ error: 'Servicio no disponible.' }, { status: 503 });
  }

  const currentCount = await getTrialCount(secret);
  const newCount = currentCount + 1;

  const sig = sign(String(newCount), secret);
  const payload = Buffer.from(JSON.stringify({ count: newCount, sig })).toString('base64');

  const cookieStore = await cookies();
  cookieStore.set(TRIAL_COOKIE, payload, {
    httpOnly: true,
    secure:   process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge:   60 * 60 * 24 * 30, // 30 días
    path:     '/',
  });

  return NextResponse.json({
    count:   newCount,
    allowed: newCount < FREE_LIMIT,
  });
}
