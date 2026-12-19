import { and, asc, desc, eq, isNull, ne, sql, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  categorySchema,
  productCreateSchema,
  productUpdateSchema,
  stockMovementSchema,
} from '../../../shared/inventory';
import { createDb } from '../../db';
import {
  auditoria,
  categorias,
  movimientosInventario,
  productos,
  usuarios,
} from '../../db/schema';
import { requireAuth, requirePermission, requireRole } from '../../middleware/auth';
import type { AppEnv, AuthUser } from '../../types';

export const inventoryRoutes = new Hono<AppEnv>();

inventoryRoutes.use('*', requireAuth);

function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function emptyToNull(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isAdminUser(user: AuthUser): boolean {
  return user.rolCodigo === 'admin' || user.permisos.includes('*');
}

function getClientIp(c: { req: { header: (name: string) => string | undefined } }): string | null {
  return (
    c.req.header('cf-connecting-ip') ??
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ??
    null
  );
}

function extractInsertId(result: unknown): number | null {
  const candidate = Array.isArray(result) ? result[0] : result;
  if (candidate && typeof candidate === 'object') {
    const obj = candidate as Record<string, unknown>;
    const raw = obj.lastInsertId ?? obj.insertId;
    if (raw !== undefined && raw !== null) {
      const n = Number(raw);
      if (Number.isInteger(n) && n > 0) return n;
    }
  }
  return null;
}

function extractAffectedRows(result: unknown): number | null {
  const candidate = Array.isArray(result) ? result[0] : result;
  if (candidate && typeof candidate === 'object') {
    const obj = candidate as Record<string, unknown>;
    const raw = obj.rowsAffected ?? obj.affectedRows;
    if (typeof raw === 'number') return raw;
  }
  return null;
}

function escapeLike(value: string): string {
  return value.toLowerCase().replace(/[!%_]/g, '!$&');
}

const productSelect = {
  id: productos.id,
  sucursalId: productos.sucursalId,
  categoriaId: productos.categoriaId,
  categoriaNombre: categorias.nombre,
  codigoBarras: productos.codigoBarras,
  sku: productos.sku,
  nombre: productos.nombre,
  descripcion: productos.descripcion,
  unidadMedida: productos.unidadMedida,
  precioCompra: productos.precioCompra,
  precioVenta: productos.precioVenta,
  aplicaImpuesto: productos.aplicaImpuesto,
  stockActual: productos.stockActual,
  stockMinimo: productos.stockMinimo,
  activo: productos.activo,
  actualizadoEn: productos.actualizadoEn,
};

function serializeProduct(
  row: {
    id: number;
    sucursalId: number;
    categoriaId: number | null;
    categoriaNombre: string | null;
    codigoBarras: string | null;
    sku: string | null;
    nombre: string;
    descripcion: string | null;
    unidadMedida: string;
    precioCompra: string;
    precioVenta: string;
    aplicaImpuesto: boolean;
    stockActual: string;
    stockMinimo: string;
    activo: boolean;
    actualizadoEn: Date;
  },
  includeCost: boolean
) {
  return {
    id: row.id,
    sucursalId: row.sucursalId,
    categoriaId: row.categoriaId,
    categoriaNombre: row.categoriaNombre,
    codigoBarras: row.codigoBarras,
    sku: row.sku,
    nombre: row.nombre,
    descripcion: row.descripcion,
    unidadMedida: row.unidadMedida,
    precioCompra: includeCost ? Number(row.precioCompra) : null,
    precioVenta: Number(row.precioVenta),
    aplicaImpuesto: row.aplicaImpuesto,
    stockActual: Number(row.stockActual),
    stockMinimo: Number(row.stockMinimo),
    activo: row.activo,
    actualizadoEn: row.actualizadoEn ? row.actualizadoEn.toISOString() : null,
  };
}

// --- Resumen para Dashboard e Inventario ---
inventoryRoutes.get('/summary', requirePermission('productos.ver'), async (c) => {
  const user = c.get('user');
  const db = createDb(c.env.TIDB_DATABASE_URL);

  const [prodStats] = await db
    .select({
      totalProductos: sql<number>`COUNT(*)`,
      productosActivos: sql<number>`COALESCE(SUM(CASE WHEN ${productos.activo} = 1 THEN 1 ELSE 0 END), 0)`,
      stockBajo: sql<number>`COALESCE(SUM(CASE WHEN ${productos.activo} = 1 AND ${productos.stockActual} <= ${productos.stockMinimo} THEN 1 ELSE 0 END), 0)`,
      sinStock: sql<number>`COALESCE(SUM(CASE WHEN ${productos.activo} = 1 AND ${productos.stockActual} <= 0 THEN 1 ELSE 0 END), 0)`,
    })
    .from(productos)
    .where(eq(productos.sucursalId, user.sucursalId));

  const [catStats] = await db
    .select({
      categoriasActivas: sql<number>`COUNT(*)`,
    })
    .from(categorias)
    .where(and(eq(categorias.sucursalId, user.sucursalId), eq(categorias.activo, true)));

  return c.json({
    ok: true,
    summary: {
      totalProductos: Number(prodStats?.totalProductos ?? 0),
      productosActivos: Number(prodStats?.productosActivos ?? 0),
      stockBajo: Number(prodStats?.stockBajo ?? 0),
      sinStock: Number(prodStats?.sinStock ?? 0),
      categoriasActivas: Number(catStats?.categoriasActivas ?? 0),
    },
  });
});

// --- Categorías ---
inventoryRoutes.get('/categories', requirePermission('productos.ver'), async (c) => {
  const user = c.get('user');
  const admin = isAdminUser(user);
  const includeInactive = admin && c.req.query('incluirInactivas') === '1';
  const db = createDb(c.env.TIDB_DATABASE_URL);

  const conditions: SQL[] = [eq(categorias.sucursalId, user.sucursalId)];
  if (!includeInactive) {
    conditions.push(eq(categorias.activo, true));
  }

  const rows = await db
    .select({
      id: categorias.id,
      sucursalId: categorias.sucursalId,
      nombre: categorias.nombre,
      descripcion: categorias.descripcion,
      activo: categorias.activo,
      productCount: sql<number>`COUNT(${productos.id})`,
    })
    .from(categorias)
    .leftJoin(
      productos,
      and(eq(productos.categoriaId, categorias.id), eq(productos.activo, true))
    )
    .where(and(...conditions))
    .groupBy(categorias.id)
    .orderBy(asc(categorias.nombre));

  return c.json({
    ok: true,
    categories: rows.map((r) => ({
      ...r,
      productCount: Number(r.productCount ?? 0),
    })),
  });
});

inventoryRoutes.post('/categories', requireRole('admin'), async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = categorySchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const user = c.get('user');
  const db = createDb(c.env.TIDB_DATABASE_URL);
  const nombreNorm = parsed.data.nombre.toLowerCase();

  const dup = await db
    .select({ id: categorias.id })
    .from(categorias)
    .where(
      and(
        eq(categorias.sucursalId, user.sucursalId),
        sql`LOWER(${categorias.nombre}) = ${nombreNorm}`
      )
    )
    .limit(1);

  if (dup[0]) {
    return c.json({ ok: false, error: 'Ya existe una categoría con ese nombre' }, 409);
  }

  await db.insert(categorias).values({
    sucursalId: user.sucursalId,
    nombre: parsed.data.nombre,
    descripcion: emptyToNull(parsed.data.descripcion),
    activo: true,
  });

  const [created] = await db
    .select({
      id: categorias.id,
      sucursalId: categorias.sucursalId,
      nombre: categorias.nombre,
      descripcion: categorias.descripcion,
      activo: categorias.activo,
    })
    .from(categorias)
    .where(
      and(eq(categorias.sucursalId, user.sucursalId), eq(categorias.nombre, parsed.data.nombre))
    )
    .orderBy(desc(categorias.id))
    .limit(1);

  await db.insert(auditoria).values({
    sucursalId: user.sucursalId,
    usuarioId: user.id,
    accion: 'CATEGORIA_CREADA',
    entidad: 'categorias',
    entidadId: String(created.id),
    detalle: { nombre: created.nombre },
    ip: getClientIp(c),
  });

  return c.json({ ok: true, category: { ...created, productCount: 0 } }, 201);
});

