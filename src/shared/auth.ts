import { z } from 'zod';

export const loginSchema = z.object({
  identificador: z
    .string()
    .trim()
    .min(1, 'Ingresa tu usuario o correo')
    .max(120, 'Identificador demasiado largo'),
  password: z
    .string()
    .min(1, 'Ingresa tu contraseña')
    .max(200, 'Contraseña demasiado larga'),
});

export type LoginInput = z.infer<typeof loginSchema>;