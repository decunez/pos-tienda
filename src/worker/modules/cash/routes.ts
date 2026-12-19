import { and, desc, eq, sql, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  cashMovementSchema,
  closeShiftSchema,
  openShiftSchema,
  type CashMovementRow,
  type CashShiftDetail,
  type CashShiftRow,
} from '../../../shared/cash';
import { createDb } from '../../db';
import {
  auditoria,
  cajaMovimientos,
  cajasTurnos,
  configuracion,
  usuarios,
  ventaPagos,
  ventas,
} from '../../db/schema';
import { requireAuth, requirePermission } from '../../middleware/auth';
import type { AppEnv, AuthUser } from '../../types';

export const cashRoutes = new Hono<AppEnv>();

cashRoutes.use('*', requireAuth, requirePermission('caja.propia'));

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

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

const shiftSelect = {
  id: cajasTurnos.id,
  sucursalId: cajasTurnos.sucursalId,
  usuarioId: cajasTurnos.usuarioId,
  usuarioNombre: usuarios.nombre,
  usuarioLogin: usuarios.usuario,
  estado: cajasTurnos.estado,
  montoInicial: cajasTurnos.montoInicial,
  montoEsperado: cajasTurnos.montoEsperado,
  montoCierre: cajasTurnos.montoCierre,
  diferenciaEfectivo: cajasTurnos.diferenciaEfectivo,
  totalVentas: cajasTurnos.totalVentas,
  totalEfectivoVentas: cajasTurnos.totalEfectivoVentas,
  totalOtrosVentas: cajasTurnos.totalOtrosVentas,
  totalIngresos: cajasTurnos.totalIngresos,
  totalEgresos: cajasTurnos.totalEgresos,
  arqueoCiegoAplicado: cajasTurnos.arqueoCiegoAplicado,
  notaApertura: cajasTurnos.notaApertura,
  notaCierre: cajasTurnos.notaCierre,
  aperturaEn: cajasTurnos.aperturaEn,
  cierreEn: cajasTurnos.cierreEn,
};

type ShiftDbRow = {
  id: number;
  sucursalId: number;
  usuarioId: number;
  usuarioNombre: string;
  usuarioLogin: string;
  estado: string;
  montoInicial: string;
  montoEsperado: string | null;
  montoCierre: string | null;
  diferenciaEfectivo: string | null;
  totalVentas: string;
  totalEfectivoVentas: string;
  totalOtrosVentas: string;
  totalIngresos: string;
  totalEgresos: string;
  arqueoCiegoAplicado: boolean;
  notaApertura: string | null;
  notaCierre: string | null;
  aperturaEn: Date;
  cierreEn: Date | null;
};

type LiveTotals = {
  cantidadVentas: number;
  totalVentas: number;
  totalEfectivoVentas: number;
  totalOtrosVentas: number;
  totalIngresos: number;
  totalEgresos: number;
  montoEsperado: number;
};

async function getConfigMeta(db: ReturnType<typeof createDb>) {
  const [cfg] = await db
    .select({
      arqueoCiego: configuracion.arqueoCiego,
      moneda: configuracion.moneda,
      simboloMoneda: configuracion.simboloMoneda,
    })
    .from(configuracion)
    .where(eq(configuracion.id, 1))
    .limit(1);

  return {
    arqueoCiego: cfg?.arqueoCiego ?? false,
    moneda: cfg?.moneda ?? 'USD',
    simboloMoneda: cfg?.simboloMoneda ?? '$',
  };
}

