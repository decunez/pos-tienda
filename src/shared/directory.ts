import { z } from 'zod';

export const IDENTIFICATION_TYPES = [
  { value: 'cedula', label: 'Cédula (10 dígitos)' },
  { value: 'ruc', label: 'RUC (13 dígitos)' },
  { value: 'pasaporte', label: 'Pasaporte' },
] as const;

export const IDENTIFICATION_LABELS: Record<string, string> = {
  consumidor_final: 'Consumidor Final',
  cedula: 'Cédula',
  ruc: 'RUC',
  pasaporte: 'Pasaporte',
};

export type IdentificationType = 'consumidor_final' | 'cedula' | 'ruc' | 'pasaporte';

const optionalEmail = z
  .string()
  .trim()
  .max(120, 'Correo demasiado largo')
  .nullable()
  .optional()
  .refine(
    (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
    'Correo electrónico inválido'
  );

function validateIdFormat(
  tipo: IdentificationType,
  identificacion: string,
  ctx: z.RefinementCtx
) {
  if (tipo === 'cedula' && !/^\d{10}$/.test(identificacion)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['identificacion'],
      message: 'La cédula debe tener exactamente 10 dígitos numéricos',
    });
  } else if (tipo === 'ruc' && !/^\d{13}$/.test(identificacion)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['identificacion'],
      message: 'El RUC debe tener exactamente 13 dígitos numéricos',
    });
  } else if (tipo === 'pasaporte' && !/^[a-zA-Z0-9-]{4,20}$/.test(identificacion)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['identificacion'],
      message: 'El pasaporte debe tener entre 4 y 20 caracteres alfanuméricos',
    });
  }
}

export const customerCreateSchema = z
  .object({
    tipoIdentificacion: z.enum(['cedula', 'ruc', 'pasaporte']),
    identificacion: z.string().trim().min(4, 'Ingresa la identificación').max(20),
    nombre: z.string().trim().min(2, 'Ingresa el nombre o razón social').max(150),
    correo: optionalEmail,
    telefono: z.string().trim().max(30).nullable().optional(),
    direccion: z.string().trim().max(255).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    validateIdFormat(data.tipoIdentificacion, data.identificacion, ctx);
  });

export const customerUpdateSchema = z
  .object({
    tipoIdentificacion: z.enum(['consumidor_final', 'cedula', 'ruc', 'pasaporte']),
    identificacion: z.string().trim().min(4, 'Ingresa la identificación').max(20),
    nombre: z.string().trim().min(2, 'Ingresa el nombre o razón social').max(150),
    correo: optionalEmail,
    telefono: z.string().trim().max(30).nullable().optional(),
    direccion: z.string().trim().max(255).nullable().optional(),
    activo: z.boolean(),
  })
  .superRefine((data, ctx) => {
    if (data.tipoIdentificacion !== 'consumidor_final') {
      validateIdFormat(data.tipoIdentificacion, data.identificacion, ctx);
    }
  });

export const supplierCreateSchema = z.object({
  ruc: z
    .string()
    .trim()
    .max(20)
    .nullable()
    .optional()
    .refine(
      (v) => !v || (v.length >= 5 && v.length <= 20),
      'El RUC / ID del proveedor debe tener entre 5 y 20 caracteres'
    ),
  nombreComercial: z.string().trim().min(2, 'Ingresa el nombre comercial').max(150),
  contacto: z.string().trim().max(120).nullable().optional(),
  telefono: z.string().trim().max(30).nullable().optional(),
  correo: optionalEmail,
  direccion: z.string().trim().max(255).nullable().optional(),
});

export const supplierUpdateSchema = supplierCreateSchema.extend({
  activo: z.boolean(),
});

export type CustomerRow = {
  id: number;
  sucursalId: number;
  tipoIdentificacion: IdentificationType;
  identificacion: string;
  nombre: string;
  correo: string | null;
  telefono: string | null;
  direccion: string | null;
  activo: boolean;
  actualizadoEn: string | null;
};

export type SupplierRow = {
  id: number;
  sucursalId: number;
  ruc: string | null;
  nombreComercial: string;
  contacto: string | null;
  telefono: string | null;
  correo: string | null;
  direccion: string | null;
  activo: boolean;
  actualizadoEn: string | null;
};