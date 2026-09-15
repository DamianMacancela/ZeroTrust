/**
 * /api/dpa — Genera o redirige al Data Processing Agreement (DPA).
 *
 * Permite descargar el DPA pre-llenado con los datos del cliente.
 * En producción completa: genera un PDF firmado digitalmente.
 */

import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const org   = searchParams.get('org')   ?? 'Organización Cliente';
  const email = searchParams.get('email') ?? 'admin@cliente.com';

  // Sanitizar parámetros básicos
  const safOrg   = org.slice(0, 100).replace(/[<>"'&]/g, '');
  const safEmail = email.slice(0, 100).replace(/[<>"'&]/g, '');

  // DPA en texto plano estructurado (en producción: PDF generado con pdf-lib)
  const dpaText = `
DATA PROCESSING AGREEMENT (DPA)
================================

Partes:
- Responsable del Tratamiento: ${safOrg} (${safEmail})
- Encargado del Tratamiento: ZeroTrust Tech (Damian Fabricio Macancela)

Objeto:
ZeroTrust Tech actúa como Encargado de Tratamiento bajo LOPDP (Ecuador), 
Ley 1581 (Colombia), LFPDPPP (México) y GDPR (UE).

Arquitectura Zero-Data:
Los documentos procesados NUNCA abandonan el dispositivo del usuario.
El procesamiento ocurre 100% en memoria RAM del navegador (WebAssembly/Web Workers).
ZeroTrust Tech no tiene acceso técnico a los contenidos de los documentos.

Fecha: ${new Date().toISOString().split('T')[0]}
Versión DPA: 1.2

Para el DPA completo y firmado digitalmente, contacte: legal@zerotrust-tech.com
`.trim();

  return new NextResponse(dpaText, {
    status: 200,
    headers: {
      'Content-Type':        'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="DPA-ZeroTrust-${safOrg.replace(/\s+/g, '-')}.txt"`,
      'Cache-Control':       'no-store',
    },
  });
}