async function computeShiftTotals(
  db: ReturnType<typeof createDb>,
  shiftId: number,
  montoInicialRaw: string
): Promise<LiveTotals> {
  const [salesAgg] = await db
    .select({
      cantidadVentas: sql<number>`COUNT(DISTINCT ${ventas.id})`,
      totalEfectivoVentas: sql<string>`COALESCE(SUM(CASE WHEN ${ventaPagos.metodo} = 'efectivo' THEN ${ventaPagos.monto} ELSE 0 END), 0)`,
      totalOtrosVentas: sql<string>`COALESCE(SUM(CASE WHEN ${ventaPagos.metodo} <> 'efectivo' THEN ${ventaPagos.monto} ELSE 0 END), 0)`,
    })
    .from(ventaPagos)
    .innerJoin(ventas, eq(ventaPagos.ventaId, ventas.id))
    .where(and(eq(ventas.cajaTurnoId, shiftId), eq(ventas.estado, 'completada')));

  const [movAgg] = await db
    .select({
      totalIngresos: sql<string>`COALESCE(SUM(CASE WHEN ${cajaMovimientos.tipo} = 'ingreso' THEN ${cajaMovimientos.monto} ELSE 0 END), 0)`,
      totalEgresos: sql<string>`COALESCE(SUM(CASE WHEN ${cajaMovimientos.tipo} = 'egreso' THEN ${cajaMovimientos.monto} ELSE 0 END), 0)`,
    })
    .from(cajaMovimientos)
    .where(eq(cajaMovimientos.cajaTurnoId, shiftId));

  const montoInicial = round2(Number(montoInicialRaw));
  const totalEfectivoVentas = round2(Number(salesAgg?.totalEfectivoVentas ?? 0));
  const totalOtrosVentas = round2(Number(salesAgg?.totalOtrosVentas ?? 0));
  const totalVentas = round2(totalEfectivoVentas + totalOtrosVentas);
  const totalIngresos = round2(Number(movAgg?.totalIngresos ?? 0));
  const totalEgresos = round2(Number(movAgg?.totalEgresos ?? 0));
  const montoEsperado = round2(
    montoInicial + totalEfectivoVentas + totalIngresos - totalEgresos
  );

  return {
    cantidadVentas: Number(salesAgg?.cantidadVentas ?? 0),
    totalVentas,
    totalEfectivoVentas,
    totalOtrosVentas,
    totalIngresos,
    totalEgresos,
    montoEsperado,
  };
}

async function fetchMovements(
  db: ReturnType<typeof createDb>,
  shiftId: number
): Promise<CashMovementRow[]> {
  const rows = await db
    .select({
      id: cajaMovimientos.id,
      cajaTurnoId: cajaMovimientos.cajaTurnoId,
      usuarioNombre: usuarios.nombre,
      tipo: cajaMovimientos.tipo,
      monto: cajaMovimientos.monto,
      concepto: cajaMovimientos.concepto,
      creadoEn: cajaMovimientos.creadoEn,
    })
    .from(cajaMovimientos)
    .innerJoin(usuarios, eq(cajaMovimientos.usuarioId, usuarios.id))
    .where(eq(cajaMovimientos.cajaTurnoId, shiftId))
    .orderBy(desc(cajaMovimientos.id))
    .limit(100);

  return rows.map((r) => ({
    id: r.id,
    cajaTurnoId: r.cajaTurnoId,
    usuarioNombre: r.usuarioNombre,
    tipo: r.tipo as 'ingreso' | 'egreso',
    monto: round2(Number(r.monto)),
    concepto: r.concepto,
    creadoEn: r.creadoEn ? r.creadoEn.toISOString() : null,
  }));
}