inventoryRoutes.put('/categories/:id', requireRole('admin'), async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) {
    return c.json({ ok: false, error: 'ID de categoría inválido' }, 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = categorySchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const user = c.get('user');
  const db = createDb(c.env.TIDB_DATABASE_URL);

  const existing = await db
    .select({ id: categorias.id, activo: categorias.activo })
    .from(categorias)
    .where(and(eq(categorias.id, id), eq(categorias.sucursalId, user.sucursalId)))
    .limit(1);

  if (!existing[0]) {
    return c.json({ ok: false, error: 'Categoría no encontrada' }, 404);
  }

  const dup = await db
    .select({ id: categorias.id })
    .from(categorias)
    .where(
      and(
        eq(categorias.sucursalId, user.sucursalId),
        sql`LOWER(${categorias.nombre}) = ${parsed.data.nombre.toLowerCase()}`,
        ne(categorias.id, id)
      )
    )
    .limit(1);

  if (dup[0]) {
    return c.json({ ok: false, error: 'Ya existe otra categoría con ese nombre' }, 409);
  }

  const nextActivo = parsed.data.activo ?? existing[0].activo;

  await db
    .update(categorias)
    .set({
      nombre: parsed.data.nombre,
      descripcion: emptyToNull(parsed.data.descripcion),
      activo: nextActivo,
    })
    .where(and(eq(categorias.id, id), eq(categorias.sucursalId, user.sucursalId)));

  const [updated] = await db
    .select({
      id: categorias.id,
      sucursalId: categorias.sucursalId,
      nombre: categorias.nombre,
      descripcion: categorias.descripcion,
      activo: categorias.activo,
      productCount: sql<number>`COUNT(${productos.id})`,
    })
    .from(categorias)
    .leftJoin(
      productos,
      and(eq(productos.categoriaId, categorias.id), eq(productos.activo, true))
    )
    .where(eq(categorias.id, id))
    .groupBy(categorias.id)
    .limit(1);

  await db.insert(auditoria).values({
    sucursalId: user.sucursalId,
    usuarioId: user.id,
    accion: 'CATEGORIA_ACTUALIZADA',
    entidad: 'categorias',
    entidadId: String(id),
    detalle: { nombre: parsed.data.nombre, activo: nextActivo },
    ip: getClientIp(c),
  });

  return c.json({
    ok: true,
    category: { ...updated, productCount: Number(updated.productCount ?? 0) },
  });
});

