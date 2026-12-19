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
import { usuarios } from './security';

export const categorias = mysqlTable(
  'categorias',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    sucursalId: int('sucursal_id', { unsigned: true }).notNull().default(1),
    nombre: varchar('nombre', { length: 80 }).notNull(),
    descripcion: varchar('descripcion', { length: 255 }),
    activo: boolean('activo').notNull().default(true),
    creadoEn: datetime('creado_en', { mode: 'date' })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    actualizadoEn: datetime('actualizado_en', { mode: 'date' })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`)
      .$onUpdate(() => new Date()),
  },
  (table) => [uniqueIndex('uq_categorias_nombre').on(table.sucursalId, table.nombre)]
);

export const productos = mysqlTable(
  'productos',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    sucursalId: int('sucursal_id', { unsigned: true }).notNull().default(1),
    categoriaId: bigint('categoria_id', { mode: 'number', unsigned: true }).references(
      () => categorias.id,
      { onDelete: 'set null' }
    ),
    codigoBarras: varchar('codigo_barras', { length: 64 }),
    sku: varchar('sku', { length: 64 }),
    nombre: varchar('nombre', { length: 150 }).notNull(),
    descripcion: varchar('descripcion', { length: 500 }),
    unidadMedida: varchar('unidad_medida', { length: 20 }).notNull().default('unidad'),
    precioCompra: decimal('precio_compra', { precision: 12, scale: 4 })
      .notNull()
      .default('0.0000'),
    precioVenta: decimal('precio_venta', { precision: 12, scale: 4 })
      .notNull()
      .default('0.0000'),
    aplicaImpuesto: boolean('aplica_impuesto').notNull().default(true),
    stockActual: decimal('stock_actual', { precision: 12, scale: 3 })
      .notNull()
      .default('0.000'),
    stockMinimo: decimal('stock_minimo', { precision: 12, scale: 3 })
      .notNull()
      .default('0.000'),
    activo: boolean('activo').notNull().default(true),
    creadoEn: datetime('creado_en', { mode: 'date' })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    actualizadoEn: datetime('actualizado_en', { mode: 'date' })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`)
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('uq_productos_codigo_barras').on(table.sucursalId, table.codigoBarras),
    uniqueIndex('uq_productos_sku').on(table.sucursalId, table.sku),
    index('idx_productos_nombre').on(table.nombre),
    index('idx_productos_categoria').on(table.categoriaId),
  ]
);

export const movimientosInventario = mysqlTable(
  'movimientos_inventario',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    sucursalId: int('sucursal_id', { unsigned: true }).notNull().default(1),
    productoId: bigint('producto_id', { mode: 'number', unsigned: true })
      .notNull()
      .references(() => productos.id, { onDelete: 'restrict' }),
    usuarioId: bigint('usuario_id', { mode: 'number', unsigned: true }).references(
      () => usuarios.id,
      { onDelete: 'set null' }
    ),
    tipo: varchar('tipo', { length: 30 }).notNull(),
    cantidad: decimal('cantidad', { precision: 12, scale: 3 }).notNull(),
    stockAnterior: decimal('stock_anterior', { precision: 12, scale: 3 }).notNull(),
    stockNuevo: decimal('stock_nuevo', { precision: 12, scale: 3 }).notNull(),
    costoUnitario: decimal('costo_unitario', { precision: 12, scale: 4 }),
    referenciaTipo: varchar('referencia_tipo', { length: 40 }),
    referenciaId: varchar('referencia_id', { length: 64 }),
    nota: varchar('nota', { length: 255 }),
    creadoEn: datetime('creado_en', { mode: 'date' })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index('idx_mov_producto_fecha').on(table.productoId, table.creadoEn)]
);

export const clientes = mysqlTable(
  'clientes',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    sucursalId: int('sucursal_id', { unsigned: true }).notNull().default(1),
    tipoIdentificacion: varchar('tipo_identificacion', { length: 20 })
      .notNull()
      .default('cedula'),
    identificacion: varchar('identificacion', { length: 20 }).notNull(),
    nombre: varchar('nombre', { length: 150 }).notNull(),
    correo: varchar('correo', { length: 120 }),
    telefono: varchar('telefono', { length: 30 }),
    direccion: varchar('direccion', { length: 255 }),
    activo: boolean('activo').notNull().default(true),
    creadoEn: datetime('creado_en', { mode: 'date' })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    actualizadoEn: datetime('actualizado_en', { mode: 'date' })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`)
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex('uq_clientes_identificacion').on(table.sucursalId, table.identificacion),
    index('idx_clientes_nombre').on(table.nombre),
  ]
);

export const proveedores = mysqlTable(
  'proveedores',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    sucursalId: int('sucursal_id', { unsigned: true }).notNull().default(1),
    ruc: varchar('ruc', { length: 20 }),
    nombreComercial: varchar('nombre_comercial', { length: 150 }).notNull(),
    contacto: varchar('contacto', { length: 120 }),
    telefono: varchar('telefono', { length: 30 }),
    correo: varchar('correo', { length: 120 }),
    direccion: varchar('direccion', { length: 255 }),
    activo: boolean('activo').notNull().default(true),
    creadoEn: datetime('creado_en', { mode: 'date' })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
    actualizadoEn: datetime('actualizado_en', { mode: 'date' })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`)
      .$onUpdate(() => new Date()),
  },
  (table) => [index('idx_proveedores_nombre').on(table.sucursalId, table.nombreComercial)]
);