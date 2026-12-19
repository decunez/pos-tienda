import { and, desc, eq, sql, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import { round2, round3, round4, type PaymentMethod } from '../../../shared/pos';
import type {
  AuditLogRow,
  CashierBreakdownRow,
  CashReportRow,
  DailySalesRow,
  InventoryValuationItem,
  PaymentBreakdownRow,
  ProductSalesRow,
  ReportBusinessMeta,
  StockStatusFilter,
} from '../../../shared/reports';
import { createDb } from '../../db';
import {
  auditoria,
  cajasTurnos,
  categorias,
  configuracion,
  productos,
  usuarios,
  ventaDetalles,
  ventaPagos,
  ventas,
} from '../../db/schema';
import { requireAuth, requireRole } from '../../middleware/auth';
import type { AppEnv } from '../../types';

export const reportsRoutes = new Hono<AppEnv>();

reportsRoutes.use('*', requireAuth, requireRole('admin'));

const MAX_SALES_SCAN = 10000;

function escapeLike(value: string): string {
  return value.toLowerCase().replace(/[!%_]/g, '!$&');
}

function formatUtcDateOnly(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatLocalDayKey(utcDate: Date, offsetMin: number): string {
  return formatUtcDateOnly(new Date(utcDate.getTime() - offsetMin * 60_000));
}

function parseLocalDateStartUtc(raw: string, offsetMin: number): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    utcCheck.getUTCFullYear() !== year ||
    utcCheck.getUTCMonth() !== month - 1 ||
    utcCheck.getUTCDate() !== day
  ) {
    return null;
  }
  return new Date(utcCheck.getTime() + offsetMin * 60_000);
}

function resolveDateRange(c: { req: { query: (name: string) => string | undefined } }):
  | {
      ok: true;
      desde: string;
      hasta: string;
      startUtc: Date;
      endUtc: Date;
      offsetMin: number;
    }
  | { ok: false; error: string } {
  const rawOffset = Number(c.req.query('tzOffset'));
  const offsetMin =
    Number.isFinite(rawOffset) && rawOffset >= -840 && rawOffset <= 840
      ? Math.trunc(rawOffset)
      : 0;

  const nowLocal = new Date(Date.now() - offsetMin * 60_000);
  const defaultEnd = formatUtcDateOnly(nowLocal);
  const defaultStart = formatUtcDateOnly(new Date(nowLocal.getTime() - 29 * 86_400_000));

  const desde = c.req.query('desde')?.trim() || defaultStart;
  const hasta = c.req.query('hasta')?.trim() || defaultEnd;

  const startUtc = parseLocalDateStartUtc(desde, offsetMin);
  const hastaStartUtc = parseLocalDateStartUtc(hasta, offsetMin);

  if (!startUtc || !hastaStartUtc) {
    return { ok: false, error: 'Rango de fechas inválido (usa formato YYYY-MM-DD)' };
  }
  if (startUtc.getTime() > hastaStartUtc.getTime()) {
    return { ok: false, error: 'La fecha inicial no puede ser posterior a la fecha final' };
  }

  return {
    ok: true,
    desde,
    hasta,
    startUtc,
    endUtc: new Date(hastaStartUtc.getTime() + 86_400_000),
    offsetMin,
  };
}

async function getBusinessMeta(db: ReturnType<typeof createDb>): Promise<ReportBusinessMeta> {
  const [row] = await db
    .select({
      nombreComercial: configuracion.nombreComercial,
      razonSocial: configuracion.razonSocial,
      ruc: configuracion.ruc,
      direccion: configuracion.direccion,
      telefono: configuracion.telefono,
      moneda: configuracion.moneda,
      simboloMoneda: configuracion.simboloMoneda,
      impuestoNombre: configuracion.impuestoNombre,
    })
    .from(configuracion)
    .where(eq(configuracion.id, 1))
    .limit(1);

  return {
    nombreComercial: row?.nombreComercial ?? 'Mi Negocio',
    razonSocial: row?.razonSocial ?? null,
    ruc: row?.ruc ?? null,
    direccion: row?.direccion ?? null,
    telefono: row?.telefono ?? null,
    moneda: row?.moneda ?? 'USD',
    simboloMoneda: row?.simboloMoneda ?? '$',
    impuestoNombre: row?.impuestoNombre ?? 'IVA',
  };
}