// --- Productos ---
inventoryRoutes.get('/products', requirePermission('productos.ver'), async (c) => {
  const user = c.get('user');
  const admin = isAdminUser(user);
  const q = c.req.query('q')?.trim() ?? '';
  const categoriaParam = c.req.query('categoriaId')?.trim() ?? '';
  const stockBajo = c.req.query('stockBajo') === '1';
  const includeInactive = admin && c.req.query('incluirInactivos') === '1';

  const conditions: SQL[] = [eq(productos.sucursalId, user.sucursalId)];

  if (!includeInactive) {
    conditions.push(eq(productos.activo, true));
  }

  if (categoriaParam === 'sin_categoria') {
    conditions.push(isNull(productos.categoriaId));
  } else if (categoriaParam) {
    const catId = parseId(categoriaParam);
    if (catId) {
      conditions.push(eq(productos.categoriaId, catId));
    }
  }

  if (stockBajo) {
    conditions.push(sql`${productos.stockActual} <= ${productos.stockMinimo}`);
  }

  if (q.length > 0) {
    const pattern = `%${escapeLike(q)}%`;
    conditions.push(
      sql`(
        LOWER(${productos.nombre}) LIKE ${pattern} ESCAPE '!'
        OR LOWER(COALESCE(${productos.codigoBarras}, '')) LIKE ${pattern} ESCAPE '!'
        OR LOWER(COALESCE(${productos.sku}, '')) LIKE ${pattern} ESCAPE '!'
      )`
    );
  }

  const db = createDb(c.env.TIDB_DATABASE_URL);
  const rows = await db
    .select(productSelect)
    .from(productos)
    .leftJoin(categorias, eq(productos.categoriaId, categorias.id))
    .where(and(...conditions))
    .orderBy(asc(productos.nombre))
    .limit(250);

  return c.json({
    ok: true,
    products: rows.map((r) => serializeProduct(r, admin)),
  });
});

