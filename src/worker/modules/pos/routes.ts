import { and, asc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  calculateSaleTotals,
  createSaleSchema,
  normalizeSalePayments,
  round2,
  round3,
  round4,
  type PaymentMethod,
  type PosConfig,
  type PosProductItem,
  type ReceiptType,
  type SaleReceiptDetail,
} from '../../../shared/pos';
import { createDb } from '../../db';
import {
  auditoria,
  cajasTurnos,
  clientes,
  configuracion,
  movimientosInventario,
  productos,
  usuarios,
  ventaDetalles,
  ventaPagos,
  ventas,
} from '../../db/schema';
import { requireAuth, requirePermission } from '../../middleware/auth';
import type { AppEnv, AuthUser } from '../../types';

export const posRoutes = new Hono<AppEnv>();

posRoutes.use('*', requireAuth, requirePermission('pos.vender'));

function isAdminUser(user: AuthUser): boolean {
  return user.rolCodigo === 'admin' || user.permisos.includes('*');
}

function emptyToNull(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function escapeLike(value: string): string {
  return value.toLowerCase().replace(/[!%_]/g, '!$&');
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

const productSelect = {
  id: productos.id,
  codigoBarras: productos.codigoBarras,
  sku: productos.sku,
  nombre: productos.nombre,
  unidadMedida: productos.unidadMedida,
  precioVenta: productos.precioVenta,
  stockActual: productos.stockActual,
  aplicaImpuesto: productos.aplicaImpuesto,
};

function serializePosProduct(row: {
  id: number;
  codigoBarras: string | null;
  sku: string | null;
  nombre: string;
  unidadMedida: string;
  precioVenta: string;
  stockActual: string;
  aplicaImpuesto: boolean;
}): PosProductItem {
  return {
    id: row.id,
    codigoBarras: row.codigoBarras,
    sku: row.sku,
    nombre: row.nombre,
    unidadMedida: row.unidadMedida,
    precioVenta: round4(Number(row.precioVenta)),
    stockActual: round3(Number(row.stockActual)),
    controlaStock: row.unidadMedida !== 'servicio',
    aplicaImpuesto: row.aplicaImpuesto,
  };
}

function mapPosConfig(row: typeof configuracion.$inferSelect | undefined): PosConfig {
  return {
    impuestoNombre: row?.impuestoNombre ?? 'IVA',
    impuestoPorcentaje: round2(Number(row?.impuestoPorcentaje ?? 0)),
    preciosIncluyenImpuesto: false,
    descuentoMaximoCajero: round2(Number(row?.descuentoMaxCajero ?? 5)),
    permitirStockNegativo: false,
    moneda: row?.moneda ?? 'USD',
    simboloMoneda: row?.simboloMoneda ?? '$',
    nombreNegocio: row?.nombreComercial ?? 'Mi Negocio',
  };
}

async function reserveReceiptNumber(
  db: ReturnType<typeof createDb>,
  tipo: ReceiptType
): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const [cfg] = await db
      .select({
        prefijoFactura: configuracion.prefijoFactura,
        siguienteSecuencia: configuracion.siguienteSecuencia,
      })
      .from(configuracion)
      .where(eq(configuracion.id, 1))
      .limit(1);

    if (!cfg) {
      throw new Error('No existe la configuración del negocio');
    }

    const seq = cfg.siguienteSecuencia;
    const updRes = await db
      .update(configuracion)
      .set({ siguienteSecuencia: seq + 1 })
      .where(
        and(eq(configuracion.id, 1), eq(configuracion.siguienteSecuencia, seq))
      );

    const affected = extractAffectedRows(updRes);
    if (affected === null || affected === 1) {
      const padded = String(seq).padStart(6, '0');
      if (tipo === 'ticket') {
        return `TKT-${padded}`;
      }
      const cleanPrefix = (cfg.prefijoFactura || 'FAC').trim().replace(/-+$/, '') || 'FAC';
      return `${cleanPrefix}-${padded}`.slice(0, 40);
    }
  }

  throw new Error('No se pudo generar el número de comprobante por alta concurrencia');
}

