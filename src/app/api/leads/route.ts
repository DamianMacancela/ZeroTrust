/**
 * /api/leads — Registro de leads B2B inbound con consentimiento LOPDP.
 *
 * Registra leads que rellenan el formulario de contacto/afiliados.
 * Requiere consentimiento explícito (campo consent=true).
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

export const runtime = 'nodejs';

const LeadSchema = z.object({
  name:    z.string().min(2).max(100),
  email:   z.string().email().max(200),
  company: z.string().max(200).optional(),
  message: z.string().max(2000).optional(),
  consent: z.literal(true, {
    errorMap: () => ({ message: 'El consentimiento explícito es requerido (LOPDP Art. 8).' }),
  }),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = LeadSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message ?? 'Datos inválidos.' },
        { status: 422 }
      );
    }

    const { name, email, company, message } = result.data;

    // Log estructurado del lead (en producción completa: insertar en Supabase tabla leads_inbound)
    console.log(JSON.stringify({
      event:   'lead.inbound.received',
      name,
      email:   email.replace(/(.{2}).+(@.+)/, '$1***$2'), // Anonimizar para logs
      company: company ?? null,
      hasMsg:  !!message,
      ts:      new Date().toISOString(),
    }));

    return NextResponse.json({
      success: true,
      message: 'Solicitud recibida. Nos pondremos en contacto pronto.',
    });

  } catch {
    return NextResponse.json({ error: 'Error interno.' }, { status: 500 });
  }
}