function serializeShift(
  row: ShiftDbRow,
  options: {
    admin: boolean;
    configBlind: boolean;
    liveTotals?: LiveTotals;
    cantidadVentas?: number | null;
  }
): CashShiftRow {
  const isOpen = row.estado === 'abierta';
  const blindActive = isOpen
    ? !options.admin && (options.configBlind || row.arqueoCiegoAplicado)
    : !options.admin && row.arqueoCiegoAplicado;

  const totalVentas = options.liveTotals
    ? options.liveTotals.totalVentas
    : round2(Number(row.totalVentas));
  const totalEfectivoVentas = options.liveTotals
    ? options.liveTotals.totalEfectivoVentas
    : round2(Number(row.totalEfectivoVentas));
  const totalOtrosVentas = options.liveTotals
    ? options.liveTotals.totalOtrosVentas
    : round2(Number(row.totalOtrosVentas));
  const totalIngresos = options.liveTotals
    ? options.liveTotals.totalIngresos
    : round2(Number(row.totalIngresos));
  const totalEgresos = options.liveTotals
    ? options.liveTotals.totalEgresos
    : round2(Number(row.totalEgresos));
  const montoEsperado = options.liveTotals
    ? options.liveTotals.montoEsperado
    : row.montoEsperado !== null
      ? round2(Number(row.montoEsperado))
      : null;

  return {
    id: row.id,
    sucursalId: row.sucursalId,
    usuarioId: row.usuarioId,
    usuarioNombre: row.usuarioNombre,
    usuarioLogin: row.usuarioLogin,
    estado: row.estado as 'abierta' | 'cerrada',
    montoInicial: round2(Number(row.montoInicial)),
    montoEsperado: blindActive ? null : montoEsperado,
    montoCierre: row.montoCierre !== null ? round2(Number(row.montoCierre)) : null,
    diferenciaEfectivo:
      blindActive || row.diferenciaEfectivo === null
        ? null
        : round2(Number(row.diferenciaEfectivo)),
    totalVentas: blindActive ? null : totalVentas,
    totalEfectivoVentas: blindActive ? null : totalEfectivoVentas,
    totalOtrosVentas: blindActive ? null : totalOtrosVentas,
    totalIngresos: blindActive ? null : totalIngresos,
    totalEgresos: blindActive ? null : totalEgresos,
    cantidadVentas: blindActive
      ? null
      : (options.liveTotals?.cantidadVentas ?? options.cantidadVentas ?? null),
    arqueoCiegoAplicado: row.arqueoCiegoAplicado,
    resumenOculto: blindActive,
    notaApertura: row.notaApertura,
    notaCierre: row.notaCierre,
    aperturaEn: row.aperturaEn ? row.aperturaEn.toISOString() : null,
    cierreEn: row.cierreEn ? row.cierreEn.toISOString() : null,
  };
}

async function buildShiftDetail(
  db: ReturnType<typeof createDb>,
  row: ShiftDbRow,
  admin: boolean,
  configBlind: boolean
): Promise<CashShiftDetail> {
  const movements = await fetchMovements(db, row.id);
  if (row.estado === 'abierta') {
    const liveTotals = await computeShiftTotals(db, row.id, row.montoInicial);
    return {
      ...serializeShift(row, { admin, configBlind, liveTotals }),
      movements,
    };
  }

  const [cntRow] = await db
    .select({ count: sql<number>`COUNT(*)` })
    .from(ventas)
    .where(and(eq(ventas.cajaTurnoId, row.id), eq(ventas.estado, 'completada')));

  return {
    ...serializeShift(row, {
      admin,
      configBlind,
      cantidadVentas: Number(cntRow?.count ?? 0),
    }),
    movements,
  };
}

// --- Turno abierto del usuario actual ---
cashRoutes.get('/current', async (c) => {
  const user = c.get('user');
  const admin = isAdminUser(user);
  const db = createDb(c.env.TIDB_DATABASE_URL);
  const cfg = await getConfigMeta(db);

  const [row] = await db
    .select(shiftSelect)
    .from(cajasTurnos)
    .innerJoin(usuarios, eq(cajasTurnos.usuarioId, usuarios.id))
    .where(
      and(
        eq(cajasTurnos.sucursalId, user.sucursalId),
        eq(cajasTurnos.usuarioId, user.id),
        eq(cajasTurnos.estado, 'abierta')
      )
    )
    .orderBy(desc(cajasTurnos.id))
    .limit(1);

  if (!row) {
    return c.json({
      ok: true,
      shift: null,
      arqueoCiego: cfg.arqueoCiego,
      moneda: cfg.moneda,
      simboloMoneda: cfg.simboloMoneda,
    });
  }

  const detail = await buildShiftDetail(db, row, admin, cfg.arqueoCiego);
  return c.json({
    ok: true,
    shift: detail,
    arqueoCiego: cfg.arqueoCiego,
    moneda: cfg.moneda,
    simboloMoneda: cfg.simboloMoneda,
  });
});

