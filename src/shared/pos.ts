import { z } from 'zod';

export const PAYMENT_METHODS = [
  { value: 'efectivo', label: 'Efectivo' },
  { value: 'tarjeta', label: 'Tarjeta' },
  { value: 'transferencia', label: 'Transferencia' },
  { value: 'otro', label: 'Otro' },
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number]['value'];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  efectivo: 'Efectivo',
  tarjeta: 'Tarjeta',
  transferencia: 'Transferencia',
  otro: 'Otro',
};

export const RECEIPT_TYPES = [
  { value: 'ticket', label: 'Ticket / Nota de venta' },
  { value: 'factura', label: 'Factura' },
] as const;

export type ReceiptType = (typeof RECEIPT_TYPES)[number]['value'];

export const RECEIPT_TYPE_LABELS: Record<ReceiptType, string> = {
  ticket: 'Ticket',
  factura: 'Factura',
};

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

export const saleItemInputSchema = z.object({
  productoId: z.coerce.number().int().positive('Producto inválido'),
  cantidad: z.coerce
    .number()
    .positive('La cantidad debe ser mayor a 0')
    .max(100000, 'Cantidad fuera de rango'),
});

export const salePaymentInputSchema = z.object({
  metodo: z.enum(['efectivo', 'tarjeta', 'transferencia', 'otro']),
  monto: z.coerce
    .number()
    .positive('El monto del pago debe ser mayor a 0')
    .max(1000000, 'Monto fuera de rango'),
  referencia: z.string().trim().max(100, 'Referencia demasiado larga').nullable().optional(),
});

export const createSaleSchema = z.object({
  clienteId: z.coerce.number().int().positive('Selecciona un cliente válido'),
  tipoComprobante: z.enum(['ticket', 'factura']).default('ticket'),
  descuentoPorcentaje: z.coerce
    .number()
    .min(0, 'El descuento no puede ser negativo')
    .max(100, 'El descuento no puede superar el 100%')
    .default(0),
  nota: z.string().trim().max(255, 'Nota demasiado larga').nullable().optional(),
  items: z
    .array(saleItemInputSchema)
    .min(1, 'Agrega al menos un producto al carrito')
    .max(200, 'Demasiados productos en una sola venta'),
  pagos: z
    .array(salePaymentInputSchema)
    .min(1, 'Registra al menos un método de pago')
    .max(10, 'Demasiados pagos en una sola venta'),
});

export type CreateSaleInput = z.infer<typeof createSaleSchema>;

export type SaleLineCalcInput = {
  cantidad: number;
  precioUnitario: number;
  aplicaImpuesto: boolean;
};

export type SaleTotals = {
  subtotal: number;
  descuentoPorcentaje: number;
  descuentoMonto: number;
  baseImponible: number;
  baseCero: number;
  impuestoPorcentaje: number;
  impuestoMonto: number;
  total: number;
};

export function calculateSaleTotals(
  items: SaleLineCalcInput[],
  options: {
    descuentoPorcentaje: number;
    impuestoPorcentaje: number;
    preciosIncluyenImpuesto: boolean;
  }
): SaleTotals {
  const pct = Math.min(100, Math.max(0, options.descuentoPorcentaje));
  const taxRate = Math.max(0, options.impuestoPorcentaje);

  if (items.length === 0) {
    return {
      subtotal: 0,
      descuentoPorcentaje: round2(pct),
      descuentoMonto: 0,
      baseImponible: 0,
      baseCero: 0,
      impuestoPorcentaje: round2(taxRate),
      impuestoMonto: 0,
      total: 0,
    };
  }

  let rawImponible = 0;
  let rawCero = 0;

  for (const item of items) {
    const lineAmount = round2(item.cantidad * item.precioUnitario);
    if (item.aplicaImpuesto) {
      rawImponible = round2(rawImponible + lineAmount);
    } else {
      rawCero = round2(rawCero + lineAmount);
    }
  }

  const rawTotal = round2(rawImponible + rawCero);
  const rawDiscount = round2(rawTotal * (pct / 100));

  let discountImponible = 0;
  let discountCero = 0;

  if (rawTotal > 0 && rawDiscount > 0) {
    if (rawCero === 0) {
      discountImponible = rawDiscount;
    } else if (rawImponible === 0) {
      discountCero = rawDiscount;
    } else {
      discountImponible = round2(rawDiscount * (rawImponible / rawTotal));
      discountCero = round2(rawDiscount - discountImponible);
    }
  }

  if (options.preciosIncluyenImpuesto) {
    const factor = 1 + taxRate / 100;
    const grossImponibleNeto = Math.max(0, round2(rawImponible - discountImponible));
    const baseCero = Math.max(0, round2(rawCero - discountCero));
    const total = round2(grossImponibleNeto + baseCero);

    const baseImponible =
      taxRate > 0 ? round2(grossImponibleNeto / factor) : grossImponibleNeto;
    const impuestoMonto = round2(grossImponibleNeto - baseImponible);

    const baseImponibleBruta = taxRate > 0 ? round2(rawImponible / factor) : rawImponible;
    const subtotal = round2(baseImponibleBruta + rawCero);
    const descuentoMonto = Math.max(0, round2(subtotal - (baseImponible + baseCero)));

    return {
      subtotal,
      descuentoPorcentaje: round2(pct),
      descuentoMonto,
      baseImponible,
      baseCero,
      impuestoPorcentaje: round2(taxRate),
      impuestoMonto,
      total,
    };
  }

  const baseImponible = Math.max(0, round2(rawImponible - discountImponible));
  const baseCero = Math.max(0, round2(rawCero - discountCero));
  const impuestoMonto = round2(baseImponible * (taxRate / 100));
  const total = round2(baseImponible + baseCero + impuestoMonto);

  return {
    subtotal: rawTotal,
    descuentoPorcentaje: round2(pct),
    descuentoMonto: rawDiscount,
    baseImponible,
    baseCero,
    impuestoPorcentaje: round2(taxRate),
    impuestoMonto,
    total,
  };
}

