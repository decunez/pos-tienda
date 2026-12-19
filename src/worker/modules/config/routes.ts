import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { configUpdateSchema } from '../../../shared/admin';
import { createDb } from '../../db';
import { auditoria, configuracion } from '../../db/schema';
import { requireAuth, requireRole } from '../../middleware/auth';
import type { AppEnv } from '../../types';

export const configRoutes = new Hono<AppEnv>();

function emptyToNull(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function getClientIp(c: { req: { header: (name: string) => string | undefined } }): string | null {
  return (
    c.req.header('cf-connecting-ip') ??
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ??
    null
  );
}

function serializeConfig(row: typeof configuracion.$inferSelect) {
  return {
    id: row.id,
    sucursalId: row.sucursalId,
    nombreComercial: row.nombreComercial,
    razonSocial: row.razonSocial,
    ruc: row.ruc,
    direccion: row.direccion,
    telefono: row.telefono,
    correo: row.correo,
    moneda: row.moneda,
    simboloMoneda: row.simboloMoneda,
    impuestoNombre: row.impuestoNombre,
    impuestoPorcentaje: Number(row.impuestoPorcentaje),
    prefijoFactura: row.prefijoFactura,
    siguienteSecuencia: row.siguienteSecuencia,
    pieTicket: row.pieTicket,
    arqueoCiego: row.arqueoCiego,
    descuentoMaxCajero: Number(row.descuentoMaxCajero),
    actualizadoEn: row.actualizadoEn ? row.actualizadoEn.toISOString() : null,
  };
}

// Accesible para cualquier usuario autenticado (el POS también necesita IVA, moneda y ticket)
configRoutes.get('/', requireAuth, async (c) => {
  const db = createDb(c.env.TIDB_DATABASE_URL);
  const rows = await db
    .select()
    .from(configuracion)
    .where(eq(configuracion.id, 1))
    .limit(1);

  if (!rows[0]) {
    return c.json({ ok: false, error: 'No se encontró la configuración inicial' }, 404);
  }

  return c.json({ ok: true, config: serializeConfig(rows[0]) });
});

configRoutes.put('/', requireAuth, requireRole('admin'), async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = configUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const d = parsed.data;
  const db = createDb(c.env.TIDB_DATABASE_URL);
  const currentUser = c.get('user');

  const payload = {
    nombreComercial: d.nombreComercial,
    razonSocial: emptyToNull(d.razonSocial),
    ruc: emptyToNull(d.ruc),
    direccion: emptyToNull(d.direccion),
    telefono: emptyToNull(d.telefono),
    correo: emptyToNull(d.correo),
    moneda: d.moneda.toUpperCase(),
    simboloMoneda: d.simboloMoneda,
    impuestoNombre: d.impuestoNombre,
    impuestoPorcentaje: d.impuestoPorcentaje.toFixed(2),
    prefijoFactura: d.prefijoFactura,
    siguienteSecuencia: d.siguienteSecuencia,
    pieTicket: d.pieTicket,
    arqueoCiego: d.arqueoCiego,
    descuentoMaxCajero: d.descuentoMaxCajero.toFixed(2),
  };

  const existing = await db
    .select({ id: configuracion.id })
    .from(configuracion)
    .where(eq(configuracion.id, 1))
    .limit(1);

  if (existing[0]) {
    await db.update(configuracion).set(payload).where(eq(configuracion.id, 1));
  } else {
    await db.insert(configuracion).values({ id: 1, sucursalId: 1, ...payload });
  }

  await db.insert(auditoria).values({
    sucursalId: currentUser.sucursalId,
    usuarioId: currentUser.id,
    accion: 'CONFIG_ACTUALIZADA',
    entidad: 'configuracion',
    entidadId: '1',
    detalle: {
      nombreComercial: d.nombreComercial,
      impuestoPorcentaje: d.impuestoPorcentaje,
      arqueoCiego: d.arqueoCiego,
    },
    ip: getClientIp(c),
  });

  const [updated] = await db
    .select()
    .from(configuracion)
    .where(eq(configuracion.id, 1))
    .limit(1);

  return c.json({ ok: true, config: serializeConfig(updated) });
});