import { z } from 'zod';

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

export const configUpdateSchema = z.object({
  nombreComercial: z
    .string()
    .trim()
    .min(2, 'Ingresa el nombre comercial')
    .max(150),
  razonSocial: z.string().trim().max(150).nullable().optional(),
  ruc: z.string().trim().max(20).nullable().optional(),
  direccion: z.string().trim().max(255).nullable().optional(),
  telefono: z.string().trim().max(30).nullable().optional(),
  correo: optionalEmail,
  moneda: z.string().trim().min(2).max(10),
  simboloMoneda: z.string().trim().min(1).max(5),
  impuestoNombre: z.string().trim().min(1).max(20),
  impuestoPorcentaje: z.coerce
    .number()
    .min(0, 'El impuesto no puede ser negativo')
    .max(100, 'El impuesto no puede superar 100%'),
  prefijoFactura: z.string().trim().min(1).max(20),
  siguienteSecuencia: z.coerce
    .number()
    .int('Debe ser un número entero')
    .min(1, 'La secuencia debe ser al menos 1'),
  pieTicket: z.string().trim().max(255),
  arqueoCiego: z.boolean(),
  descuentoMaxCajero: z.coerce
    .number()
    .min(0, 'El descuento no puede ser negativo')
    .max(100, 'El descuento no puede superar 100%'),
});

export type ConfigData = z.infer<typeof configUpdateSchema> & {
  id: number;
  sucursalId: number;
  actualizadoEn: string | null;
};

export const createUserSchema = z.object({
  nombre: z.string().trim().min(2, 'Ingresa el nombre completo').max(120),
  usuario: z
    .string()
    .trim()
    .min(3, 'El usuario debe tener al menos 3 caracteres')
    .max(60)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Solo letras, números, punto, guion y guion bajo'),
  correo: z
    .string()
    .trim()
    .max(120)
    .refine((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Correo electrónico inválido'),
  password: z
    .string()
    .min(6, 'La contraseña debe tener al menos 6 caracteres')
    .max(200),
  rolCodigo: z.string().trim().min(1, 'Selecciona un rol').max(30),
});

export const updateUserSchema = z.object({
  nombre: z.string().trim().min(2, 'Ingresa el nombre completo').max(120),
  correo: z
    .string()
    .trim()
    .max(120)
    .refine((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Correo electrónico inválido'),
  rolCodigo: z.string().trim().min(1, 'Selecciona un rol').max(30),
  activo: z.boolean(),
});

export const resetPasswordSchema = z.object({
  password: z
    .string()
    .min(6, 'La contraseña debe tener al menos 6 caracteres')
    .max(200),
});

export type UserRow = {
  id: number;
  sucursalId: number;
  nombre: string;
  usuario: string;
  correo: string;
  rolCodigo: string;
  rolNombre: string;
  activo: boolean;
  intentosFallidos: number;
  bloqueadoHasta: string | null;
  ultimoAcceso: string | null;
  creadoEn: string | null;
};

export type RoleOption = {
  codigo: string;
  nombre: string;
  descripcion: string | null;
};