// --- 1. Reporte de Ventas y Utilidades ---
reportsRoutes.get('/sales', async (c) => {
  const range = resolveDateRange(c);
  if (!range.ok) {
    return c.json({ ok: false, error: range.error }, 400);
  }

  const user = c.get('user');
  const db = createDb(c.env.TIDB_DATABASE_URL);
  const dateCond = sql`${ventas.creadoEn} >= ${range.startUtc} AND ${ventas.creadoEn} < ${range.endUtc}`;
  const baseWhere = and(eq(ventas.sucursalId, user.sucursalId), dateCond);
  const completedWhere = and(baseWhere, eq(ventas.estado, 'completada'));

  const [business, saleRows, costRows, paymentRows] = await Promise.all([
    getBusinessMeta(db),
    db
      .select({
        id: ventas.id,
        usuarioId: ventas.usuarioId,
        usuarioNombre: usuarios.nombre,
        estado: ventas.estado,
        subtotal: ventas.subtotal,
        descuentoMonto: ventas.descuentoMonto,
        baseImponible: ventas.baseImponible,
        baseCero: ventas.baseCero,
        impuestoMonto: ventas.impuestoMonto,
        total: ventas.total,
        creadoEn: ventas.creadoEn,
      })
      .from(ventas)
      .innerJoin(usuarios, eq(ventas.usuarioId, usuarios.id))
      .where(baseWhere)
      .orderBy(desc(ventas.creadoEn))
      .limit(MAX_SALES_SCAN + 1),
    db
      .select({
        ventaId: ventaDetalles.ventaId,
        costo: sql<string>`COALESCE(SUM(${ventaDetalles.cantidad} * ${ventaDetalles.costoUnitario}), 0)`,
      })
      .from(ventaDetalles)
      .innerJoin(ventas, eq(ventaDetalles.ventaId, ventas.id))
      .where(completedWhere)
      .groupBy(ventaDetalles.ventaId),
    db
      .select({
        metodo: ventaPagos.metodo,
        cantidadPagos: sql<number>`COUNT(*)`,
        total: sql<string>`COALESCE(SUM(${ventaPagos.monto}), 0)`,
      })
      .from(ventaPagos)
      .innerJoin(ventas, eq(ventaPagos.ventaId, ventas.id))
      .where(completedWhere)
      .groupBy(ventaPagos.metodo),
  ]);

  const truncated = saleRows.length > MAX_SALES_SCAN;
  const rowsToProcess = truncated ? saleRows.slice(0, MAX_SALES_SCAN) : saleRows;

  const costBySaleId = new Map<number, number>();
  for (const row of costRows) {
    costBySaleId.set(row.ventaId, round2(Number(row.costo)));
  }

  let cantidadCompletadas = 0;
  let cantidadAnuladas = 0;
  let ventaBrutaItems = 0;
  let descuentos = 0;
  let ventaNetaSinImpuestos = 0;
  let impuestos = 0;
  let totalFacturado = 0;
  let totalAnuladas = 0;
  let costoEstimado = 0;

  const dailyMap = new Map<string, DailySalesRow>();
  const cashierMap = new Map<number, CashierBreakdownRow>();

  for (const s of rowsToProcess) {
    const totalNum = round2(Number(s.total));
    if (s.estado === 'anulada') {
      cantidadAnuladas += 1;
      totalAnuladas = round2(totalAnuladas + totalNum);
      continue;
    }

    const subtotalNum = round2(Number(s.subtotal));
    const descNum = round2(Number(s.descuentoMonto));
    const taxNum = round2(Number(s.impuestoMonto));
    const netaNum = round2(Number(s.baseImponible) + Number(s.baseCero));
    const costNum = costBySaleId.get(s.id) ?? 0;
    const profitNum = round2(netaNum - costNum);

    cantidadCompletadas += 1;
    ventaBrutaItems = round2(ventaBrutaItems + subtotalNum);
    descuentos = round2(descuentos + descNum);
    ventaNetaSinImpuestos = round2(ventaNetaSinImpuestos + netaNum);
    impuestos = round2(impuestos + taxNum);
    totalFacturado = round2(totalFacturado + totalNum);
    costoEstimado = round2(costoEstimado + costNum);

    const dayKey = formatLocalDayKey(s.creadoEn, range.offsetMin);
    const dayEntry = dailyMap.get(dayKey) ?? {
      fecha: dayKey,
      cantidadVentas: 0,
      ventaNeta: 0,
      impuestos: 0,
      total: 0,
      costo: 0,
      utilidad: 0,
    };
    dayEntry.cantidadVentas += 1;
    dayEntry.ventaNeta = round2(dayEntry.ventaNeta + netaNum);
    dayEntry.impuestos = round2(dayEntry.impuestos + taxNum);
    dayEntry.total = round2(dayEntry.total + totalNum);
    dayEntry.costo = round2(dayEntry.costo + costNum);
    dayEntry.utilidad = round2(dayEntry.utilidad + profitNum);
    dailyMap.set(dayKey, dayEntry);

    const cashierEntry = cashierMap.get(s.usuarioId) ?? {
      usuarioId: s.usuarioId,
      usuarioNombre: s.usuarioNombre,
      cantidadVentas: 0,
      ventaNeta: 0,
      total: 0,
    };
    cashierEntry.cantidadVentas += 1;
    cashierEntry.ventaNeta = round2(cashierEntry.ventaNeta + netaNum);
    cashierEntry.total = round2(cashierEntry.total + totalNum);
    cashierMap.set(s.usuarioId, cashierEntry);
  }

  const utilidadBruta = round2(ventaNetaSinImpuestos - costoEstimado);
  const margenPorcentaje =
    ventaNetaSinImpuestos > 0
      ? round2((utilidadBruta / ventaNetaSinImpuestos) * 100)
      : 0;
  const ticketPromedio =
    cantidadCompletadas > 0 ? round2(totalFacturado / cantidadCompletadas) : 0;

  const daily = Array.from(dailyMap.values()).sort((a, b) =>
    a.fecha.localeCompare(b.fecha)
  );
  const byPayment: PaymentBreakdownRow[] = paymentRows
    .map((p) => ({
      metodo: p.metodo as PaymentMethod,
      cantidadPagos: Number(p.cantidadPagos),
      total: round2(Number(p.total)),
    }))
    .sort((a, b) => b.total - a.total);
  const byCashier = Array.from(cashierMap.values()).sort((a, b) => b.total - a.total);

  return c.json({
    ok: true,
    desde: range.desde,
    hasta: range.hasta,
    business,
    summary: {
      cantidadCompletadas,
      cantidadAnuladas,
      ventaBrutaItems,
      descuentos,
      ventaNetaSinImpuestos,
      impuestos,
      totalFacturado,
      totalAnuladas,
      costoEstimado,
      utilidadBruta,
      margenPorcentaje,
      ticketPromedio,
    },
    daily,
    byPayment,
    byCashier,
    truncated,
  });
});