inventoryRoutes.post('/products', requireRole('admin'), async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = productCreateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const user = c.get('user');
  const d = parsed.data;
  const db = createDb(c.env.TIDB_DATABASE_URL);
  const codigoBarras = emptyToNull(d.codigoBarras);
  const sku = emptyToNull(d.sku);
  const categoriaId = d.categoriaId ?? null;

  if (categoriaId !== null) {
    const cat = await db
      .select({ id: categorias.id })
      .from(categorias)
      .where(and(eq(categorias.id, categoriaId), eq(categorias.sucursalId, user.sucursalId)))
      .limit(1);
    if (!cat[0]) {
      return c.json({ ok: false, error: 'La categoría seleccionada no existe' }, 400);
    }
  }

  if (codigoBarras) {
    const dup = await db
      .select({ id: productos.id })
      .from(productos)
      .where(
        and(
          eq(productos.sucursalId, user.sucursalId),
          eq(productos.codigoBarras, codigoBarras)
        )
      )
      .limit(1);
    if (dup[0]) {
      return c.json({ ok: false, error: 'Ya existe un producto con ese código de barras' }, 409);
    }
  }

  if (sku) {
    const dup = await db
      .select({ id: productos.id })
      .from(productos)
      .where(and(eq(productos.sucursalId, user.sucursalId), eq(productos.sku, sku)))
      .limit(1);
    if (dup[0]) {
      return c.json({ ok: false, error: 'Ya existe un producto con ese SKU' }, 409);
    }
  }

  const stockInicial = Number(d.stockInicial.toFixed(3));
  const precioCompra = Number(d.precioCompra.toFixed(4));
  const precioVenta = Number(d.precioVenta.toFixed(4));
  const stockMinimo = Number(d.stockMinimo.toFixed(3));

  const insertResult = await db.insert(productos).values({
    sucursalId: user.sucursalId,
    categoriaId,
    codigoBarras,
    sku,
    nombre: d.nombre,
    descripcion: emptyToNull(d.descripcion),
    unidadMedida: d.unidadMedida,
    precioCompra: precioCompra.toFixed(4),
    precioVenta: precioVenta.toFixed(4),
    aplicaImpuesto: d.aplicaImpuesto,
    stockActual: stockInicial.toFixed(3),
    stockMinimo: stockMinimo.toFixed(3),
    activo: true,
  });

  let createdId = extractInsertId(insertResult);
  if (!createdId) {
    const [latest] = await db
      .select({ id: productos.id })
      .from(productos)
      .where(and(eq(productos.sucursalId, user.sucursalId), eq(productos.nombre, d.nombre)))
      .orderBy(desc(productos.id))
      .limit(1);
    createdId = latest?.id ?? null;
  }

  if (!createdId) {
    return c.json({ ok: false, error: 'No se pudo recuperar el producto creado' }, 500);
  }

  if (stockInicial > 0) {
    await db.insert(movimientosInventario).values({
      sucursalId: user.sucursalId,
      productoId: createdId,
      usuarioId: user.id,
      tipo: 'entrada',
      cantidad: stockInicial.toFixed(3),
      stockAnterior: '0.000',
      stockNuevo: stockInicial.toFixed(3),
      costoUnitario: precioCompra.toFixed(4),
      referenciaTipo: 'stock_inicial',
      nota: 'Inventario inicial al registrar el producto',
    });
  }

  await db.insert(auditoria).values({
    sucursalId: user.sucursalId,
    usuarioId: user.id,
    accion: 'PRODUCTO_CREADO',
    entidad: 'productos',
    entidadId: String(createdId),
    detalle: { nombre: d.nombre, precioVenta, stockInicial },
    ip: getClientIp(c),
  });

  const [created] = await db
    .select(productSelect)
    .from(productos)
    .leftJoin(categorias, eq(productos.categoriaId, categorias.id))
    .where(eq(productos.id, createdId))
    .limit(1);

  return c.json({ ok: true, product: serializeProduct(created, true) }, 201);
});

