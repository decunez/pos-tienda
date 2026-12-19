import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  datetime,
  decimal,
  index,
  int,
  mysqlTable,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/mysql-core';
import { clientes, productos } from './catalog';
import { usuarios } from './security';

export const cajasTurnos = mysqlTable(
  'cajas_turnos',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    sucursalId: int('sucursal_id', { unsigned: true }).notNull().default(1),
    usuarioId: bigint('usuario_id', { mode: 'number', unsigned: true })
      .notNull()
      .references(() => usuarios.id),
    estado: varchar('estado', { length: 20 }).notNull().default('abierta'),
    montoInicial: decimal('monto_inicial', { precision: 12, scale: 2 })
      .notNull()
      .default('0.00'),
    montoEsperado: decimal('monto_esperado', { precision: 12, scale: 2 }),
    montoCierre: decimal('monto_cierre', { precision: 12, scale: 2 }),
    diferenciaEfectivo: decimal('diferencia_efectivo', { precision: 12, scale: 2 }),
    totalVentas: decimal('total_ventas', { precision: 12, scale: 2 })
      .notNull()
      .default('0.00'),
    totalEfectivoVentas: decimal('total_efectivo_ventas', { precision: 12, scale: 2 })
      .notNull()
      .default('0.00'),
    totalOtrosVentas: decimal('total_otros_ventas', { precision: 12, scale: 2 })
      .notNull()
      .default('0.00'),
    totalIngresos: decimal('total_ingresos', { precision: 12, scale: 2 })
      .notNull()
      .default('0.00'),
    totalEgresos: decimal('total_egresos', { precision: 12, scale: 2 })
      .notNull()
      .default('0.00'),
    arqueoCiegoAplicado: boolean('arqueo_ciego_aplicado').notNull().default(false),
    notaApertura: varchar('nota_apertura', { length: 255 }),
    notaCierre: varchar('nota_cierre', { length: 255 }),
    aperturaEn: datetime('apertura_en', { mode: 'date' })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    cierreEn: datetime('cierre_en', { mode: 'date' }),
  },
  (table) => [
    index('idx_cajas_usuario_estado').on(table.sucursalId, table.usuarioId, table.estado),
    index('idx_cajas_apertura').on(table.sucursalId, table.aperturaEn),
  ]
);

export const cajaMovimientos = mysqlTable(
  'caja_movimientos',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    sucursalId: int('sucursal_id', { unsigned: true }).notNull().default(1),
    cajaTurnoId: bigint('caja_turno_id', { mode: 'number', unsigned: true })
      .notNull()
      .references(() => cajasTurnos.id, { onDelete: 'cascade' }),
    usuarioId: bigint('usuario_id', { mode: 'number', unsigned: true })
      .notNull()
      .references(() => usuarios.id),
    tipo: varchar('tipo', { length: 20 }).notNull(),
    monto: decimal('monto', { precision: 12, scale: 2 }).notNull(),
    concepto: varchar('concepto', { length: 180 }).notNull(),
    creadoEn: datetime('creado_en', { mode: 'date' })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index('idx_caja_mov_turno').on(table.cajaTurnoId, table.creadoEn)]
);