async function restoreDeductedStock(
  db: ReturnType<typeof createDb>,
  deducted: Array<{ productoId: number; qty: number }>
) {
  for (const entry of deducted) {
    const qtyStr = entry.qty.toFixed(3);
    try {
      await db
        .update(productos)
        .set({
          stockActual: sql`${productos.stockActual} + CAST(${qtyStr} AS DECIMAL(12,3))`,
        })
        .where(eq(productos.id, entry.productoId));
    } catch (err) {
      console.error('Error revirtiendo stock tras fallo de venta:', entry.productoId, err);
    }
  }
}

async function loadReceiptDetail(
  db: ReturnType<typeof createDb>,
  ventaId: number
): Promise<SaleReceiptDetail | null> {
  const [header] = await db
    .select({
      id: ventas.id,
      numeroComprobante: ventas.numeroComprobante,
      tipoComprobante: ventas.tipoComprobante,
      estado: ventas.estado,
      cajaTurnoId: ventas.cajaTurnoId,
      usuarioNombre: usuarios.nombre,
      clienteId: ventas.clienteId,
      clienteIdentificacion: ventas.clienteIdentificacion,
      clienteNombre: ventas.clienteNombre,
      subtotal: ventas.subtotal,
      descuentoPorcentaje: ventas.descuentoPorcentaje,
      descuentoMonto: ventas.descuentoMonto,
      baseImponible: ventas.baseImponible,
      baseCero: ventas.baseCero,
      impuestoNombre: ventas.impuestoNombre,
      impuestoPorcentaje: ventas.impuestoPorcentaje,
      impuestoMonto: ventas.impuestoMonto,
      total: ventas.total,
      montoRecibido: ventas.montoRecibido,
      cambio: ventas.cambio,
      nota: ventas.nota,
      creadoEn: ventas.creadoEn,
    })
    .from(ventas)
    .innerJoin(usuarios, eq(ventas.usuarioId, usuarios.id))
    .where(eq(ventas.id, ventaId))
    .limit(1);

  if (!header) return null;

  const [detailRows, paymentRows] = await Promise.all([
    db
      .select()
      .from(ventaDetalles)
      .where(eq(ventaDetalles.ventaId, ventaId))
      .orderBy(asc(ventaDetalles.id)),
    db
      .select()
      .from(ventaPagos)
      .where(eq(ventaPagos.ventaId, ventaId))
      .orderBy(asc(ventaPagos.id)),
  ]);

  return {
    id: header.id,
    numeroComprobante: header.numeroComprobante,
    tipoComprobante: header.tipoComprobante as ReceiptType,
    estado: header.estado as 'completada' | 'anulada',
    cajaTurnoId: header.cajaTurnoId,
    usuarioNombre: header.usuarioNombre,
    clienteId: header.clienteId,
    clienteIdentificacion: header.clienteIdentificacion,
    clienteNombre: header.clienteNombre,
    subtotal: round2(Number(header.subtotal)),
    descuentoPorcentaje: round2(Number(header.descuentoPorcentaje)),
    descuentoMonto: round2(Number(header.descuentoMonto)),
    baseImponible: round2(Number(header.baseImponible)),
    baseCero: round2(Number(header.baseCero)),
    impuestoNombre: header.impuestoNombre,
    impuestoPorcentaje: round2(Number(header.impuestoPorcentaje)),
    impuestoMonto: round2(Number(header.impuestoMonto)),
    total: round2(Number(header.total)),
    montoRecibido: round2(Number(header.montoRecibido)),
    cambio: round2(Number(header.cambio)),
    nota: header.nota,
    creadoEn: header.creadoEn ? header.creadoEn.toISOString() : null,
    items: detailRows.map((d) => ({
      id: d.id,
      productoId: d.productoId,
      nombreProducto: d.nombreProducto,
      unidadMedida: d.unidadMedida,
      cantidad: round3(Number(d.cantidad)),
      precioUnitario: round4(Number(d.precioUnitario)),
      aplicaImpuesto: d.aplicaImpuesto,
      subtotalLinea: round2(Number(d.subtotalLinea)),
    })),
    pagos: paymentRows.map((p) => ({
      id: p.id,
      metodo: p.metodo as PaymentMethod,
      monto: round2(Number(p.monto)),
      referencia: p.referencia,
    })),
  };
}

