import type { PaymentMethod } from './pos';

export type ReportTab = 'ventas' | 'productos' | 'inventario' | 'cajas' | 'auditoria';

export type ReportBusinessMeta = {
  nombreComercial: string;
  razonSocial: string | null;
  ruc: string | null;
  direccion: string | null;
  telefono: string | null;
  moneda: string;
  simboloMoneda: string;
  impuestoNombre: string;
};

export type SalesReportSummary = {
  cantidadCompletadas: number;
  cantidadAnuladas: number;
  ventaBrutaItems: number;
  descuentos: number;
  ventaNetaSinImpuestos: number;
  impuestos: number;
  totalFacturado: number;
  totalAnuladas: number;
  costoEstimado: number;
  utilidadBruta: number;
  margenPorcentaje: number;
  ticketPromedio: number;
};

export type DailySalesRow = {
  fecha: string;
  cantidadVentas: number;
  ventaNeta: number;
  impuestos: number;
  total: number;
  costo: number;
  utilidad: number;
};

export type PaymentBreakdownRow = {
  metodo: PaymentMethod;
  cantidadPagos: number;
  total: number;
};

export type CashierBreakdownRow = {
  usuarioId: number;
  usuarioNombre: string;
  cantidadVentas: number;
  ventaNeta: number;
  total: number;
};

export type SalesReportResponse = {
  ok: true;
  desde: string;
  hasta: string;
  business: ReportBusinessMeta;
  summary: SalesReportSummary;
  daily: DailySalesRow[];
  byPayment: PaymentBreakdownRow[];
  byCashier: CashierBreakdownRow[];
  truncated: boolean;
};

export type ProductSalesRow = {
  productoId: number;
  nombreProducto: string;
  unidadMedida: string;
  cantidadVendida: number;
  ventaBruta: number;
  costoTotal: number;
  utilidadBruta: number;
  margenPorcentaje: number;
};

export type ProductsReportResponse = {
  ok: true;
  desde: string;
  hasta: string;
  business: ReportBusinessMeta;
  products: ProductSalesRow[];
};

export type StockStatusFilter = 'sin_stock' | 'bajo' | 'ok' | 'servicio';

export type InventoryValuationItem = {
  id: number;
  codigo: string | null;
  nombre: string;
  categoriaNombre: string | null;
  unidadMedida: string;
  stockActual: number;
  stockMinimo: number;
  precioCompra: number;
  precioVenta: number;
  valorCosto: number;
  valorVenta: number;
  estadoStock: StockStatusFilter;
};

export type InventoryReportSummary = {
  totalActivos: number;
  unidadesEnStock: number;
  valorInventarioCosto: number;
  valorInventarioVenta: number;
  utilidadPotencial: number;
  productosStockBajo: number;
  productosSinStock: number;
};

export type InventoryReportResponse = {
  ok: true;
  business: ReportBusinessMeta;
  summary: InventoryReportSummary;
  items: InventoryValuationItem[];
};

export type CashReportRow = {
  id: number;
  usuarioNombre: string;
  estado: 'abierta' | 'cerrada';
  aperturaEn: string | null;
  cierreEn: string | null;
  montoInicial: number;
  totalVentas: number;
  totalEfectivoVentas: number;
  totalOtrosVentas: number;
  totalIngresos: number;
  totalEgresos: number;
  montoEsperado: number | null;
  montoCierre: number | null;
  diferenciaEfectivo: number | null;
  arqueoCiegoAplicado: boolean;
};

export type CashReportSummary = {
  cantidadTurnos: number;
  abiertos: number;
  cerrados: number;
  totalVentas: number;
  totalIngresos: number;
  totalEgresos: number;
  diferenciaAcumulada: number;
  sobrantes: number;
  faltantes: number;
};

export type CashReportResponse = {
  ok: true;
  desde: string;
  hasta: string;
  business: ReportBusinessMeta;
  summary: CashReportSummary;
  shifts: CashReportRow[];
};

export type AuditLogRow = {
  id: number;
  creadoEn: string | null;
  usuarioNombre: string | null;
  usuarioLogin: string | null;
  accion: string;
  entidad: string;
  entidadId: string | null;
  detalle: Record<string, unknown> | null;
  ip: string | null;
};

export type AuditReportResponse = {
  ok: true;
  desde: string;
  hasta: string;
  business: ReportBusinessMeta;
  rows: AuditLogRow[];
  acciones: string[];
  entidades: string[];
};