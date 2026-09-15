/**
 * /api/v1/redact — API REST Enterprise para ofuscación masiva de documentos.
 *
 * ⚠️  FASE 4: Endpoint B2B autenticado vía API Key.
 *
 * GET  → Documentación OpenAPI del endpoint
 * POST → Procesa un documento (simulación — en producción conectar motor NLP servidor)
 *
 * Autenticación: Bearer token validado contra Supabase (tabla: api_keys)
 * 
 * Nota: La validación de API key contra 'sk_live_demo_corporativa' es temporal.
 * En producción, validar contra la tabla api_keys en Supabase.
 */

import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

// ── GET: Especificación OpenAPI ──────────────────────────────────────────────

export async function GET() {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://zerotrust-redact.vercel.app';

  const openApiSpec = {
    openapi: '3.0.0',
    info: {
      title:       'ZeroTrust Tech - Redaction API',
      description: 'API corporativa para la ofuscación de documentos (Zero-Data RAM).',
      version:     '1.0.0',
      contact: {
        email: 'soporte@zerotrust-tech.com',
      },
    },
    servers: [{ url: baseUrl }],
    paths: {
      '/api/v1/redact': {
        post: {
          summary:     'Ofuscar documento',
          description: 'Envía un documento para ser procesado por el motor NLP (RAM-Only).',
          security:    [{ BearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'multipart/form-data': {
                schema: {
                  type:       'object',
                  properties: {
                    document: {
                      type:        'string',
                      format:      'binary',
                      description: 'Archivo PDF/DOCX a procesar.',
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Proceso completado',
              content: {
                'application/json': {
                  schema: {
                    type:       'object',
                    properties: {
                      success:    { type: 'boolean' },
                      message:    { type: 'string' },
                      audit_data: { type: 'object' },
                    },
                  },
                },
              },
            },
            '401': { description: 'API Key requerida.' },
            '403': { description: 'API Key inválida o expirada.' },
          },
        },
      },
    },
    components: {
      securitySchemes: {
        BearerAuth: { type: 'http', scheme: 'bearer' },
      },
    },
  };

  return NextResponse.json(openApiSpec);
}

// ── POST: Procesar documento ─────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  // 1. Validar API Key
  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return NextResponse.json(
      { error: 'Acceso Denegado: API Key requerida.' },
      { status: 401 }
    );
  }

  const token = authHeader.split(' ')[1];

  // TODO Fase 4: Validar token contra tabla api_keys en Supabase
  // const { data: keyRecord } = await supabase.from('api_keys').select('*').eq('key', token).single();
  // if (!keyRecord || keyRecord.revoked) return 403
  
  // Validación temporal de demo (reemplazar con validación de BD en producción)
  const validDemoKey = process.env.V1_API_DEMO_KEY;
  if (!validDemoKey) {
    return NextResponse.json(
      { error: 'Servicio no configurado para validación de API keys.' },
      { status: 503 }
    );
  }
  if (token !== validDemoKey) {
    return NextResponse.json(
      { error: 'API Key inválida o expirada.' },
      { status: 403 }
    );
  }

  try {
    // 2. Recibir documento
    const formData = await req.formData();
    const file = formData.get('document');

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: 'No se adjuntó ningún documento. Campo requerido: "document".' },
        { status: 400 }
      );
    }

    // SIMULACIÓN: El motor NLP de servidor procesa en RAM sin tocar disco
    // En producción completa: llamar al motor interno de ofuscación

    return NextResponse.json({
      success: true,
      message: 'Documento procesado exitosamente (Zero-Data RAM).',
      audit_data: {
        entities_redacted: 0,
        file_name:         file.name,
        file_size_bytes:   file.size,
        processed_at:      new Date().toISOString(),
        engine:            'zerotrust-nlp-v1-simulation',
      },
    });

  } catch (err) {
    console.error('[API_V1_REDACT] Error:', err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: 'Error interno en el motor de procesamiento.' },
      { status: 500 }
    );
  }
}