export const ventas = mysqlTable(
  'ventas',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    sucursalId: int('sucursal_id', { unsigned: true }).notNull().default(1),
    cajaTurnoId: bigint('caja_turno_id', { mode: 'number', unsigned: true })
      .notNull()
      .references(() => cajasTurnos.id),
    usuarioId: bigint('usuario_id', { mode: 'number', unsigned: true })
      .notNull()
      .references(() => usuarios.id),
    clienteId: bigint('cliente_id', { mode: 'number', unsigned: true })
      .notNull()
      .references(() => clientes.id),
    numeroComprobante: varchar('numero_comprobante', { length: 40 }).notNull(),
    tipoComprobante: varchar('tipo_comprobante', { length: 20 })
      .notNull()
      .default('ticket'),
    estado: varchar('estado', { length: 20 }).notNull().default('completada'),
    subtotal: decimal('subtotal', { precision: 12, scale: 2 }).notNull().default('0.00'),
    descuentoPorcentaje: decimal('descuento_porcentaje', { precision: 5, scale: 2 })
      .notNull()
      .default('0.00'),
    descuentoMonto: decimal('descuento_monto', { precision: 12, scale: 2 })
      .notNull()
      .default('0.00'),
    baseImponible: decimal('base_imponible', { precision: 12, scale: 2 })
      .notNull()
      .default('0.00'),
    baseCero: decimal('base_cero', { precision: 12, scale: 2 }).notNull().default('0.00'),
    impuestoNombre: varchar('impuesto_nombre', { length: 20 }).notNull().default('IVA'),
    impuestoPorcentaje: decimal('impuesto_porcentaje', { precision: 5, scale: 2 })
      .notNull()
      .default('0.00'),
    impuestoMonto: decimal('impuesto_monto', { precision: 12, scale: 2 })
      .notNull()
      .default('0.00'),
    total: decimal('total', { precision: 12, scale: 2 }).notNull().default('0.00'),
    montoRecibido: decimal('monto_recibido', { precision: 12, scale: 2 })
      .notNull()
      .default('0.00'),
    cambio: decimal('cambio', { precision: 12, scale: 2 }).notNull().default('0.00'),
    clienteIdentificacion: varchar('cliente_identificacion', { length: 20 }).notNull(),
    clienteNombre: varchar('cliente_nombre', { length: 150 }).notNull(),
    nota: varchar('nota', { length: 255 }),
    anuladaEn: datetime('anulada_en', { mode: 'date' }),
    anuladaPor: bigint('anulada_por', { mode: 'number', unsigned: true }).references(
      () => usuarios.id,
      { onDelete: 'set null' }
    ),
    motivoAnulacion: varchar('motivo_anulacion', { length: 255 }),
    creadoEn: datetime('creado_en', { mode: 'date' })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex('uq_ventas_numero').on(table.sucursalId, table.numeroComprobante),
    index('idx_ventas_turno').on(table.cajaTurnoId),
    index('idx_ventas_fecha').on(table.sucursalId, table.creadoEn),
    index('idx_ventas_cliente').on(table.clienteId),
  ]
);

export const ventaDetalles = mysqlTable(
  'venta_detalles',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    ventaId: bigint('venta_id', { mode: 'number', unsigned: true })
      .notNull()
      .references(() => ventas.id, { onDelete: 'cascade' }),
    productoId: bigint('producto_id', { mode: 'number', unsigned: true })
      .notNull()
      .references(() => productos.id),
    nombreProducto: varchar('nombre_producto', { length: 150 }).notNull(),
    unidadMedida: varchar('unidad_medida', { length: 20 }).notNull().default('unidad'),
    cantidad: decimal('cantidad', { precision: 12, scale: 3 }).notNull(),
    precioUnitario: decimal('precio_unitario', { precision: 12, scale: 4 }).notNull(),
    costoUnitario: decimal('costo_unitario', { precision: 12, scale: 4 })
      .notNull()
      .default('0.0000'),
    aplicaImpuesto: boolean('aplica_impuesto').notNull().default(true),
    subtotalLinea: decimal('subtotal_linea', { precision: 12, scale: 2 }).notNull(),
  },
  (table) => [
    index('idx_vdet_venta').on(table.ventaId),
    index('idx_vdet_producto').on(table.productoId),
  ]
);

export const ventaPagos = mysqlTable(
  'venta_pagos',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    ventaId: bigint('venta_id', { mode: 'number', unsigned: true })
      .notNull()
      .references(() => ventas.id, { onDelete: 'cascade' }),
    cajaTurnoId: bigint('caja_turno_id', { mode: 'number', unsigned: true })
      .notNull()
      .references(() => cajasTurnos.id),
    metodo: varchar('metodo', { length: 30 }).notNull(),
    monto: decimal('monto', { precision: 12, scale: 2 }).notNull(),
    referencia: varchar('referencia', { length: 100 }),
    creadoEn: datetime('creado_en', { mode: 'date' })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index('idx_vpagos_venta').on(table.ventaId),
    index('idx_vpagos_turno').on(table.cajaTurnoId, table.metodo),
  ]
);