export type AppliedPayment = {
  metodo: PaymentMethod;
  monto: number;
  referencia: string | null;
};

export type NormalizePaymentsResult =
  | {
      ok: true;
      montoRecibido: number;
      cambio: number;
      appliedPayments: AppliedPayment[];
    }
  | { ok: false; error: string };

export function normalizeSalePayments(
  pagos: Array<{ metodo: PaymentMethod; monto: number; referencia?: string | null }>,
  total: number
): NormalizePaymentsResult {
  const totalCents = Math.round(total * 100);
  if (totalCents <= 0) {
    return { ok: false, error: 'El total de la venta debe ser mayor a 0' };
  }

  const entries = pagos.map((p) => ({
    metodo: p.metodo,
    cents: Math.round(p.monto * 100),
    referencia: p.referencia?.trim() ? p.referencia.trim() : null,
  }));

  if (entries.some((e) => e.cents <= 0)) {
    return { ok: false, error: 'Cada pago debe tener un monto mayor a 0' };
  }

  const nonCashCents = entries
    .filter((e) => e.metodo !== 'efectivo')
    .reduce((acc, e) => acc + e.cents, 0);
  const cashCents = entries
    .filter((e) => e.metodo === 'efectivo')
    .reduce((acc, e) => acc + e.cents, 0);

  if (nonCashCents > totalCents) {
    return {
      ok: false,
      error: 'Los pagos distintos de efectivo no pueden superar el total de la venta',
    };
  }

  const receivedCents = nonCashCents + cashCents;
  if (receivedCents < totalCents) {
    return { ok: false, error: 'El monto recibido no cubre el total de la venta' };
  }

  let remainingChange = receivedCents - totalCents;
  const changeCents = remainingChange;

  // Descontar el vuelto de los pagos en efectivo para que SUM(venta_pagos.monto) === total
  for (let i = entries.length - 1; i >= 0 && remainingChange > 0; i--) {
    if (entries[i].metodo !== 'efectivo') continue;
    const deducted = Math.min(entries[i].cents, remainingChange);
    entries[i].cents -= deducted;
    remainingChange -= deducted;
  }

  const appliedPayments: AppliedPayment[] = entries
    .filter((e) => e.cents > 0)
    .map((e) => ({
      metodo: e.metodo,
      monto: e.cents / 100,
      referencia: e.referencia,
    }));

  return {
    ok: true,
    montoRecibido: receivedCents / 100,
    cambio: changeCents / 100,
    appliedPayments,
  };
}

export type PosConfig = {
  impuestoNombre: string;
  impuestoPorcentaje: number;
  preciosIncluyenImpuesto: boolean;
  descuentoMaximoCajero: number;
  permitirStockNegativo: boolean;
  moneda: string;
  simboloMoneda: string;
  nombreNegocio: string;
};

export type PosProductItem = {
  id: number;
  codigoBarras: string | null;
  sku: string | null;
  nombre: string;
  unidadMedida: string;
  precioVenta: number;
  stockActual: number;
  controlaStock: boolean;
  aplicaImpuesto: boolean;
};

export type SaleLineDetail = {
  id: number;
  productoId: number;
  nombreProducto: string;
  unidadMedida: string;
  cantidad: number;
  precioUnitario: number;
  aplicaImpuesto: boolean;
  subtotalLinea: number;
};

export type SalePaymentDetail = {
  id: number;
  metodo: PaymentMethod;
  monto: number;
  referencia: string | null;
};

export type SaleReceiptDetail = {
  id: number;
  numeroComprobante: string;
  tipoComprobante: ReceiptType;
  estado: 'completada' | 'anulada';
  cajaTurnoId: number;
  usuarioNombre: string;
  clienteId: number;
  clienteIdentificacion: string;
  clienteNombre: string;
  subtotal: number;
  descuentoPorcentaje: number;
  descuentoMonto: number;
  baseImponible: number;
  baseCero: number;
  impuestoNombre: string;
  impuestoPorcentaje: number;
  impuestoMonto: number;
  total: number;
  montoRecibido: number;
  cambio: number;
  nota: string | null;
  creadoEn: string | null;
  items: SaleLineDetail[];
  pagos: SalePaymentDetail[];
};