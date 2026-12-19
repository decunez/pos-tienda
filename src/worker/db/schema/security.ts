import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  datetime,
  decimal,
  index,
  int,
  json,
  mysqlTable,
  varchar,
} from 'drizzle-orm/mysql-core';

export const configuracion = mysqlTable('configuracion', {
  id: int('id', { unsigned: true }).primaryKey(),
  sucursalId: int('sucursal_id', { unsigned: true }).notNull().default(1),
  nombreComercial: varchar('nombre_comercial', { length: 150 }).notNull(),
  razonSocial: varchar('razon_social', { length: 150 }),
  ruc: varchar('ruc', { length: 20 }),
  direccion: varchar('direccion', { length: 255 }),
  telefono: varchar('telefono', { length: 30 }),
  correo: varchar('correo', { length: 120 }),
  logoUrl: varchar('logo_url', { length: 255 }),
  moneda: varchar('moneda', { length: 10 }).notNull().default('USD'),
  simboloMoneda: varchar('simbolo_moneda', { length: 5 }).notNull().default('$'),
  impuestoNombre: varchar('impuesto_nombre', { length: 20 }).notNull().default('IVA'),
  impuestoPorcentaje: decimal('impuesto_porcentaje', { precision: 5, scale: 2 })
    .notNull()
    .default('0.00'),
  prefijoFactura: varchar('prefijo_factura', { length: 20 }).notNull().default('FAC-001'),
  siguienteSecuencia: int('siguiente_secuencia', { unsigned: true }).notNull().default(1),
  pieTicket: varchar('pie_ticket', { length: 255 }).notNull().default('Gracias por su compra'),
  arqueoCiego: boolean('arqueo_ciego').notNull().default(false),
  descuentoMaxCajero: decimal('descuento_max_cajero', { precision: 5, scale: 2 })
    .notNull()
    .default('5.00'),
  actualizadoEn: datetime('actualizado_en', { mode: 'date' })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`)
    .$onUpdate(() => new Date()),
});

export const rolesPermisos = mysqlTable('roles_permisos', {
  codigo: varchar('codigo', { length: 30 }).primaryKey(),
  nombre: varchar('nombre', { length: 60 }).notNull(),
  descripcion: varchar('descripcion', { length: 255 }),
  permisos: json('permisos').$type<string[]>().notNull(),
  activo: boolean('activo').notNull().default(true),
  creadoEn: datetime('creado_en', { mode: 'date' })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

export const usuarios = mysqlTable('usuarios', {
  id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
  sucursalId: int('sucursal_id', { unsigned: true }).notNull().default(1),
  nombre: varchar('nombre', { length: 120 }).notNull(),
  usuario: varchar('usuario', { length: 60 }).notNull().unique(),
  correo: varchar('correo', { length: 120 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 128 }).notNull(),
  passwordSalt: varchar('password_salt', { length: 64 }).notNull(),
  rolCodigo: varchar('rol_codigo', { length: 30 })
    .notNull()
    .references(() => rolesPermisos.codigo),
  activo: boolean('activo').notNull().default(true),
  intentosFallidos: int('intentos_fallidos', { unsigned: true }).notNull().default(0),
  bloqueadoHasta: datetime('bloqueado_hasta', { mode: 'date' }),
  ultimoAcceso: datetime('ultimo_acceso', { mode: 'date' }),
  creadoEn: datetime('creado_en', { mode: 'date' })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  actualizadoEn: datetime('actualizado_en', { mode: 'date' })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`)
    .$onUpdate(() => new Date()),
});

export const sesiones = mysqlTable(
  'sesiones',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    usuarioId: bigint('usuario_id', { mode: 'number', unsigned: true })
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
    userAgent: varchar('user_agent', { length: 255 }),
    ip: varchar('ip', { length: 45 }),
    expiraEn: datetime('expira_en', { mode: 'date' }).notNull(),
    revocadaEn: datetime('revocada_en', { mode: 'date' }),
    creadoEn: datetime('creado_en', { mode: 'date' })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index('idx_sesiones_usuario').on(table.usuarioId),
    index('idx_sesiones_expira').on(table.expiraEn),
  ]
);

export const auditoria = mysqlTable(
  'auditoria',
  {
    id: bigint('id', { mode: 'number', unsigned: true }).autoincrement().primaryKey(),
    sucursalId: int('sucursal_id', { unsigned: true }).notNull().default(1),
    usuarioId: bigint('usuario_id', { mode: 'number', unsigned: true }).references(
      () => usuarios.id,
      { onDelete: 'set null' }
    ),
    accion: varchar('accion', { length: 80 }).notNull(),
    entidad: varchar('entidad', { length: 60 }).notNull(),
    entidadId: varchar('entidad_id', { length: 64 }),
    detalle: json('detalle').$type<Record<string, unknown>>(),
    ip: varchar('ip', { length: 45 }),
    creadoEn: datetime('creado_en', { mode: 'date' })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index('idx_auditoria_entidad').on(table.entidad, table.entidadId),
    index('idx_auditoria_creado').on(table.creadoEn),
  ]
);