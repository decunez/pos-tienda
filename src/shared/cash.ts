import { z } from 'zod';

export const openShiftSchema = z.object({
  montoInicial: z.coerce
    .number()
    .min(0, 'El fondo inicial no puede ser negativo')
    .max(1000000, 'Monto fuera de rango'),
  notaApertura: z.string().trim().max(255).nullable().optional(),
});

export const cashMovementSchema = z.object({
  tipo: z.enum(['ingreso', 'egreso']),
  monto: z.coerce
    .number()
    .positive('El monto debe ser mayor a 0')
    .max(1000000, 'Monto fuera de rango'),
  concepto: z
    .string()
    .trim()
    .min(2, 'Describe brevemente el motivo del movimiento')
    .max(180),
});

export const closeShiftSchema = z.object({
  montoCierre: z.coerce
    .number()
    .min(0, 'El monto contado no puede ser negativo')
    .max(1000000, 'Monto fuera de rango'),
  notaCierre: z.string().trim().max(255).nullable().optional(),
});

export type CashMovementRow = {
  id: number;
  cajaTurnoId: number;
  usuarioNombre: string;
  tipo: 'ingreso' | 'egreso';
  monto: number;
  concepto: string;
  creadoEn: string | null;
};

export type CashShiftRow = {
  id: number;
  sucursalId: number;
  usuarioId: number;
  usuarioNombre: string;
  usuarioLogin: string;
  estado: 'abierta' | 'cerrada';
  montoInicial: number;
  montoEsperado: number | null;
  montoCierre: number | null;
  diferenciaEfectivo: number | null;
  totalVentas: number | null;
  totalEfectivoVentas: number | null;
  totalOtrosVentas: number | null;
  totalIngresos: number | null;
  totalEgresos: number | null;
  cantidadVentas: number | null;
  arqueoCiegoAplicado: boolean;
  resumenOculto: boolean;
  notaApertura: string | null;
  notaCierre: string | null;
  aperturaEn: string | null;
  cierreEn: string | null;
};

export type CashShiftDetail = CashShiftRow & {
  movements: CashMovementRow[];
};

export type CurrentCashResponse = {
  ok: true;
  shift: CashShiftDetail | null;
  arqueoCiego: boolean;
  moneda: string;
  simboloMoneda: string;
};