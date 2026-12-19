import { z } from 'zod';
import type { PaymentMethod, ReceiptType, SaleReceiptDetail } from './pos';

export const voidInvoiceSchema = z.object({
  motivo: z
    .string()
    .trim()
    .min(3, 'Indica el motivo de la anulación (mínimo 3 caracteres)')
    .max(255, 'El motivo es demasiado largo'),
  registrarEgresoEnCajaActual: z.boolean().optional().default(false),
});

export type VoidInvoiceInput = z.infer<typeof voidInvoiceSchema>;

export type PrintFormat = '80mm' | '58mm' | 'a4';

export type BusinessFiscalInfo = {
  nombreComercial: string;
  razonSocial: string | null;
  ruc: string | null;
  direccion: string | null;
  telefono: string | null;
  correo: string | null;
  logoUrl: string | null;
  moneda: string;
  simboloMoneda: string;
  pieTicket: string;
};

export type InvoiceListItem = {
  id: number;
  numeroComprobante: string;
  tipoComprobante: ReceiptType;
  estado: 'completada' | 'anulada';
  cajaTurnoId: number;
  usuarioId: number;
  usuarioNombre: string;
  clienteId: number;
  clienteIdentificacion: string;
  clienteNombre: string;
  subtotal: number;
  descuentoMonto: number;
  impuestoMonto: number;
  total: number;
  itemsCount: number;
  metodosPago: PaymentMethod[];
  creadoEn: string | null;
  anuladaEn: string | null;
  motivoAnulacion: string | null;
};

export type InvoiceSummary = {
  cantidadCompletadas: number;
  cantidadAnuladas: number;
  totalCompletadas: number;
  totalAnuladas: number;
  totalImpuestos: number;
};

export type InvoiceDetail = SaleReceiptDetail & {
  clienteCorreo: string | null;
  clienteTelefono: string | null;
  clienteDireccion: string | null;
  anuladaEn: string | null;
  anuladaPorNombre: string | null;
  motivoAnulacion: string | null;
  turnoEstado: 'abierta' | 'cerrada';
};