// --- Abrir turno ---
cashRoutes.post('/open', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = openShiftSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const user = c.get('user');
  const admin = isAdminUser(user);
  const db = createDb(c.env.TIDB_DATABASE_URL);

  const [existingOpen] = await db
    .select({ id: cajasTurnos.id })
    .from(cajasTurnos)
    .where(
      and(
        eq(cajasTurnos.sucursalId, user.sucursalId),
        eq(cajasTurnos.usuarioId, user.id),
        eq(cajasTurnos.estado, 'abierta')
      )
    )
    .limit(1);

  if (existingOpen) {
    return c.json({ ok: false, error: 'Ya tienes un turno de caja abierto' }, 409);
  }

  const cfg = await getConfigMeta(db);
  const montoInicial = round2(parsed.data.montoInicial);
  const notaApertura = emptyToNull(parsed.data.notaApertura);

  const insertRes = await db.insert(cajasTurnos).values({
    sucursalId: user.sucursalId,
    usuarioId: user.id,
    estado: 'abierta',
    montoInicial: montoInicial.toFixed(2),
    arqueoCiegoAplicado: cfg.arqueoCiego,
    notaApertura,
  });

  let createdId = extractInsertId(insertRes);
  if (!createdId) {
    const [latest] = await db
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
    createdId = latest?.id ?? null;
  }

  if (!createdId) {
    return c.json({ ok: false, error: 'No se pudo recuperar el turno creado' }, 500);
  }

  await db.insert(auditoria).values({
    sucursalId: user.sucursalId,
    usuarioId: user.id,
    accion: 'CAJA_ABIERTA',
    entidad: 'cajas_turnos',
    entidadId: String(createdId),
    detalle: { montoInicial, arqueoCiego: cfg.arqueoCiego },
    ip: getClientIp(c),
  });

  const [created] = await db
    .select(shiftSelect)
    .from(cajasTurnos)
    .innerJoin(usuarios, eq(cajasTurnos.usuarioId, usuarios.id))
    .where(eq(cajasTurnos.id, createdId))
    .limit(1);

  const detail = await buildShiftDetail(db, created, admin, cfg.arqueoCiego);
  return c.json({ ok: true, shift: detail }, 201);
});

