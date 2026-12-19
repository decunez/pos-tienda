import { and, asc, eq, ne, sql, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  customerCreateSchema,
  customerUpdateSchema,
  type IdentificationType,
} from '../../../shared/directory';
import { createDb } from '../../db';
import { auditoria, clientes } from '../../db/schema';
import { requireAuth, requirePermission, requireRole } from '../../middleware/auth';
import type { AppEnv, AuthUser } from '../../types';

export const customersRoutes = new Hono<AppEnv>();

const CONSUMIDOR_FINAL_ID = '9999999999999';

customersRoutes.use('*', requireAuth);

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

function serializeCustomer(row: typeof clientes.$inferSelect) {
  return {
    id: row.id,
    sucursalId: row.sucursalId,
    tipoIdentificacion: row.tipoIdentificacion as IdentificationType,
    identificacion: row.identificacion,
    nombre: row.nombre,
    correo: row.correo,
    telefono: row.telefono,
    direccion: row.direccion,
    activo: row.activo,
    actualizadoEn: row.actualizadoEn ? row.actualizadoEn.toISOString() : null,
  };
}

customersRoutes.get('/', requirePermission('clientes.ver'), async (c) => {
  const user = c.get('user');
  const admin = isAdminUser(user);
  const q = c.req.query('q')?.trim() ?? '';
  const includeInactive = admin && c.req.query('incluirInactivos') === '1';

  const conditions: SQL[] = [eq(clientes.sucursalId, user.sucursalId)];
  if (!includeInactive) {
    conditions.push(eq(clientes.activo, true));
  }
  if (q.length > 0) {
    const pattern = `%${escapeLike(q)}%`;
    conditions.push(
      sql`(
        LOWER(${clientes.nombre}) LIKE ${pattern} ESCAPE '!'
        OR LOWER(${clientes.identificacion}) LIKE ${pattern} ESCAPE '!'
        OR LOWER(COALESCE(${clientes.correo}, '')) LIKE ${pattern} ESCAPE '!'
        OR LOWER(COALESCE(${clientes.telefono}, '')) LIKE ${pattern} ESCAPE '!'
      )`
    );
  }

  const db = createDb(c.env.TIDB_DATABASE_URL);
  const rows = await db
    .select()
    .from(clientes)
    .where(and(...conditions))
    .orderBy(
      sql`CASE WHEN ${clientes.tipoIdentificacion} = 'consumidor_final' THEN 0 ELSE 1 END`,
      asc(clientes.nombre)
    )
    .limit(250);

  return c.json({ ok: true, customers: rows.map(serializeCustomer) });
});

customersRoutes.post('/', requirePermission('clientes.crear'), async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = customerCreateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const d = parsed.data;
  const identificacion = d.identificacion.toUpperCase();
  if (identificacion === CONSUMIDOR_FINAL_ID) {
    return c.json(
      { ok: false, error: 'Esa identificación está reservada para Consumidor Final' },
      400
    );
  }

  const user = c.get('user');
  const db = createDb(c.env.TIDB_DATABASE_URL);

  const dup = await db
    .select({ id: clientes.id })
    .from(clientes)
    .where(
      and(eq(clientes.sucursalId, user.sucursalId), eq(clientes.identificacion, identificacion))
    )
    .limit(1);

  if (dup[0]) {
    return c.json({ ok: false, error: 'Ya existe un cliente con esa identificación' }, 409);
  }

  await db.insert(clientes).values({
    sucursalId: user.sucursalId,
    tipoIdentificacion: d.tipoIdentificacion,
    identificacion,
    nombre: d.nombre,
    correo: emptyToNull(d.correo)?.toLowerCase() ?? null,
    telefono: emptyToNull(d.telefono),
    direccion: emptyToNull(d.direccion),
    activo: true,
  });

  const [created] = await db
    .select()
    .from(clientes)
    .where(
      and(eq(clientes.sucursalId, user.sucursalId), eq(clientes.identificacion, identificacion))
    )
    .limit(1);

  await db.insert(auditoria).values({
    sucursalId: user.sucursalId,
    usuarioId: user.id,
    accion: 'CLIENTE_CREADO',
    entidad: 'clientes',
    entidadId: String(created.id),
    detalle: { tipoIdentificacion: d.tipoIdentificacion, identificacion },
    ip: getClientIp(c),
  });

  return c.json({ ok: true, customer: serializeCustomer(created) }, 201);
});

customersRoutes.put('/:id', requireRole('admin'), async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) {
    return c.json({ ok: false, error: 'ID de cliente inválido' }, 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = customerUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const user = c.get('user');
  const d = parsed.data;
  const db = createDb(c.env.TIDB_DATABASE_URL);

  const [existing] = await db
    .select()
    .from(clientes)
    .where(and(eq(clientes.id, id), eq(clientes.sucursalId, user.sucursalId)))
    .limit(1);

  if (!existing) {
    return c.json({ ok: false, error: 'Cliente no encontrado' }, 404);
  }

  const isDefaultCF =
    existing.tipoIdentificacion === 'consumidor_final' ||
    existing.identificacion === CONSUMIDOR_FINAL_ID;
  const nextId = d.identificacion.toUpperCase();

  if (isDefaultCF) {
    if (
      d.tipoIdentificacion !== 'consumidor_final' ||
      nextId !== CONSUMIDOR_FINAL_ID ||
      !d.activo
    ) {
      return c.json(
        {
          ok: false,
          error: 'No se puede desactivar ni cambiar la identificación de Consumidor Final',
        },
        400
      );
    }
  } else {
    if (d.tipoIdentificacion === 'consumidor_final' || nextId === CONSUMIDOR_FINAL_ID) {
      return c.json(
        { ok: false, error: 'Esa identificación está reservada para Consumidor Final' },
        400
      );
    }
    const dup = await db
      .select({ id: clientes.id })
      .from(clientes)
      .where(
        and(
          eq(clientes.sucursalId, user.sucursalId),
          eq(clientes.identificacion, nextId),
          ne(clientes.id, id)
        )
      )
      .limit(1);

    if (dup[0]) {
      return c.json({ ok: false, error: 'Otro cliente ya usa esa identificación' }, 409);
    }
  }

  await db
    .update(clientes)
    .set({
      tipoIdentificacion: d.tipoIdentificacion,
      identificacion: nextId,
      nombre: d.nombre,
      correo: emptyToNull(d.correo)?.toLowerCase() ?? null,
      telefono: emptyToNull(d.telefono),
      direccion: emptyToNull(d.direccion),
      activo: d.activo,
    })
    .where(and(eq(clientes.id, id), eq(clientes.sucursalId, user.sucursalId)));

  const [updated] = await db.select().from(clientes).where(eq(clientes.id, id)).limit(1);

  await db.insert(auditoria).values({
    sucursalId: user.sucursalId,
    usuarioId: user.id,
    accion: 'CLIENTE_ACTUALIZADO',
    entidad: 'clientes',
    entidadId: String(id),
    detalle: { identificacion: nextId, activo: d.activo },
    ip: getClientIp(c),
  });

  return c.json({ ok: true, customer: serializeCustomer(updated) });
});