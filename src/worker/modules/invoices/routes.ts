import { and, asc, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  voidInvoiceSchema,
  type BusinessFiscalInfo,
  type InvoiceDetail,
  type InvoiceListItem,
  type InvoiceSummary,
} from '../../../shared/invoices';
import { round2, round3, round4, type PaymentMethod, type ReceiptType } from '../../../shared/pos';
import { createDb } from '../../db';
import {
  auditoria,
  cajaMovimientos,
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
import { requireAuth, requirePermission, requireRole } from '../../middleware/auth';
import type { AppEnv, AuthUser } from '../../types';

export const invoicesRoutes = new Hono<AppEnv>();

invoicesRoutes.use('*', requireAuth, requirePermission('pos.vender'));

function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function isAdminUser(user: AuthUser): boolean {
  return user.rolCodigo === 'admin' || user.permisos.includes('*');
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

function extractAffectedRows(result: unknown): number | null {
  const candidate = Array.isArray(result) ? result[0] : result;
  if (candidate && typeof candidate === 'object') {
    const obj = candidate as Record<string, unknown>;
    const raw = obj.rowsAffected ?? obj.affectedRows;
    if (typeof raw === 'number') return raw;
  }
  return null;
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

function mapBusinessInfo(row: typeof configuracion.$inferSelect | undefined): BusinessFiscalInfo {
  return {
    nombreComercial: row?.nombreComercial ?? 'Mi Negocio',
    razonSocial: row?.razonSocial ?? null,
    ruc: row?.ruc ?? null,
    direccion: row?.direccion ?? null,
    telefono: row?.telefono ?? null,
    correo: row?.correo ?? null,
    logoUrl: row?.logoUrl ?? null,
    moneda: row?.moneda ?? 'USD',
    simboloMoneda: row?.simboloMoneda ?? '$',
    pieTicket: row?.pieTicket ?? 'Gracias por su compra',
  };
}

async function getAdminOpenShiftId(
  db: ReturnType<typeof createDb>,
  user: AuthUser
): Promise<number | null> {
  if (!isAdminUser(user)) return null;
  const [shift] = await db
    .select({ id: cajasTurnos.id })
    .from(cajasTurnos)
    .where(
      and(
        eq(cajasTurnos.sucursalId, user.sucursalId),
        eq(cajasTurnos.usuarioId, user.id),
        eq(cajasTurnos.estado, 'abierta')
      )
    )
    .orderBy(desc(cajasTurnos.id))
    .limit(1);
  return shift?.id ?? null;
}

async function loadInvoiceDetail(
  db: ReturnType<typeof createDb>,
  ventaId: number,
  sucursalId: number
): Promise<InvoiceDetail | null> {
  const [header] = await db
    .select({
      id: ventas.id,
      numeroComprobante: ventas.numeroComprobante,
      tipoComprobante: ventas.tipoComprobante,
      estado: ventas.estado,
      cajaTurnoId: ventas.cajaTurnoId,
      usuarioId: ventas.usuarioId,
      usuarioNombre: usuarios.nombre,
      clienteId: ventas.clienteId,
      clienteIdentificacion: ventas.clienteIdentificacion,
      clienteNombre: ventas.clienteNombre,
      clienteCorreo: clientes.correo,
      clienteTelefono: clientes.telefono,
      clienteDireccion: clientes.direccion,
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
      anuladaEn: ventas.anuladaEn,
      anuladaPor: ventas.anuladaPor,
      motivoAnulacion: ventas.motivoAnulacion,
      creadoEn: ventas.creadoEn,
      turnoEstado: cajasTurnos.estado,
    })
    .from(ventas)
    .innerJoin(usuarios, eq(ventas.usuarioId, usuarios.id))
    .innerJoin(cajasTurnos, eq(ventas.cajaTurnoId, cajasTurnos.id))
    .leftJoin(clientes, eq(ventas.clienteId, clientes.id))
    .where(and(eq(ventas.id, ventaId), eq(ventas.sucursalId, sucursalId)))
    .limit(1);

  if (!header) return null;

  const [detailRows, paymentRows, voidUserRow] = await Promise.all([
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
    header.anuladaPor
      ? db
          .select({ nombre: usuarios.nombre })
          .from(usuarios)
          .where(eq(usuarios.id, header.anuladaPor))
          .limit(1)
      : Promise.resolve([]),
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
    clienteCorreo: header.clienteCorreo ?? null,
    clienteTelefono: header.clienteTelefono ?? null,
    clienteDireccion: header.clienteDireccion ?? null,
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
    anuladaEn: header.anuladaEn ? header.anuladaEn.toISOString() : null,
    anuladaPorNombre: voidUserRow[0]?.nombre ?? null,
    motivoAnulacion: header.motivoAnulacion,
    turnoEstado: header.turnoEstado as 'abierta' | 'cerrada',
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

// --- Listado de comprobantes con filtros y KPIs ---
invoicesRoutes.get('/', async (c) => {
  const user = c.get('user');
  const admin = isAdminUser(user);
  const q = c.req.query('q')?.trim() ?? '';
  const tipo = c.req.query('tipo')?.trim() ?? '';
  const estado = c.req.query('estado')?.trim() ?? '';
  const desde = c.req.query('desde')?.trim() ?? '';
  const hasta = c.req.query('hasta')?.trim() ?? '';
  const rawOffset = Number(c.req.query('tzOffset'));
  const offsetMin =
    Number.isFinite(rawOffset) && rawOffset >= -840 && rawOffset <= 840
      ? Math.trunc(rawOffset)
      : 0;

  const conditions: SQL[] = [eq(ventas.sucursalId, user.sucursalId)];
  if (!admin) {
    conditions.push(eq(ventas.usuarioId, user.id));
  }
  if (tipo === 'ticket' || tipo === 'factura') {
    conditions.push(eq(ventas.tipoComprobante, tipo));
  }
  if (estado === 'completada' || estado === 'anulada') {
    conditions.push(eq(ventas.estado, estado));
  }
  if (q.length > 0) {
    const pattern = `%${escapeLike(q)}%`;
    conditions.push(
      sql`(
        LOWER(${ventas.numeroComprobante}) LIKE ${pattern} ESCAPE '!'
        OR LOWER(${ventas.clienteNombre}) LIKE ${pattern} ESCAPE '!'
        OR LOWER(${ventas.clienteIdentificacion}) LIKE ${pattern} ESCAPE '!'
      )`
    );
  }
  if (desde.length > 0) {
    const startUtc = parseLocalDateStartUtc(desde, offsetMin);
    if (startUtc) {
      conditions.push(sql`${ventas.creadoEn} >= ${startUtc}`);
    }
  }
  if (hasta.length > 0) {
    const hastaStart = parseLocalDateStartUtc(hasta, offsetMin);
    if (hastaStart) {
      const endUtc = new Date(hastaStart.getTime() + 86_400_000);
      conditions.push(sql`${ventas.creadoEn} < ${endUtc}`);
    }
  }

  const db = createDb(c.env.TIDB_DATABASE_URL);
  const whereClause = and(...conditions);

  const [[cfgRow], [aggRow], rows, adminOpenShiftId] = await Promise.all([
    db.select().from(configuracion).where(eq(configuracion.id, 1)).limit(1),
    db
      .select({
        cantidadCompletadas: sql<number>`COALESCE(SUM(CASE WHEN ${ventas.estado} = 'completada' THEN 1 ELSE 0 END), 0)`,
        cantidadAnuladas: sql<number>`COALESCE(SUM(CASE WHEN ${ventas.estado} = 'anulada' THEN 1 ELSE 0 END), 0)`,
        totalCompletadas: sql<string>`COALESCE(SUM(CASE WHEN ${ventas.estado} = 'completada' THEN ${ventas.total} ELSE 0 END), 0)`,
        totalAnuladas: sql<string>`COALESCE(SUM(CASE WHEN ${ventas.estado} = 'anulada' THEN ${ventas.total} ELSE 0 END), 0)`,
        totalImpuestos: sql<string>`COALESCE(SUM(CASE WHEN ${ventas.estado} = 'completada' THEN ${ventas.impuestoMonto} ELSE 0 END), 0)`,
      })
      .from(ventas)
      .where(whereClause),
    db
      .select({
        id: ventas.id,
        numeroComprobante: ventas.numeroComprobante,
        tipoComprobante: ventas.tipoComprobante,
        estado: ventas.estado,
        cajaTurnoId: ventas.cajaTurnoId,
        usuarioId: ventas.usuarioId,
        usuarioNombre: usuarios.nombre,
        clienteId: ventas.clienteId,
        clienteIdentificacion: ventas.clienteIdentificacion,
        clienteNombre: ventas.clienteNombre,
        subtotal: ventas.subtotal,
        descuentoMonto: ventas.descuentoMonto,
        impuestoMonto: ventas.impuestoMonto,
        total: ventas.total,
        creadoEn: ventas.creadoEn,
        anuladaEn: ventas.anuladaEn,
        motivoAnulacion: ventas.motivoAnulacion,
      })
      .from(ventas)
      .innerJoin(usuarios, eq(ventas.usuarioId, usuarios.id))
      .where(whereClause)
      .orderBy(desc(ventas.id))
      .limit(100),
    getAdminOpenShiftId(db, user),
  ]);

  const saleIds = rows.map((r) => r.id);
  const itemCounts = new Map<number, number>();
  const methodsBySale = new Map<number, Set<PaymentMethod>>();

  if (saleIds.length > 0) {
    const [detailRows, paymentRows] = await Promise.all([
      db
        .select({ ventaId: ventaDetalles.ventaId })
        .from(ventaDetalles)
        .where(inArray(ventaDetalles.ventaId, saleIds)),
      db
        .select({ ventaId: ventaPagos.ventaId, metodo: ventaPagos.metodo })
        .from(ventaPagos)
        .where(inArray(ventaPagos.ventaId, saleIds)),
    ]);

    for (const d of detailRows) {
      itemCounts.set(d.ventaId, (itemCounts.get(d.ventaId) ?? 0) + 1);
    }
    for (const p of paymentRows) {
      let set = methodsBySale.get(p.ventaId);
      if (!set) {
        set = new Set<PaymentMethod>();
        methodsBySale.set(p.ventaId, set);
      }
      set.add(p.metodo as PaymentMethod);
    }
  }

  const invoices: InvoiceListItem[] = rows.map((r) => ({
    id: r.id,
    numeroComprobante: r.numeroComprobante,
    tipoComprobante: r.tipoComprobante as ReceiptType,
    estado: r.estado as 'completada' | 'anulada',
    cajaTurnoId: r.cajaTurnoId,
    usuarioId: r.usuarioId,
    usuarioNombre: r.usuarioNombre,
    clienteId: r.clienteId,
    clienteIdentificacion: r.clienteIdentificacion,
    clienteNombre: r.clienteNombre,
    subtotal: round2(Number(r.subtotal)),
    descuentoMonto: round2(Number(r.descuentoMonto)),
    impuestoMonto: round2(Number(r.impuestoMonto)),
    total: round2(Number(r.total)),
    itemsCount: itemCounts.get(r.id) ?? 0,
    metodosPago: Array.from(methodsBySale.get(r.id) ?? []),
    creadoEn: r.creadoEn ? r.creadoEn.toISOString() : null,
    anuladaEn: r.anuladaEn ? r.anuladaEn.toISOString() : null,
    motivoAnulacion: r.motivoAnulacion,
  }));

  const summary: InvoiceSummary = {
    cantidadCompletadas: Number(aggRow?.cantidadCompletadas ?? 0),
    cantidadAnuladas: Number(aggRow?.cantidadAnuladas ?? 0),
    totalCompletadas: round2(Number(aggRow?.totalCompletadas ?? 0)),
    totalAnuladas: round2(Number(aggRow?.totalAnuladas ?? 0)),
    totalImpuestos: round2(Number(aggRow?.totalImpuestos ?? 0)),
  };

  return c.json({
    ok: true,
    invoices,
    summary,
    business: mapBusinessInfo(cfgRow),
    isAdmin: admin,
    adminOpenShiftId,
  });
});

// --- Detalle completo de un comprobante ---
invoicesRoutes.get('/:id', async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) {
    return c.json({ ok: false, error: 'ID de comprobante inválido' }, 400);
  }

  const user = c.get('user');
  const admin = isAdminUser(user);
  const db = createDb(c.env.TIDB_DATABASE_URL);

  const [[ownerRow], [cfgRow], adminOpenShiftId] = await Promise.all([
    db
      .select({ usuarioId: ventas.usuarioId })
      .from(ventas)
      .where(and(eq(ventas.id, id), eq(ventas.sucursalId, user.sucursalId)))
      .limit(1),
    db.select().from(configuracion).where(eq(configuracion.id, 1)).limit(1),
    getAdminOpenShiftId(db, user),
  ]);

  if (!ownerRow) {
    return c.json({ ok: false, error: 'Comprobante no encontrado' }, 404);
  }
  if (!admin && ownerRow.usuarioId !== user.id) {
    return c.json({ ok: false, error: 'No tienes permisos para ver este comprobante' }, 403);
  }

  const invoice = await loadInvoiceDetail(db, id, user.sucursalId);
  if (!invoice) {
    return c.json({ ok: false, error: 'Comprobante no encontrado' }, 404);
  }

  return c.json({
    ok: true,
    invoice,
    business: mapBusinessInfo(cfgRow),
    adminOpenShiftId,
  });
});

// --- Anular comprobante (exclusivo Administrador) ---
invoicesRoutes.post('/:id/void', requireRole('admin'), async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) {
    return c.json({ ok: false, error: 'ID de comprobante inválido' }, 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = voidInvoiceSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const user = c.get('user');
  const { motivo, registrarEgresoEnCajaActual } = parsed.data;
  const db = createDb(c.env.TIDB_DATABASE_URL);

  const [sale] = await db
    .select({
      id: ventas.id,
      numeroComprobante: ventas.numeroComprobante,
      cajaTurnoId: ventas.cajaTurnoId,
      estado: ventas.estado,
      total: ventas.total,
    })
    .from(ventas)
    .where(and(eq(ventas.id, id), eq(ventas.sucursalId, user.sucursalId)))
    .limit(1);

  if (!sale) {
    return c.json({ ok: false, error: 'Comprobante no encontrado' }, 404);
  }
  if (sale.estado === 'anulada') {
    return c.json({ ok: false, error: 'Este comprobante ya fue anulado' }, 409);
  }

  const [[shift], paymentRows, detailRows] = await Promise.all([
    db
      .select({ id: cajasTurnos.id, estado: cajasTurnos.estado })
      .from(cajasTurnos)
      .where(and(eq(cajasTurnos.id, sale.cajaTurnoId), eq(cajasTurnos.sucursalId, user.sucursalId)))
      .limit(1),
    db.select().from(ventaPagos).where(eq(ventaPagos.ventaId, id)),
    db.select().from(ventaDetalles).where(eq(ventaDetalles.ventaId, id)),
  ]);

  if (!shift) {
    return c.json({ ok: false, error: 'Turno de caja asociado no encontrado' }, 404);
  }

  const totalNum = round2(Number(sale.total));
  const cashNet = round2(
    paymentRows
      .filter((p) => p.metodo === 'efectivo')
      .reduce((acc, p) => acc + Number(p.monto), 0)
  );
  const otherNet = round2(Math.max(0, totalNum - cashNet));
  const shiftWasClosed = shift.estado === 'cerrada';

  let egresoShiftId: number | null = null;
  if (registrarEgresoEnCajaActual && shiftWasClosed && cashNet > 0) {
    egresoShiftId = await getAdminOpenShiftId(db, user);
    if (!egresoShiftId) {
      return c.json(
        {
          ok: false,
          error:
            'No tienes un turno de caja abierto para registrar el egreso de devolución en efectivo',
        },
        409
      );
    }
  }

  // 1. Marcar venta como anulada de forma atómica
  const updSaleRes = await db
    .update(ventas)
    .set({
      estado: 'anulada',
      anuladaEn: new Date(),
      anuladaPor: user.id,
      motivoAnulacion: motivo,
    })
    .where(
      and(
        eq(ventas.id, id),
        eq(ventas.sucursalId, user.sucursalId),
        eq(ventas.estado, 'completada')
      )
    );

  const affected = extractAffectedRows(updSaleRes);
  if (typeof affected === 'number' && affected === 0) {
    return c.json({ ok: false, error: 'Este comprobante ya fue anulado previamente' }, 409);
  }

  // 2. Reversar stock y registrar en Kardex
  const kardexRows: Array<{
    sucursalId: number;
    productoId: number;
    usuarioId: number;
    tipo: string;
    cantidad: string;
    stockAnterior: string;
    stockNuevo: string;
    costoUnitario: string;
    referenciaTipo: string;
    referenciaId: string;
    nota: string;
  }> = [];

  for (const line of detailRows) {
    if (line.unidadMedida === 'servicio') continue;
    const qty = round3(Number(line.cantidad));
    if (qty <= 0) continue;
    const qtyStr = qty.toFixed(3);

    await db
      .update(productos)
      .set({
        stockActual: sql`${productos.stockActual} + CAST(${qtyStr} AS DECIMAL(12,3))`,
      })
      .where(and(eq(productos.id, line.productoId), eq(productos.sucursalId, user.sucursalId)));

    const [fresh] = await db
      .select({ stockActual: productos.stockActual })
      .from(productos)
      .where(eq(productos.id, line.productoId))
      .limit(1);

    const stockNuevo = round3(Number(fresh?.stockActual ?? 0));
    const stockAnterior = round3(stockNuevo - qty);

    kardexRows.push({
      sucursalId: user.sucursalId,
      productoId: line.productoId,
      usuarioId: user.id,
      tipo: 'anulacion_venta',
      cantidad: qtyStr,
      stockAnterior: stockAnterior.toFixed(3),
      stockNuevo: stockNuevo.toFixed(3),
      costoUnitario: round4(Number(line.costoUnitario)).toFixed(4),
      referenciaTipo: 'venta',
      referenciaId: String(id),
      nota: `Anulación ${sale.numeroComprobante} · ${motivo}`.slice(0, 255),
    });
  }

  if (kardexRows.length > 0) {
    await db.insert(movimientosInventario).values(kardexRows);
  }

  // 3. Ajustar caja según el estado del turno original
  if (!shiftWasClosed) {
    await db
      .update(cajasTurnos)
      .set({
        totalVentas: sql`GREATEST(0, ${cajasTurnos.totalVentas} - CAST(${totalNum.toFixed(2)} AS DECIMAL(12,2)))`,
        totalEfectivoVentas: sql`GREATEST(0, ${cajasTurnos.totalEfectivoVentas} - CAST(${cashNet.toFixed(2)} AS DECIMAL(12,2)))`,
        totalOtrosVentas: sql`GREATEST(0, ${cajasTurnos.totalOtrosVentas} - CAST(${otherNet.toFixed(2)} AS DECIMAL(12,2)))`,
      })
      .where(eq(cajasTurnos.id, sale.cajaTurnoId));
  } else if (egresoShiftId && cashNet > 0) {
    const cashStr = cashNet.toFixed(2);
    await db.insert(cajaMovimientos).values({
      sucursalId: user.sucursalId,
      cajaTurnoId: egresoShiftId,
      usuarioId: user.id,
      tipo: 'egreso',
      monto: cashStr,
      concepto: `Devolución anulación ${sale.numeroComprobante}`.slice(0, 180),
    });
    await db
      .update(cajasTurnos)
      .set({
        totalEgresos: sql`${cajasTurnos.totalEgresos} + CAST(${cashStr} AS DECIMAL(12,2))`,
      })
      .where(eq(cajasTurnos.id, egresoShiftId));
  }

  // 4. Auditoría
  await db.insert(auditoria).values({
    sucursalId: user.sucursalId,
    usuarioId: user.id,
    accion: 'VENTA_ANULADA',
    entidad: 'ventas',
    entidadId: String(id),
    detalle: {
      numeroComprobante: sale.numeroComprobante,
      total: totalNum,
      cashNet,
      otherNet,
      motivo,
      turnoOriginalId: sale.cajaTurnoId,
      turnoEstabaCerrado: shiftWasClosed,
      egresoRegistradoEnTurnoId: egresoShiftId,
      itemsRestaurados: kardexRows.length,
    },
    ip: getClientIp(c),
  });

  const [updatedInvoice, [cfgRow]] = await Promise.all([
    loadInvoiceDetail(db, id, user.sucursalId),
    db.select().from(configuracion).where(eq(configuracion.id, 1)).limit(1),
  ]);

  return c.json({
    ok: true,
    invoice: updatedInvoice,
    business: mapBusinessInfo(cfgRow),
    turnoEstabaCerrado: shiftWasClosed,
    egresoRegistradoEnTurnoId: egresoShiftId,
  });
});