// --- 2. Ranking de Productos más vendidos ---
reportsRoutes.get('/products', async (c) => {
  const range = resolveDateRange(c);
  if (!range.ok) {
    return c.json({ ok: false, error: range.error }, 400);
  }

  const user = c.get('user');
  const db = createDb(c.env.TIDB_DATABASE_URL);
  const whereClause = and(
    eq(ventas.sucursalId, user.sucursalId),
    eq(ventas.estado, 'completada'),
    sql`${ventas.creadoEn} >= ${range.startUtc} AND ${ventas.creadoEn} < ${range.endUtc}`
  );

  const [business, rows] = await Promise.all([
    getBusinessMeta(db),
    db
      .select({
        productoId: ventaDetalles.productoId,
        nombreProducto: sql<string>`MAX(${ventaDetalles.nombreProducto})`,
        unidadMedida: sql<string>`MAX(${ventaDetalles.unidadMedida})`,
        cantidadVendida: sql<string>`COALESCE(SUM(${ventaDetalles.cantidad}), 0)`,
        ventaBruta: sql<string>`COALESCE(SUM(${ventaDetalles.subtotalLinea}), 0)`,
        costoTotal: sql<string>`COALESCE(SUM(${ventaDetalles.cantidad} * ${ventaDetalles.costoUnitario}), 0)`,
      })
      .from(ventaDetalles)
      .innerJoin(ventas, eq(ventaDetalles.ventaId, ventas.id))
      .where(whereClause)
      .groupBy(ventaDetalles.productoId)
      .orderBy(desc(sql`SUM(${ventaDetalles.subtotalLinea})`))
      .limit(200),
  ]);

  const list: ProductSalesRow[] = rows.map((r) => {
    const ventaBruta = round2(Number(r.ventaBruta));
    const costoTotal = round2(Number(r.costoTotal));
    const utilidadBruta = round2(ventaBruta - costoTotal);
    const margenPorcentaje =
      ventaBruta > 0 ? round2((utilidadBruta / ventaBruta) * 100) : 0;

    return {
      productoId: r.productoId,
      nombreProducto: r.nombreProducto,
      unidadMedida: r.unidadMedida,
      cantidadVendida: round3(Number(r.cantidadVendida)),
      ventaBruta,
      costoTotal,
      utilidadBruta,
      margenPorcentaje,
    };
  });

  return c.json({
    ok: true,
    desde: range.desde,
    hasta: range.hasta,
    business,
    products: list,
  });
});