inventoryRoutes.put('/products/:id', requireRole('admin'), async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) {
    return c.json({ ok: false, error: 'ID de producto inválido' }, 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = productUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const user = c.get('user');
  const d = parsed.data;
  const db = createDb(c.env.TIDB_DATABASE_URL);

  const existing = await db
    .select({ id: productos.id })
    .from(productos)
    .where(and(eq(productos.id, id), eq(productos.sucursalId, user.sucursalId)))
    .limit(1);

  if (!existing[0]) {
    return c.json({ ok: false, error: 'Producto no encontrado' }, 404);
  }

  const categoriaId = d.categoriaId ?? null;
  if (categoriaId !== null) {
    const cat = await db
      .select({ id: categorias.id })
      .from(categorias)
      .where(and(eq(categorias.id, categoriaId), eq(categorias.sucursalId, user.sucursalId)))
      .limit(1);
    if (!cat[0]) {
      return c.json({ ok: false, error: 'La categoría seleccionada no existe' }, 400);
    }
  }

  const codigoBarras = emptyToNull(d.codigoBarras);
  const sku = emptyToNull(d.sku);

  if (codigoBarras) {
    const dup = await db
      .select({ id: productos.id })
      .from(productos)
      .where(
        and(
          eq(productos.sucursalId, user.sucursalId),
          eq(productos.codigoBarras, codigoBarras),
          ne(productos.id, id)
        )
      )
      .limit(1);
    if (dup[0]) {
      return c.json({ ok: false, error: 'Otro producto ya usa ese código de barras' }, 409);
    }
  }

  if (sku) {
    const dup = await db
      .select({ id: productos.id })
      .from(productos)
      .where(
        and(
          eq(productos.sucursalId, user.sucursalId),
          eq(productos.sku, sku),
          ne(productos.id, id)
        )
      )
      .limit(1);
    if (dup[0]) {
      return c.json({ ok: false, error: 'Otro producto ya usa ese SKU' }, 409);
    }
  }

  await db
    .update(productos)
    .set({
      categoriaId,
      codigoBarras,
      sku,
      nombre: d.nombre,
      descripcion: emptyToNull(d.descripcion),
      unidadMedida: d.unidadMedida,
      precioCompra: d.precioCompra.toFixed(4),
      precioVenta: d.precioVenta.toFixed(4),
      aplicaImpuesto: d.aplicaImpuesto,
      stockMinimo: d.stockMinimo.toFixed(3),
      activo: d.activo,
    })
    .where(and(eq(productos.id, id), eq(productos.sucursalId, user.sucursalId)));

  await db.insert(auditoria).values({
    sucursalId: user.sucursalId,
    usuarioId: user.id,
    accion: 'PRODUCTO_ACTUALIZADO',
    entidad: 'productos',
    entidadId: String(id),
    detalle: { nombre: d.nombre, precioVenta: d.precioVenta, activo: d.activo },
    ip: getClientIp(c),
  });

  const [updated] = await db
    .select(productSelect)
    .from(productos)
    .leftJoin(categorias, eq(productos.categoriaId, categorias.id))
    .where(eq(productos.id, id))
    .limit(1);

  return c.json({ ok: true, product: serializeProduct(updated, true) });
});

// --- Kardex / Movimientos ---
inventoryRoutes.get('/products/:id/movements', requirePermission('productos.ver'), async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) {
    return c.json({ ok: false, error: 'ID de producto inválido' }, 400);
  }

  const user = c.get('user');
  const admin = isAdminUser(user);
  const db = createDb(c.env.TIDB_DATABASE_URL);

  const existing = await db
    .select({ id: productos.id })
    .from(productos)
    .where(and(eq(productos.id, id), eq(productos.sucursalId, user.sucursalId)))
    .limit(1);

  if (!existing[0]) {
    return c.json({ ok: false, error: 'Producto no encontrado' }, 404);
  }

  const rows = await db
    .select({
      id: movimientosInventario.id,
      productoId: movimientosInventario.productoId,
      usuarioNombre: usuarios.nombre,
      tipo: movimientosInventario.tipo,
      cantidad: movimientosInventario.cantidad,
      stockAnterior: movimientosInventario.stockAnterior,
      stockNuevo: movimientosInventario.stockNuevo,
      costoUnitario: movimientosInventario.costoUnitario,
      referenciaTipo: movimientosInventario.referenciaTipo,
      referenciaId: movimientosInventario.referenciaId,
      nota: movimientosInventario.nota,
      creadoEn: movimientosInventario.creadoEn,
    })
    .from(movimientosInventario)
    .leftJoin(usuarios, eq(movimientosInventario.usuarioId, usuarios.id))
    .where(
      and(
        eq(movimientosInventario.productoId, id),
        eq(movimientosInventario.sucursalId, user.sucursalId)
      )
    )
    .orderBy(desc(movimientosInventario.id))
    .limit(100);

  return c.json({
    ok: true,
    movements: rows.map((r) => ({
      id: r.id,
      productoId: r.productoId,
      usuarioNombre: r.usuarioNombre,
      tipo: r.tipo,
      cantidad: Number(r.cantidad),
      stockAnterior: Number(r.stockAnterior),
      stockNuevo: Number(r.stockNuevo),
      costoUnitario: admin && r.costoUnitario !== null ? Number(r.costoUnitario) : null,
      referenciaTipo: r.referenciaTipo,
      referenciaId: r.referenciaId,
      nota: r.nota,
      creadoEn: r.creadoEn ? r.creadoEn.toISOString() : null,
    })),
  });
});

