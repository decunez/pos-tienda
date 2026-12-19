import { and, asc, desc, eq, ne, sql, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import { supplierCreateSchema, supplierUpdateSchema } from '../../../shared/directory';
import { createDb } from '../../db';
import { auditoria, proveedores } from '../../db/schema';
import { requireAuth, requireRole } from '../../middleware/auth';
import type { AppEnv } from '../../types';

export const suppliersRoutes = new Hono<AppEnv>();

suppliersRoutes.use('*', requireAuth, requireRole('admin'));

function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function emptyToNull(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function escapeLike(value: string): string {
  return value.toLowerCase().replace(/[!%_]/g, '!$&');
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

function getClientIp(c: { req: { header: (name: string) => string | undefined } }): string | null {
  return (
    c.req.header('cf-connecting-ip') ??
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ??
    null
  );
}

function serializeSupplier(row: typeof proveedores.$inferSelect) {
  return {
    id: row.id,
    sucursalId: row.sucursalId,
    ruc: row.ruc,
    nombreComercial: row.nombreComercial,
    contacto: row.contacto,
    telefono: row.telefono,
    correo: row.correo,
    direccion: row.direccion,
    activo: row.activo,
    actualizadoEn: row.actualizadoEn ? row.actualizadoEn.toISOString() : null,
  };
}

suppliersRoutes.get('/', async (c) => {
  const user = c.get('user');
  const q = c.req.query('q')?.trim() ?? '';
  const includeInactive = c.req.query('incluirInactivos') === '1';

  const conditions: SQL[] = [eq(proveedores.sucursalId, user.sucursalId)];
  if (!includeInactive) {
    conditions.push(eq(proveedores.activo, true));
  }
  if (q.length > 0) {
    const pattern = `%${escapeLike(q)}%`;
    conditions.push(
      sql`(
        LOWER(${proveedores.nombreComercial}) LIKE ${pattern} ESCAPE '!'
        OR LOWER(COALESCE(${proveedores.ruc}, '')) LIKE ${pattern} ESCAPE '!'
        OR LOWER(COALESCE(${proveedores.contacto}, '')) LIKE ${pattern} ESCAPE '!'
        OR LOWER(COALESCE(${proveedores.correo}, '')) LIKE ${pattern} ESCAPE '!'
        OR LOWER(COALESCE(${proveedores.telefono}, '')) LIKE ${pattern} ESCAPE '!'
      )`
    );
  }

  const db = createDb(c.env.TIDB_DATABASE_URL);
  const rows = await db
    .select()
    .from(proveedores)
    .where(and(...conditions))
    .orderBy(asc(proveedores.nombreComercial))
    .limit(250);

  return c.json({ ok: true, suppliers: rows.map(serializeSupplier) });
});

suppliersRoutes.post('/', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = supplierCreateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const user = c.get('user');
  const d = parsed.data;
  const ruc = emptyToNull(d.ruc);
  const db = createDb(c.env.TIDB_DATABASE_URL);

  if (ruc) {
    const dup = await db
      .select({ id: proveedores.id })
      .from(proveedores)
      .where(and(eq(proveedores.sucursalId, user.sucursalId), eq(proveedores.ruc, ruc)))
      .limit(1);

    if (dup[0]) {
      return c.json({ ok: false, error: 'Ya existe un proveedor con ese RUC / ID' }, 409);
    }
  }

  const insertResult = await db.insert(proveedores).values({
    sucursalId: user.sucursalId,
    ruc,
    nombreComercial: d.nombreComercial,
    contacto: emptyToNull(d.contacto),
    telefono: emptyToNull(d.telefono),
    correo: emptyToNull(d.correo)?.toLowerCase() ?? null,
    direccion: emptyToNull(d.direccion),
    activo: true,
  });

  let createdId = extractInsertId(insertResult);
  if (!createdId) {
    const [latest] = await db
      .select({ id: proveedores.id })
      .from(proveedores)
      .where(
        and(
          eq(proveedores.sucursalId, user.sucursalId),
          eq(proveedores.nombreComercial, d.nombreComercial)
        )
      )
      .orderBy(desc(proveedores.id))
      .limit(1);
    createdId = latest?.id ?? null;
  }

  if (!createdId) {
    return c.json({ ok: false, error: 'No se pudo recuperar el proveedor creado' }, 500);
  }

  const [created] = await db
    .select()
    .from(proveedores)
    .where(eq(proveedores.id, createdId))
    .limit(1);

  await db.insert(auditoria).values({
    sucursalId: user.sucursalId,
    usuarioId: user.id,
    accion: 'PROVEEDOR_CREADO',
    entidad: 'proveedores',
    entidadId: String(created.id),
    detalle: { nombreComercial: created.nombreComercial, ruc },
    ip: getClientIp(c),
  });

  return c.json({ ok: true, supplier: serializeSupplier(created) }, 201);
});

suppliersRoutes.put('/:id', async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) {
    return c.json({ ok: false, error: 'ID de proveedor inválido' }, 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = supplierUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const user = c.get('user');
  const d = parsed.data;
  const ruc = emptyToNull(d.ruc);
  const db = createDb(c.env.TIDB_DATABASE_URL);

  const [existing] = await db
    .select({ id: proveedores.id })
    .from(proveedores)
    .where(and(eq(proveedores.id, id), eq(proveedores.sucursalId, user.sucursalId)))
    .limit(1);

  if (!existing) {
    return c.json({ ok: false, error: 'Proveedor no encontrado' }, 404);
  }

  if (ruc) {
    const dup = await db
      .select({ id: proveedores.id })
      .from(proveedores)
      .where(
        and(
          eq(proveedores.sucursalId, user.sucursalId),
          eq(proveedores.ruc, ruc),
          ne(proveedores.id, id)
        )
      )
      .limit(1);

    if (dup[0]) {
      return c.json({ ok: false, error: 'Otro proveedor ya usa ese RUC / ID' }, 409);
    }
  }

  await db
    .update(proveedores)
    .set({
      ruc,
      nombreComercial: d.nombreComercial,
      contacto: emptyToNull(d.contacto),
      telefono: emptyToNull(d.telefono),
      correo: emptyToNull(d.correo)?.toLowerCase() ?? null,
      direccion: emptyToNull(d.direccion),
      activo: d.activo,
    })
    .where(and(eq(proveedores.id, id), eq(proveedores.sucursalId, user.sucursalId)));

  const [updated] = await db
    .select()
    .from(proveedores)
    .where(eq(proveedores.id, id))
    .limit(1);

  await db.insert(auditoria).values({
    sucursalId: user.sucursalId,
    usuarioId: user.id,
    accion: 'PROVEEDOR_ACTUALIZADO',
    entidad: 'proveedores',
    entidadId: String(id),
    detalle: { nombreComercial: d.nombreComercial, activo: d.activo },
    ip: getClientIp(c),
  });

  return c.json({ ok: true, supplier: serializeSupplier(updated) });
});