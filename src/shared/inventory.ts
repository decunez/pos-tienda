import { z } from 'zod';

export const UNIT_OPTIONS = [
  { value: 'unidad', label: 'Unidad' },
  { value: 'kg', label: 'Kilogramo (kg)' },
  { value: 'g', label: 'Gramo (g)' },
  { value: 'litro', label: 'Litro (L)' },
  { value: 'ml', label: 'Mililitro (ml)' },
  { value: 'paquete', label: 'Paquete' },
  { value: 'caja', label: 'Caja' },
  { value: 'metro', label: 'Metro (m)' },
  { value: 'servicio', label: 'Servicio' },
] as const;

export const MOVEMENT_TYPES = [
  'entrada',
  'salida',
  'ajuste_positivo',
  'ajuste_negativo',
] as const;

export type ManualMovementType = (typeof MOVEMENT_TYPES)[number];

export const MOVEMENT_LABELS: Record<string, string> = {
  entrada: 'Entrada',
  salida: 'Salida',
  ajuste_positivo: 'Ajuste (+)',
  ajuste_negativo: 'Ajuste (-)',
  venta: 'Venta',
  anulacion_venta: 'Anulación venta',
  compra: 'Compra',
};

export const categorySchema = z.object({
  nombre: z.string().trim().min(2, 'Ingresa el nombre de la categoría').max(80),
  descripcion: z.string().trim().max(255).nullable().optional(),
  activo: z.boolean().optional(),
});

const productBaseSchema = {
  categoriaId: z
    .union([z.coerce.number().int().positive(), z.null()])
    .optional(),
  codigoBarras: z.string().trim().max(64).nullable().optional(),
  sku: z.string().trim().max(64).nullable().optional(),
  nombre: z.string().trim().min(2, 'Ingresa el nombre del producto').max(150),
  descripcion: z.string().trim().max(500).nullable().optional(),
  unidadMedida: z.string().trim().min(1).max(20).default('unidad'),
  precioCompra: z.coerce
    .number()
    .min(0, 'El precio de compra no puede ser negativo'),
  precioVenta: z.coerce
    .number()
    .min(0, 'El precio de venta no puede ser negativo'),
  aplicaImpuesto: z.boolean().default(true),
  stockMinimo: z.coerce
    .number()
    .min(0, 'El stock mínimo no puede ser negativo')
    .default(0),
};

export const productCreateSchema = z.object({
  ...productBaseSchema,
  stockInicial: z.coerce
    .number()
    .min(0, 'El stock inicial no puede ser negativo')
    .default(0),
});

export const productUpdateSchema = z.object({
  ...productBaseSchema,
  activo: z.boolean(),
});

export const stockMovementSchema = z.object({
  tipo: z.enum(MOVEMENT_TYPES),
  cantidad: z.coerce
    .number()
    .positive('La cantidad debe ser mayor a 0'),
  costoUnitario: z
    .union([z.coerce.number().min(0, 'El costo no puede ser negativo'), z.null()])
    .optional(),
  actualizarCostoCompra: z.boolean().optional().default(false),
  nota: z.string().trim().max(255).nullable().optional(),
});

export type CategoryRow = {
  id: number;
  sucursalId: number;
  nombre: string;
  descripcion: string | null;
  activo: boolean;
  productCount: number;
};

export type ProductRow = {
  id: number;
  sucursalId: number;
  categoriaId: number | null;
  categoriaNombre: string | null;
  codigoBarras: string | null;
  sku: string | null;
  nombre: string;
  descripcion: string | null;
  unidadMedida: string;
  precioCompra: number | null;
  precioVenta: number;
  aplicaImpuesto: boolean;
  stockActual: number;
  stockMinimo: number;
  activo: boolean;
  actualizadoEn: string | null;
};

export type InventoryMovementRow = {
  id: number;
  productoId: number;
  usuarioNombre: string | null;
  tipo: string;
  cantidad: number;
  stockAnterior: number;
  stockNuevo: number;
  costoUnitario: number | null;
  referenciaTipo: string | null;
  referenciaId: string | null;
  nota: string | null;
  creadoEn: string | null;
};

export type InventorySummary = {
  totalProductos: number;
  productosActivos: number;
  stockBajo: number;
  sinStock: number;
  categoriasActivas: number;
};