inventoryRoutes.post('/products/:id/movements', requireRole('admin'), async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) {
    return c.json({ ok: false, error: 'ID de producto inválido' }, 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = stockMovementSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const user = c.get('user');
  const d = parsed.data;
  const qty = Number(d.cantidad.toFixed(3));
  if (qty <= 0) {
    return c.json({ ok: false, error: 'La cantidad debe ser mayor a 0' }, 400);
  }

  const isPositive = d.tipo === 'entrada' || d.tipo === 'ajuste_positivo';
  const qtyStr = qty.toFixed(3);
  const db = createDb(c.env.TIDB_DATABASE_URL);

  const [before] = await db
    .select({
      id: productos.id,
      stockActual: productos.stockActual,
      precioCompra: productos.precioCompra,
    })
    .from(productos)
    .where(and(eq(productos.id, id), eq(productos.sucursalId, user.sucursalId)))
    .limit(1);

  if (!before) {
    return c.json({ ok: false, error: 'Producto no encontrado' }, 404);
  }

  const stockActualAntes = Number(before.stockActual);
  if (!isPositive && stockActualAntes < qty) {
    return c.json(
      {
        ok: false,
        error: `Stock insuficiente. Disponible: ${stockActualAntes}`,
      },
      400
    );
  }

  const hasCustomCost = d.costoUnitario !== null && d.costoUnitario !== undefined;
  const updateFields = isPositive
    ? {
        stockActual: sql`${productos.stockActual} + ${qtyStr}`,
        ...(d.tipo === 'entrada' && d.actualizarCostoCompra && hasCustomCost
          ? { precioCompra: d.costoUnitario!.toFixed(4) }
          : {}),
      }
    : {
        stockActual: sql`${productos.stockActual} - ${qtyStr}`,
      };

  const whereClause = isPositive
    ? and(eq(productos.id, id), eq(productos.sucursalId, user.sucursalId))
    : and(
        eq(productos.id, id),
        eq(productos.sucursalId, user.sucursalId),
        sql`${productos.stockActual} >= ${qtyStr}`
      );

  const updateRes = await db.update(productos).set(updateFields).where(whereClause);
  const affected = extractAffectedRows(updateRes);
  if (!isPositive && typeof affected === 'number' && affected === 0) {
    return c.json(
      { ok: false, error: 'Stock insuficiente para registrar la salida' },
      409
    );
  }

  const [after] = await db
    .select(productSelect)
    .from(productos)
    .leftJoin(categorias, eq(productos.categoriaId, categorias.id))
    .where(eq(productos.id, id))
    .limit(1);

  const stockNuevo = Number(after.stockActual);
  const stockAnterior = Number((isPositive ? stockNuevo - qty : stockNuevo + qty).toFixed(3));
  const costoFinal = hasCustomCost
    ? d.costoUnitario!.toFixed(4)
    : d.tipo === 'entrada'
      ? before.precioCompra
      : null;

  await db.insert(movimientosInventario).values({
    sucursalId: user.sucursalId,
    productoId: id,
    usuarioId: user.id,
    tipo: d.tipo,
    cantidad: qtyStr,
    stockAnterior: stockAnterior.toFixed(3),
    stockNuevo: stockNuevo.toFixed(3),
    costoUnitario: costoFinal,
    referenciaTipo: 'ajuste_manual',
    nota: emptyToNull(d.nota),
  });

  await db.insert(auditoria).values({
    sucursalId: user.sucursalId,
    usuarioId: user.id,
    accion: 'INVENTARIO_MOVIMIENTO',
    entidad: 'productos',
    entidadId: String(id),
    detalle: { tipo: d.tipo, cantidad: qty, stockAnterior, stockNuevo },
    ip: getClientIp(c),
  });

  return c.json({ ok: true, product: serializeProduct(after, true) }, 201);
});