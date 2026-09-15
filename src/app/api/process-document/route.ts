/**
 * /api/process-document — Validación de acceso (Enterprise o Trial) y metadatos de archivo.
 *
 * ⚠️  Zero-Data: Este endpoint NUNCA recibe el archivo real.
 *     Solo acepta metadatos (size, type, name) enviados como JSON.
 *     El procesamiento ocurre 100% en el cliente vía Web Worker.
 *
 * Flujo:
 *  1. Verifica si el usuario tiene cookie Enterprise activa (grc_enterprise_token con HMAC válido)
 *     - Si es Enterprise: permite archivos de hasta 50MB (incluyendo ZIP) y NO consume ni limita trial.
 *  2. Si es usuario Trial:
 *     - Valida metadatos para plan gratuito (hasta 15MB, PDF/Word/Excel/CSV)
 *     - Verifica y consume el trial gratuito (1 uso por IP hash)
 *  3. Devuelve 200 → el cliente inicia el worker
 *  4. Devuelve 403 → trial agotado (muestra paywall)
 */

import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createHmac, timingSafeEqual } from 'crypto';
import { getFileValidator } from '@/lib/validations/file-rules';
import { verifyAndConsumeTrial } from '@/app/actions/trial-manager';

export const runtime = 'nodejs';

function verifyEnterpriseCookie(rawCookie: string, secret: string): boolean {
  try {
    const payload = Buffer.from(rawCookie, 'base64').toString('utf8');
    const { status, sig } = JSON.parse(payload) as { status: unknown; sig: unknown };
    if (typeof status !== 'string' || typeof sig !== 'string') return false;

    const expectedSig = createHmac('sha256', secret).update('enterprise_active').digest('hex');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');

    return sigBuf.length === expBuf.length && timingSafeEqual(sigBuf, expBuf) && status === 'active';
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  try {
    // 1. Parsear body JSON (el frontend envía metadatos, no el archivo binario)
    let body: { size?: unknown; type?: unknown; name?: unknown };
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: 'Body inválido. Se esperaba JSON con {size, type, name}.' },
        { status: 400 }
      );
    }

    // 2. Verificar si el usuario cuenta con licencia Enterprise activa
    const cookieStore = await cookies();
    const enterpriseCookie = cookieStore.get('grc_enterprise_token')?.value;
    const usageSecret = process.env.USAGE_HMAC_SECRET;

    const isEnterprise = !!(
      enterpriseCookie &&
      usageSecret &&
      verifyEnterpriseCookie(enterpriseCookie, usageSecret)
    );

    // 3. Validar metadatos del archivo con Zod según el rol
    const validator = getFileValidator(isEnterprise, isEnterprise);
    const validationResult = validator.safeParse({
      size: body.size,
      type: body.type,
      name: body.name,
    });

    if (!validationResult.success) {
      return NextResponse.json(
        { error: validationResult.error.issues[0]?.message ?? 'Archivo no válido.' },
        { status: 422 }
      );
    }

    // 4. Si es Enterprise, autorizar procesamiento ilimitado sin consumir trial
    if (isEnterprise) {
      return NextResponse.json({
        success: true,
        isEnterprise: true,
        message: 'Entorno Enterprise verificado. Procesamiento ilimitado concedido.',
      });
    }

    // 5. Para usuarios en modo Trial: verificar y consumir el uso gratuito
    const trialStatus = await verifyAndConsumeTrial();

    if (!trialStatus.success) {
      return NextResponse.json(
        { error: trialStatus.error ?? 'Límite de prueba gratuita alcanzado. Actualice a Enterprise.' },
        { status: 403 }
      );
    }

    // 6. Trial aprobado → el cliente puede iniciar el Web Worker
    return NextResponse.json({
      success: true,
      isEnterprise: false,
      message: 'Trial validado. Inicia el motor de procesamiento seguro en el cliente.',
    });

  } catch (error) {
    console.error('[PROCESS_DOCUMENT] Error inesperado:', error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: 'Error interno del servidor. Inténtelo nuevamente.' },
      { status: 500 }
    );
  }
}
