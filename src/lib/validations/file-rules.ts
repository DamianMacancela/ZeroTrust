/**
 * src/lib/validations/file-rules.ts
 * 
 * Validador Zod para archivos subidos al sandbox.
 * Se usa tanto en el backend (route.ts) como puede referenciarse en cliente.
 * 
 * Restricciones de seguridad:
 * - Tipos MIME permitidos: PDF, Word, Excel, CSV
 * - Tamaño máximo configurable
 * - Validación del nombre para prevenir path traversal
 */

import { z } from 'zod';

// Tipos MIME permitidos (ZIP se activa solo en modo Enterprise)
const ALLOWED_MIME_TYPES_BASE = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
];

const ALLOWED_MIME_TYPES_ENTERPRISE = [
  ...ALLOWED_MIME_TYPES_BASE,
  'application/zip',
  'application/x-zip-compressed',
];

// Extensiones permitidas para validación cruzada con el nombre
const ALLOWED_EXTENSIONS = /\.(pdf|doc|docx|xls|xlsx|csv|zip)$/i;

// Tamaños máximos por plan
const MAX_SIZE_TRIAL_BYTES      = 15 * 1024 * 1024; // 15 MB
const MAX_SIZE_ENTERPRISE_BYTES = 50 * 1024 * 1024; // 50 MB

/** Esquema de validación de metadatos de archivo */
function buildFileSchema(isEnterprise: boolean, allowZip: boolean) {
  const maxSize    = isEnterprise ? MAX_SIZE_ENTERPRISE_BYTES : MAX_SIZE_TRIAL_BYTES;
  const allowedTypes = allowZip ? ALLOWED_MIME_TYPES_ENTERPRISE : ALLOWED_MIME_TYPES_BASE;

  return z.object({
    size: z
      .number({ required_error: 'El tamaño del archivo es requerido.' })
      .int()
      .positive('El archivo no puede estar vacío.')
      .max(maxSize, `El archivo supera el límite de ${maxSize / 1024 / 1024}MB.`),

    type: z
      .string({ required_error: 'El tipo MIME es requerido.' })
      .refine(
        (mime) => allowedTypes.includes(mime),
        `Tipo de archivo no permitido. Solo se aceptan: PDF, Word, Excel${allowZip ? ', ZIP' : ''}.`
      ),

    name: z
      .string({ required_error: 'El nombre del archivo es requerido.' })
      .min(1, 'El nombre del archivo no puede estar vacío.')
      .max(255, 'Nombre de archivo demasiado largo.')
      .refine(
        (name) => ALLOWED_EXTENSIONS.test(name),
        'La extensión del archivo no está permitida.'
      )
      .refine(
        (name) => !name.includes('..') && !name.includes('/') && !name.includes('\\'),
        'Nombre de archivo inválido (path traversal detectado).'
      ),
  });
}

/** Factory que retorna el validador correcto según el plan del usuario */
export function getFileValidator(isEnterprise: boolean, allowZip: boolean) {
  return buildFileSchema(isEnterprise, allowZip);
}

export type FileMetadata = z.infer<ReturnType<typeof buildFileSchema>>;
