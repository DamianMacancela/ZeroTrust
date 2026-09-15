/**
 * /api/audit — Endpoint de persistencia de eventos de auditoría.
 *
 * Recibe eventos de auditoría internos y los persiste.
 * Solo acepta peticiones del servidor (validadas por header interno).
 *
 * Seguridad:
 * - Requiere header x-internal-audit con el AUDIT_INTERNAL_SECRET
 * - No exponer a usuarios finales — el middleware ya protege esta ruta implícitamente
 */

import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  // Validar header interno para evitar loops y peticiones externas no autorizadas
  const internalSecret = process.env.AUDIT_INTERNAL_SECRET ?? null;
  const providedSecret = req.headers.get('x-internal-audit');

  if (!internalSecret) {
    // Sin configuración, aceptar solo desde localhost (desarrollo)
    const ip = req.headers.get('x-forwarded-for') ?? '';
    if (!ip.includes('127.0.0.1') && !ip.includes('::1') && ip !== '') {
      return NextResponse.json({ error: 'Audit no configurado.' }, { status: 503 });
    }
  } else if (providedSecret !== internalSecret) {
    return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
  }

  try {
    const entry = await req.json();

    // Persistencia mínima: stdout estructurado (ingestable por Vercel Log Drain / Datadog)
    // En producción completa: insertar en tabla `audit_logs` de Supabase
    console.log(JSON.stringify({
      ...entry,
      _source: 'audit-endpoint',
      _ts:     new Date().toISOString(),
    }));

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Body inválido.' }, { status: 400 });
  }
}