// --- 3. Inventario Valorizado ---
reportsRoutes.get('/inventory', async (c) => {
  const user = c.get('user');
  const q = c.req.query('q')?.trim() ?? '';
  const estado = c.req.query('estado')?.trim() ?? '';
  const db = createDb(c.env.TIDB_DATABASE_URL);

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

  const [business, rows] = await Promise.all([
    getBusinessMeta(db),
    db
      .select({
        id: productos.id,
        codigoBarras: productos.codigoBarras,
        sku: productos.sku,
        nombre: productos.nombre,
        categoriaNombre: categorias.nombre,
        unidadMedida: productos.unidadMedida,
        stockActual: productos.stockActual,
        stockMinimo: productos.stockMinimo,
        precioCompra: productos.precioCompra,
        precioVenta: productos.precioVenta,
      })
      .from(productos)
      .leftJoin(categorias, eq(productos.categoriaId, categorias.id))
      .where(and(...conditions))
      .orderBy(productos.nombre)
      .limit(500),
  ]);

  let unidadesEnStock = 0;
  let valorInventarioCosto = 0;
  let valorInventarioVenta = 0;
  let productosStockBajo = 0;
  let productosSinStock = 0;

  const allItems: InventoryValuationItem[] = rows.map((r) => {
    const stockActual = round3(Number(r.stockActual));
    const stockMinimo = round3(Number(r.stockMinimo));
    const precioCompra = round4(Number(r.precioCompra));
    const precioVenta = round4(Number(r.precioVenta));
    const isService = r.unidadMedida === 'servicio';

    let estadoStock: StockStatusFilter = 'ok';
    if (isService) {
      estadoStock = 'servicio';
    } else if (stockActual <= 0) {
      estadoStock = 'sin_stock';
      productosSinStock += 1;
    } else if (stockMinimo > 0 && stockActual <= stockMinimo) {
      estadoStock = 'bajo';
      productosStockBajo += 1;
    }

    const stockForValue = !isService && stockActual > 0 ? stockActual : 0;
    const valorCosto = round2(stockForValue * precioCompra);
    const valorVenta = round2(stockForValue * precioVenta);

    unidadesEnStock = round3(unidadesEnStock + stockForValue);
    valorInventarioCosto = round2(valorInventarioCosto + valorCosto);
    valorInventarioVenta = round2(valorInventarioVenta + valorVenta);

    return {
      id: r.id,
      codigo: r.codigoBarras || r.sku || null,
      nombre: r.nombre,
      categoriaNombre: r.categoriaNombre ?? null,
      unidadMedida: r.unidadMedida,
      stockActual,
      stockMinimo,
      precioCompra,
      precioVenta,
      valorCosto,
      valorVenta,
      estadoStock,
    };
  });

  const filteredItems =
    estado === 'sin_stock' ||
    estado === 'bajo' ||
    estado === 'ok' ||
    estado === 'servicio'
      ? allItems.filter((item) => item.estadoStock === estado)
      : allItems;

  return c.json({
    ok: true,
    business,
    summary: {
      totalActivos: allItems.length,
      unidadesEnStock,
      valorInventarioCosto,
      valorInventarioVenta,
      utilidadPotencial: round2(valorInventarioVenta - valorInventarioCosto),
      productosStockBajo,
      productosSinStock,
    },
    items: filteredItems,
  });
});