// --- Registrar ingreso / egreso manual ---
cashRoutes.post('/:id/movements', async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) {
    return c.json({ ok: false, error: 'ID de turno inválido' }, 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = cashMovementSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const user = c.get('user');
  const admin = isAdminUser(user);
  const db = createDb(c.env.TIDB_DATABASE_URL);

  const [shift] = await db
    .select(shiftSelect)
    .from(cajasTurnos)
    .innerJoin(usuarios, eq(cajasTurnos.usuarioId, usuarios.id))
    .where(and(eq(cajasTurnos.id, id), eq(cajasTurnos.sucursalId, user.sucursalId)))
    .limit(1);

  if (!shift) {
    return c.json({ ok: false, error: 'Turno de caja no encontrado' }, 404);
  }

  if (shift.usuarioId !== user.id && !admin) {
    return c.json({ ok: false, error: 'No tienes permisos sobre este turno de caja' }, 403);
  }

  if (shift.estado !== 'abierta') {
    return c.json({ ok: false, error: 'No se pueden registrar movimientos en un turno cerrado' }, 409);
  }

  const monto = round2(parsed.data.monto);
  const montoStr = monto.toFixed(2);

  await db.insert(cajaMovimientos).values({
    sucursalId: user.sucursalId,
    cajaTurnoId: id,
    usuarioId: user.id,
    tipo: parsed.data.tipo,
    monto: montoStr,
    concepto: parsed.data.concepto,
  });

  await db
    .update(cajasTurnos)
    .set(
      parsed.data.tipo === 'ingreso'
        ? { totalIngresos: sql`${cajasTurnos.totalIngresos} + ${montoStr}` }
        : { totalEgresos: sql`${cajasTurnos.totalEgresos} + ${montoStr}` }
    )
    .where(eq(cajasTurnos.id, id));

  await db.insert(auditoria).values({
    sucursalId: user.sucursalId,
    usuarioId: user.id,
    accion: 'CAJA_MOVIMIENTO',
    entidad: 'cajas_turnos',
    entidadId: String(id),
    detalle: { tipo: parsed.data.tipo, monto, concepto: parsed.data.concepto },
    ip: getClientIp(c),
  });

  const cfg = await getConfigMeta(db);
  const [updatedRow] = await db
    .select(shiftSelect)
    .from(cajasTurnos)
    .innerJoin(usuarios, eq(cajasTurnos.usuarioId, usuarios.id))
    .where(eq(cajasTurnos.id, id))
    .limit(1);

  const detail = await buildShiftDetail(db, updatedRow, admin, cfg.arqueoCiego);
  return c.json({ ok: true, shift: detail }, 201);
});

// --- Cerrar turno y guardar arqueo ---
cashRoutes.post('/:id/close', async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) {
    return c.json({ ok: false, error: 'ID de turno inválido' }, 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = closeShiftSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const user = c.get('user');
  const admin = isAdminUser(user);
  const db = createDb(c.env.TIDB_DATABASE_URL);

  const [shift] = await db
    .select(shiftSelect)
    .from(cajasTurnos)
    .innerJoin(usuarios, eq(cajasTurnos.usuarioId, usuarios.id))
    .where(and(eq(cajasTurnos.id, id), eq(cajasTurnos.sucursalId, user.sucursalId)))
    .limit(1);

  if (!shift) {
    return c.json({ ok: false, error: 'Turno de caja no encontrado' }, 404);
  }

  if (shift.usuarioId !== user.id && !admin) {
    return c.json({ ok: false, error: 'No tienes permisos sobre este turno de caja' }, 403);
  }

  if (shift.estado !== 'abierta') {
    return c.json({ ok: false, error: 'Este turno ya fue cerrado' }, 409);
  }

  const cfg = await getConfigMeta(db);
  const blindApplied = shift.arqueoCiegoAplicado || cfg.arqueoCiego;
  const totals = await computeShiftTotals(db, id, shift.montoInicial);
  const montoCierre = round2(parsed.data.montoCierre);
  const diferenciaEfectivo = round2(montoCierre - totals.montoEsperado);
  const notaCierre = emptyToNull(parsed.data.notaCierre);
  const now = new Date();

  const updateRes = await db
    .update(cajasTurnos)
    .set({
      estado: 'cerrada',
      montoEsperado: totals.montoEsperado.toFixed(2),
      montoCierre: montoCierre.toFixed(2),
      diferenciaEfectivo: diferenciaEfectivo.toFixed(2),
      totalVentas: totals.totalVentas.toFixed(2),
      totalEfectivoVentas: totals.totalEfectivoVentas.toFixed(2),
      totalOtrosVentas: totals.totalOtrosVentas.toFixed(2),
      totalIngresos: totals.totalIngresos.toFixed(2),
      totalEgresos: totals.totalEgresos.toFixed(2),
      arqueoCiegoAplicado: blindApplied,
      notaCierre,
      cierreEn: now,
    })
    .where(and(eq(cajasTurnos.id, id), eq(cajasTurnos.estado, 'abierta')));

  const affected = extractAffectedRows(updateRes);
  if (typeof affected === 'number' && affected === 0) {
    return c.json({ ok: false, error: 'Este turno ya fue cerrado previamente' }, 409);
  }

  await db.insert(auditoria).values({
    sucursalId: user.sucursalId,
    usuarioId: user.id,
    accion: 'CAJA_CERRADA',
    entidad: 'cajas_turnos',
    entidadId: String(id),
    detalle: {
      montoInicial: Number(shift.montoInicial),
      montoEsperado: totals.montoEsperado,
      montoCierre,
      diferenciaEfectivo,
      totalVentas: totals.totalVentas,
      arqueoCiegoAplicado: blindApplied,
    },
    ip: getClientIp(c),
  });

  const [closedRow] = await db
    .select(shiftSelect)
    .from(cajasTurnos)
    .innerJoin(usuarios, eq(cajasTurnos.usuarioId, usuarios.id))
    .where(eq(cajasTurnos.id, id))
    .limit(1);

  const detail = await buildShiftDetail(db, closedRow, admin, cfg.arqueoCiego);
  return c.json({ ok: true, shift: detail });
});