// --- Bootstrap del POS ---
posRoutes.get('/bootstrap', async (c) => {
  const user = c.get('user');
  const admin = isAdminUser(user);
  const db = createDb(c.env.TIDB_DATABASE_URL);

  const [[cfgRow], [openShift], [cfCustomer]] = await Promise.all([
    db.select().from(configuracion).where(eq(configuracion.id, 1)).limit(1),
    db
      .select({ id: cajasTurnos.id })
      .from(cajasTurnos)
      .where(
        and(
          eq(cajasTurnos.sucursalId, user.sucursalId),
          eq(cajasTurnos.usuarioId, user.id),
          eq(cajasTurnos.estado, 'abierta')
        )
      )
      .limit(1),
    db
      .select({
        id: clientes.id,
        tipoIdentificacion: clientes.tipoIdentificacion,
        identificacion: clientes.identificacion,
        nombre: clientes.nombre,
      })
      .from(clientes)
      .where(
        and(
          eq(clientes.sucursalId, user.sucursalId),
          eq(clientes.activo, true),
          eq(clientes.tipoIdentificacion, 'consumidor_final')
        )
      )
      .limit(1),
  ]);

  const config = mapPosConfig(cfgRow);
  const maxDescuentoAplicable = admin ? 100 : config.descuentoMaximoCajero;

  return c.json({
    ok: true,
    config,
    openShiftId: openShift?.id ?? null,
    defaultCustomer: cfCustomer ?? null,
    maxDescuentoAplicable,
    isAdmin: admin,
  });
});

// --- Búsqueda y escaneo de productos ---
posRoutes.get('/products', async (c) => {
  const user = c.get('user');
  const barcode = c.req.query('barcode')?.trim() ?? '';
  const q = c.req.query('q')?.trim() ?? '';
  const db = createDb(c.env.TIDB_DATABASE_URL);

  if (barcode.length > 0) {
    const normalized = barcode.toLowerCase();
    const [match] = await db
      .select(productSelect)
      .from(productos)
      .where(
        and(
          eq(productos.sucursalId, user.sucursalId),
          eq(productos.activo, true),
          sql`(
            LOWER(COALESCE(${productos.codigoBarras}, '')) = ${normalized}
            OR LOWER(COALESCE(${productos.sku}, '')) = ${normalized}
          )`
        )
      )
      .limit(1);

    return c.json({
      ok: true,
      product: match ? serializePosProduct(match) : null,
    });
  }

  const conditions: SQL[] = [
    eq(productos.sucursalId, user.sucursalId),
    eq(productos.activo, true),
  ];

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

  const rows = await db
    .select(productSelect)
    .from(productos)
    .where(and(...conditions))
    .orderBy(asc(productos.nombre))
    .limit(40);

  return c.json({
    ok: true,
    products: rows.map(serializePosProduct),
  });
});

// --- Resumen de ventas del día para Dashboard ---
posRoutes.get('/today-summary', async (c) => {
  const user = c.get('user');
  const admin = isAdminUser(user);
  const rawOffset = Number(c.req.query('tzOffset'));
  const offsetMin =
    Number.isFinite(rawOffset) && rawOffset >= -840 && rawOffset <= 840
      ? Math.trunc(rawOffset)
      : 0;

  const nowMs = Date.now();
  const localNow = new Date(nowMs - offsetMin * 60_000);
  const startUtcMs =
    Date.UTC(localNow.getUTCFullYear(), localNow.getUTCMonth(), localNow.getUTCDate()) +
    offsetMin * 60_000;
  const startUtc = new Date(startUtcMs);
  const endUtc = new Date(startUtcMs + 86_400_000);

  const db = createDb(c.env.TIDB_DATABASE_URL);
  const [[cfg], [agg]] = await Promise.all([
    db
      .select({ simboloMoneda: configuracion.simboloMoneda })
      .from(configuracion)
      .where(eq(configuracion.id, 1))
      .limit(1),
    db
      .select({
        cantidadVentas: sql<number>`COUNT(*)`,
        totalVentas: sql<string>`COALESCE(SUM(${ventas.total}), 0)`,
      })
      .from(ventas)
      .where(
        and(
          eq(ventas.sucursalId, user.sucursalId),
          eq(ventas.estado, 'completada'),
          ...(admin ? [] : [eq(ventas.usuarioId, user.id)]),
          sql`${ventas.creadoEn} >= ${startUtc} AND ${ventas.creadoEn} < ${endUtc}`
        )
      ),
  ]);

  return c.json({
    ok: true,
    totalVentas: round2(Number(agg?.totalVentas ?? 0)),
    cantidadVentas: Number(agg?.cantidadVentas ?? 0),
    simboloMoneda: cfg?.simboloMoneda ?? '$',
    scope: admin ? 'sucursal' : 'usuario',
  });
});