// --- 4. Reporte de Arqueos de Caja ---
reportsRoutes.get('/cash', async (c) => {
  const range = resolveDateRange(c);
  if (!range.ok) {
    return c.json({ ok: false, error: range.error }, 400);
  }

  const estado = c.req.query('estado')?.trim() ?? '';
  const user = c.get('user');
  const db = createDb(c.env.TIDB_DATABASE_URL);

  const conditions: SQL[] = [
    eq(cajasTurnos.sucursalId, user.sucursalId),
    sql`${cajasTurnos.aperturaEn} >= ${range.startUtc} AND ${cajasTurnos.aperturaEn} < ${range.endUtc}`,
  ];
  if (estado === 'abierta' || estado === 'cerrada') {
    conditions.push(eq(cajasTurnos.estado, estado));
  }

  const [business, rows] = await Promise.all([
    getBusinessMeta(db),
    db
      .select({
        id: cajasTurnos.id,
        usuarioNombre: usuarios.nombre,
        estado: cajasTurnos.estado,
        aperturaEn: cajasTurnos.aperturaEn,
        cierreEn: cajasTurnos.cierreEn,
        montoInicial: cajasTurnos.montoInicial,
        totalVentas: cajasTurnos.totalVentas,
        totalEfectivoVentas: cajasTurnos.totalEfectivoVentas,
        totalOtrosVentas: cajasTurnos.totalOtrosVentas,
        totalIngresos: cajasTurnos.totalIngresos,
        totalEgresos: cajasTurnos.totalEgresos,
        montoEsperado: cajasTurnos.montoEsperado,
        montoCierre: cajasTurnos.montoCierre,
        diferenciaEfectivo: cajasTurnos.diferenciaEfectivo,
        arqueoCiegoAplicado: cajasTurnos.arqueoCiegoAplicado,
      })
      .from(cajasTurnos)
      .innerJoin(usuarios, eq(cajasTurnos.usuarioId, usuarios.id))
      .where(and(...conditions))
      .orderBy(desc(cajasTurnos.aperturaEn))
      .limit(200),
  ]);

  let abiertos = 0;
  let cerrados = 0;
  let totalVentas = 0;
  let totalIngresos = 0;
  let totalEgresos = 0;
  let diferenciaAcumulada = 0;
  let sobrantes = 0;
  let faltantes = 0;

  const shifts: CashReportRow[] = rows.map((r) => {
    const isClosed = r.estado === 'cerrada';
    if (isClosed) cerrados += 1;
    else abiertos += 1;

    const tVentas = round2(Number(r.totalVentas));
    const tIng = round2(Number(r.totalIngresos));
    const tEgr = round2(Number(r.totalEgresos));
    const diff =
      isClosed && r.diferenciaEfectivo !== null
        ? round2(Number(r.diferenciaEfectivo))
        : null;

    totalVentas = round2(totalVentas + tVentas);
    totalIngresos = round2(totalIngresos + tIng);
    totalEgresos = round2(totalEgresos + tEgr);

    if (diff !== null) {
      diferenciaAcumulada = round2(diferenciaAcumulada + diff);
      if (diff > 0.004) sobrantes = round2(sobrantes + diff);
      if (diff < -0.004) faltantes = round2(faltantes + Math.abs(diff));
    }

    return {
      id: r.id,
      usuarioNombre: r.usuarioNombre,
      estado: r.estado as 'abierta' | 'cerrada',
      aperturaEn: r.aperturaEn ? r.aperturaEn.toISOString() : null,
      cierreEn: r.cierreEn ? r.cierreEn.toISOString() : null,
      montoInicial: round2(Number(r.montoInicial)),
      totalVentas: tVentas,
      totalEfectivoVentas: round2(Number(r.totalEfectivoVentas)),
      totalOtrosVentas: round2(Number(r.totalOtrosVentas)),
      totalIngresos: tIng,
      totalEgresos: tEgr,
      montoEsperado:
        r.montoEsperado !== null ? round2(Number(r.montoEsperado)) : null,
      montoCierre: r.montoCierre !== null ? round2(Number(r.montoCierre)) : null,
      diferenciaEfectivo: diff,
      arqueoCiegoAplicado: r.arqueoCiegoAplicado,
    };
  });

  return c.json({
    ok: true,
    desde: range.desde,
    hasta: range.hasta,
    business,
    summary: {
      cantidadTurnos: shifts.length,
      abiertos,
      cerrados,
      totalVentas,
      totalIngresos,
      totalEgresos,
      diferenciaAcumulada,
      sobrantes,
      faltantes,
    },
    shifts,
  });
});