// --- Historial de turnos ---
cashRoutes.get('/shifts', async (c) => {
  const user = c.get('user');
  const admin = isAdminUser(user);
  const estado = c.req.query('estado')?.trim() ?? '';
  const db = createDb(c.env.TIDB_DATABASE_URL);
  const cfg = await getConfigMeta(db);

  const conditions: SQL[] = [eq(cajasTurnos.sucursalId, user.sucursalId)];
  if (!admin) {
    conditions.push(eq(cajasTurnos.usuarioId, user.id));
  }
  if (estado === 'abierta' || estado === 'cerrada') {
    conditions.push(eq(cajasTurnos.estado, estado));
  }

  const rows = await db
    .select(shiftSelect)
    .from(cajasTurnos)
    .innerJoin(usuarios, eq(cajasTurnos.usuarioId, usuarios.id))
    .where(and(...conditions))
    .orderBy(desc(cajasTurnos.id))
    .limit(50);

  const serialized = await Promise.all(
    rows.map(async (row) => {
      if (row.estado === 'abierta') {
        const liveTotals = await computeShiftTotals(db, row.id, row.montoInicial);
        return serializeShift(row, { admin, configBlind: cfg.arqueoCiego, liveTotals });
      }
      return serializeShift(row, { admin, configBlind: cfg.arqueoCiego });
    })
  );

  return c.json({
    ok: true,
    shifts: serialized,
    arqueoCiego: cfg.arqueoCiego,
    simboloMoneda: cfg.simboloMoneda,
  });
});

// --- Detalle de un turno ---
cashRoutes.get('/shifts/:id', async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) {
    return c.json({ ok: false, error: 'ID de turno inválido' }, 400);
  }

  const user = c.get('user');
  const admin = isAdminUser(user);
  const db = createDb(c.env.TIDB_DATABASE_URL);
  const cfg = await getConfigMeta(db);

  const [row] = await db
    .select(shiftSelect)
    .from(cajasTurnos)
    .innerJoin(usuarios, eq(cajasTurnos.usuarioId, usuarios.id))
    .where(and(eq(cajasTurnos.id, id), eq(cajasTurnos.sucursalId, user.sucursalId)))
    .limit(1);

  if (!row) {
    return c.json({ ok: false, error: 'Turno de caja no encontrado' }, 404);
  }

  if (row.usuarioId !== user.id && !admin) {
    return c.json({ ok: false, error: 'No tienes permisos para ver este turno' }, 403);
  }

  const detail = await buildShiftDetail(db, row, admin, cfg.arqueoCiego);
  return c.json({ ok: true, shift: detail, simboloMoneda: cfg.simboloMoneda });
});