// --- Registrar nueva venta ---
posRoutes.post('/sales', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = createSaleSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const user = c.get('user');
  const admin = isAdminUser(user);
  const input = parsed.data;
  const db = createDb(c.env.TIDB_DATABASE_URL);

  // 1. Verificar turno abierto, configuración y cliente
  const [[openShift], [cfgRow], [customer]] = await Promise.all([
    db
      .select({ id: cajasTurnos.id })
      .from(cajasTurnos)
      .where(
        and(
          eq(cajasTurnos.sucursalId, user.sucursalId),
          eq(cajasTurnos.usuarioId, user.id),
          eq(cajasTurnos.estado, 'abierta')
        )
      )
      .limit(1),
    db.select().from(configuracion).where(eq(configuracion.id, 1)).limit(1),
    db
      .select({
        id: clientes.id,
        identificacion: clientes.identificacion,
        nombre: clientes.nombre,
      })
      .from(clientes)
      .where(
        and(
          eq(clientes.id, input.clienteId),
          eq(clientes.sucursalId, user.sucursalId),
          eq(clientes.activo, true)
        )
      )
      .limit(1),
  ]);

  if (!openShift) {
    return c.json(
      { ok: false, error: 'Debes abrir un turno de caja antes de registrar ventas' },
      409
    );
  }

  if (!customer) {
    return c.json({ ok: false, error: 'Cliente no encontrado o inactivo' }, 404);
  }

  const config = mapPosConfig(cfgRow);
  const maxDiscount = admin ? 100 : config.descuentoMaximoCajero;
  if (input.descuentoPorcentaje > maxDiscount + 0.0001) {
    return c.json(
      { ok: false, error: `Tu rol permite un descuento máximo de ${maxDiscount}%` },
      403
    );
  }

  // 2. Consolidar ítems duplicados por productoId
  const qtyByProduct = new Map<number, number>();
  for (const item of input.items) {
    const prev = qtyByProduct.get(item.productoId) ?? 0;
    qtyByProduct.set(item.productoId, round3(prev + item.cantidad));
  }

  const productIds = Array.from(qtyByProduct.keys());
  const dbProducts = await db
    .select({
      id: productos.id,
      nombre: productos.nombre,
      unidadMedida: productos.unidadMedida,
      precioCompra: productos.precioCompra,
      precioVenta: productos.precioVenta,
      aplicaImpuesto: productos.aplicaImpuesto,
      stockActual: productos.stockActual,
      activo: productos.activo,
    })
    .from(productos)
    .where(
      and(
        eq(productos.sucursalId, user.sucursalId),
        eq(productos.activo, true),
        inArray(productos.id, productIds)
      )
    );

  const productMap = new Map(dbProducts.map((p) => [p.id, p]));
  const lines: Array<{
    product: (typeof dbProducts)[number];
    cantidad: number;
    precioUnitario: number;
    costoUnitario: number;
    subtotalLinea: number;
    controlaStock: boolean;
  }> = [];

  for (const [productoId, cantidad] of qtyByProduct.entries()) {
    const product = productMap.get(productoId);
    if (!product) {
      return c.json(
        { ok: false, error: `El producto #${productoId} no existe o está inactivo` },
        404
      );
    }

    const controlaStock = product.unidadMedida !== 'servicio';
    const currentStock = round3(Number(product.stockActual));
    if (controlaStock && currentStock < cantidad) {
      return c.json(
        {
          ok: false,
          error: `Stock insuficiente para "${product.nombre}" (disponible: ${currentStock} ${product.unidadMedida})`,
        },
        409
      );
    }

    const precioUnitario = round4(Number(product.precioVenta));
    const costoUnitario = round4(Number(product.precioCompra));
    lines.push({
      product,
      cantidad,
      precioUnitario,
      costoUnitario,
      subtotalLinea: round2(cantidad * precioUnitario),
      controlaStock,
    });
  }

  // 3. Calcular totales y normalizar pagos
  const totals = calculateSaleTotals(
    lines.map((l) => ({
      cantidad: l.cantidad,
      precioUnitario: l.precioUnitario,
      aplicaImpuesto: l.product.aplicaImpuesto,
    })),
    {
      descuentoPorcentaje: input.descuentoPorcentaje,
      impuestoPorcentaje: config.impuestoPorcentaje,
      preciosIncluyenImpuesto: config.preciosIncluyenImpuesto,
    }
  );

  const paymentNorm = normalizeSalePayments(input.pagos, totals.total);
  if (!paymentNorm.ok) {
    return c.json({ ok: false, error: paymentNorm.error }, 400);
  }

  // 4. Descontar stock atómicamente (con reversión si alguno falla)
  const deductedStock: Array<{
    productoId: number;
    qty: number;
    stockAnterior: number;
    stockNuevo: number;
    costoUnitario: number;
  }> = [];

  for (const line of lines) {
    if (!line.controlaStock) continue;
    const qtyStr = line.cantidad.toFixed(3);
    const updRes = await db
      .update(productos)
      .set({
        stockActual: sql`${productos.stockActual} - CAST(${qtyStr} AS DECIMAL(12,3))`,
      })
      .where(
        and(
          eq(productos.id, line.product.id),
          eq(productos.sucursalId, user.sucursalId),
          eq(productos.activo, true),
          sql`${productos.stockActual} >= CAST(${qtyStr} AS DECIMAL(12,3))`
        )
      );

    const affected = extractAffectedRows(updRes);
    if (typeof affected === 'number' && affected === 0) {
      await restoreDeductedStock(db, deductedStock);
      return c.json(
        {
          ok: false,
          error: `Stock insuficiente para "${line.product.nombre}" (actualizado recientemente)`,
        },
        409
      );
    }

    const [fresh] = await db
      .select({ stockActual: productos.stockActual })
      .from(productos)
      .where(eq(productos.id, line.product.id))
      .limit(1);

    const stockNuevo = round3(Number(fresh?.stockActual ?? 0));
    const stockAnterior = round3(stockNuevo + line.cantidad);

    deductedStock.push({
      productoId: line.product.id,
      qty: line.cantidad,
      stockAnterior,
      stockNuevo,
      costoUnitario: line.costoUnitario,
    });
  }

  // 5. Insertar comprobante, detalles, pagos, kardex y actualizar turno
  let ventaCommitted = false;
  let ventaId: number | null = null;
  let numeroComprobante = '';

  try {
    numeroComprobante = await reserveReceiptNumber(db, input.tipoComprobante);

    const insertSaleRes = await db.insert(ventas).values({
      sucursalId: user.sucursalId,
      cajaTurnoId: openShift.id,
      usuarioId: user.id,
      clienteId: customer.id,
      numeroComprobante,
      tipoComprobante: input.tipoComprobante,
      estado: 'completada',
      subtotal: totals.subtotal.toFixed(2),
      descuentoPorcentaje: totals.descuentoPorcentaje.toFixed(2),
      descuentoMonto: totals.descuentoMonto.toFixed(2),
      baseImponible: totals.baseImponible.toFixed(2),
      baseCero: totals.baseCero.toFixed(2),
      impuestoNombre: config.impuestoNombre,
      impuestoPorcentaje: totals.impuestoPorcentaje.toFixed(2),
      impuestoMonto: totals.impuestoMonto.toFixed(2),
      total: totals.total.toFixed(2),
      montoRecibido: paymentNorm.montoRecibido.toFixed(2),
      cambio: paymentNorm.cambio.toFixed(2),
      clienteIdentificacion: customer.identificacion,
      clienteNombre: customer.nombre,
      nota: emptyToNull(input.nota),
    });

    ventaId = extractInsertId(insertSaleRes);
    if (!ventaId) {
      const [found] = await db
        .select({ id: ventas.id })
        .from(ventas)
        .where(
          and(
            eq(ventas.sucursalId, user.sucursalId),
            eq(ventas.numeroComprobante, numeroComprobante)
          )
        )
        .limit(1);
      ventaId = found?.id ?? null;
    }

    if (!ventaId) {
      throw new Error('No se pudo recuperar el ID de la venta creada');
    }

    ventaCommitted = true;

    await db.insert(ventaDetalles).values(
      lines.map((l) => ({
        ventaId: ventaId!,
        productoId: l.product.id,
        nombreProducto: l.product.nombre,
        unidadMedida: l.product.unidadMedida,
        cantidad: l.cantidad.toFixed(3),
        precioUnitario: l.precioUnitario.toFixed(4),
        costoUnitario: l.costoUnitario.toFixed(4),
        aplicaImpuesto: l.product.aplicaImpuesto,
        subtotalLinea: l.subtotalLinea.toFixed(2),
      }))
    );

    await db.insert(ventaPagos).values(
      paymentNorm.appliedPayments.map((p) => ({
        ventaId: ventaId!,
        cajaTurnoId: openShift.id,
        metodo: p.metodo,
        monto: p.monto.toFixed(2),
        referencia: p.referencia,
      }))
    );

    if (deductedStock.length > 0) {
      await db.insert(movimientosInventario).values(
        deductedStock.map((d) => ({
          sucursalId: user.sucursalId,
          productoId: d.productoId,
          usuarioId: user.id,
          tipo: 'venta',
          cantidad: d.qty.toFixed(3),
          stockAnterior: d.stockAnterior.toFixed(3),
          stockNuevo: d.stockNuevo.toFixed(3),
          costoUnitario: d.costoUnitario.toFixed(4),
          referenciaTipo: 'venta',
          referenciaId: String(ventaId),
          nota: `Venta ${numeroComprobante}`,
        }))
      );
    }

    const cashNet = round2(
      paymentNorm.appliedPayments
        .filter((p) => p.metodo === 'efectivo')
        .reduce((acc, p) => acc + p.monto, 0)
    );
    const otherNet = round2(totals.total - cashNet);

    await db
      .update(cajasTurnos)
      .set({
        totalVentas: sql`${cajasTurnos.totalVentas} + CAST(${totals.total.toFixed(2)} AS DECIMAL(12,2))`,
        totalEfectivoVentas: sql`${cajasTurnos.totalEfectivoVentas} + CAST(${cashNet.toFixed(2)} AS DECIMAL(12,2))`,
        totalOtrosVentas: sql`${cajasTurnos.totalOtrosVentas} + CAST(${otherNet.toFixed(2)} AS DECIMAL(12,2))`,
      })
      .where(eq(cajasTurnos.id, openShift.id));

    await db.insert(auditoria).values({
      sucursalId: user.sucursalId,
      usuarioId: user.id,
      accion: 'VENTA_CREADA',
      entidad: 'ventas',
      entidadId: String(ventaId),
      detalle: {
        numeroComprobante,
        tipoComprobante: input.tipoComprobante,
        total: totals.total,
        descuentoPorcentaje: totals.descuentoPorcentaje,
        itemsCount: lines.length,
        clienteId: customer.id,
      },
      ip: getClientIp(c),
    });
  } catch (err) {
    if (!ventaCommitted) {
      await restoreDeductedStock(db, deductedStock);
    }
    throw err;
  }

  const receipt = await loadReceiptDetail(db, ventaId);
  if (!receipt) {
    return c.json({ ok: false, error: 'Venta registrada, pero no se pudo leer el comprobante' }, 500);
  }

  return c.json({ ok: true, sale: receipt }, 201);
});