// --- 5. Bitácora de Auditoría ---
reportsRoutes.get('/audit', async (c) => {
  const range = resolveDateRange(c);
  if (!range.ok) {
    return c.json({ ok: false, error: range.error }, 400);
  }

  const accion = c.req.query('accion')?.trim() ?? '';
  const entidad = c.req.query('entidad')?.trim() ?? '';
  const q = c.req.query('q')?.trim() ?? '';
  const user = c.get('user');
  const db = createDb(c.env.TIDB_DATABASE_URL);

  const conditions: SQL[] = [
    eq(auditoria.sucursalId, user.sucursalId),
    sql`${auditoria.creadoEn} >= ${range.startUtc} AND ${auditoria.creadoEn} < ${range.endUtc}`,
  ];
  if (accion.length > 0) {
    conditions.push(eq(auditoria.accion, accion));
  }
  if (entidad.length > 0) {
    conditions.push(eq(auditoria.entidad, entidad));
  }
  if (q.length > 0) {
    const pattern = `%${escapeLike(q)}%`;
    conditions.push(
      sql`(
        LOWER(${auditoria.accion}) LIKE ${pattern} ESCAPE '!'
        OR LOWER(${auditoria.entidad}) LIKE ${pattern} ESCAPE '!'
        OR LOWER(COALESCE(${auditoria.entidadId}, '')) LIKE ${pattern} ESCAPE '!'
        OR LOWER(COALESCE(${usuarios.nombre}, '')) LIKE ${pattern} ESCAPE '!'
        OR LOWER(COALESCE(${auditoria.ip}, '')) LIKE ${pattern} ESCAPE '!'
      )`
    );
  }

  const [business, rawRows, actionRows, entityRows] = await Promise.all([
    getBusinessMeta(db),
    db
      .select({
        id: auditoria.id,
        creadoEn: auditoria.creadoEn,
        usuarioNombre: usuarios.nombre,
        usuarioLogin: usuarios.usuario,
        accion: auditoria.accion,
        entidad: auditoria.entidad,
        entidadId: auditoria.entidadId,
        detalle: auditoria.detalle,
        ip: auditoria.ip,
      })
      .from(auditoria)
      .leftJoin(usuarios, eq(auditoria.usuarioId, usuarios.id))
      .where(and(...conditions))
      .orderBy(desc(auditoria.id))
      .limit(250),
    db
      .selectDistinct({ accion: auditoria.accion })
      .from(auditoria)
      .where(eq(auditoria.sucursalId, user.sucursalId))
      .orderBy(auditoria.accion),
    db
      .selectDistinct({ entidad: auditoria.entidad })
      .from(auditoria)
      .where(eq(auditoria.sucursalId, user.sucursalId))
      .orderBy(auditoria.entidad),
  ]);

  const rows: AuditLogRow[] = rawRows.map((r) => ({
    id: r.id,
    creadoEn: r.creadoEn ? r.creadoEn.toISOString() : null,
    usuarioNombre: r.usuarioNombre ?? null,
    usuarioLogin: r.usuarioLogin ?? null,
    accion: r.accion,
    entidad: r.entidad,
    entidadId: r.entidadId ?? null,
    detalle: r.detalle ?? null,
    ip: r.ip ?? null,
  }));

  return c.json({
    ok: true,
    desde: range.desde,
    hasta: range.hasta,
    business,
    rows,
    acciones: actionRows.map((r) => r.accion),
    entidades: entityRows.map((r) => r.entidad),
  });
});