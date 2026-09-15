/**
 * /api/admin/reset-trials — Resetea todos los trials gratuitos en Supabase.
 *
 * ⚠️  PROTEGIDO: Requiere x-admin-token = ADMIN_SECRET_TOKEN (middleware.ts)
 * Usado para operaciones de mantenimiento o testing.
 *
 * Nota: El sistema de trials en memoria (trial-manager.ts) se resetea
 * automáticamente con cada redeploy. Este endpoint limpia la tabla Supabase
 * si se usa persistencia en DB.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  // El middleware ya verificó el token admin — doble verificación por capas de defensa
  const authHeader = req.headers.get('authorization');
  const expectedToken = process.env.ADMIN_SECRET_TOKEN ?? null;

  if (!expectedToken) {
    return NextResponse.json({ error: 'Endpoint admin no configurado.' }, { status: 503 });
  }

  if (authHeader !== `Bearer ${expectedToken}`) {
    return NextResponse.json({ error: 'No autorizado.' }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdmin();

    const { error, count } = await supabase
      .from('free_trials')
      .delete()
      .neq('ip_hash', '___impossible___'); // Truco para borrar todos los registros con count

    if (error) {
      console.error('[ADMIN_RESET] DB error:', error.code, error.message);
      return NextResponse.json(
        { error: `Error de base de datos: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success:      true,
      message:      'Todos los trials gratuitos han sido restablecidos.',
      deletedCount: count ?? 0,
    });

  } catch (err) {
    console.error('[ADMIN_RESET] Exception:', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'Error interno.' }, { status: 500 });
  }
}
