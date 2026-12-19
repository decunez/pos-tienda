import { and, asc, eq, isNull, ne, or } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  createUserSchema,
  resetPasswordSchema,
  updateUserSchema,
} from '../../../shared/admin';
import { createDb } from '../../db';
import { auditoria, rolesPermisos, sesiones, usuarios } from '../../db/schema';
import { hashPassword } from '../../lib/crypto';
import { requireAuth, requireRole } from '../../middleware/auth';
import type { AppEnv } from '../../types';

export const usersRoutes = new Hono<AppEnv>();

usersRoutes.use('*', requireAuth, requireRole('admin'));

function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function getClientIp(c: { req: { header: (name: string) => string | undefined } }): string | null {
  return (
    c.req.header('cf-connecting-ip') ??
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ??
    null
  );
}

const userProjection = {
  id: usuarios.id,
  sucursalId: usuarios.sucursalId,
  nombre: usuarios.nombre,
  usuario: usuarios.usuario,
  correo: usuarios.correo,
  rolCodigo: usuarios.rolCodigo,
  rolNombre: rolesPermisos.nombre,
  activo: usuarios.activo,
  intentosFallidos: usuarios.intentosFallidos,
  bloqueadoHasta: usuarios.bloqueadoHasta,
  ultimoAcceso: usuarios.ultimoAcceso,
  creadoEn: usuarios.creadoEn,
};

function serializeUser(row: {
  id: number;
  sucursalId: number;
  nombre: string;
  usuario: string;
  correo: string;
  rolCodigo: string;
  rolNombre: string;
  activo: boolean;
  intentosFallidos: number;
  bloqueadoHasta: Date | null;
  ultimoAcceso: Date | null;
  creadoEn: Date;
}) {
  return {
    id: row.id,
    sucursalId: row.sucursalId,
    nombre: row.nombre,
    usuario: row.usuario,
    correo: row.correo,
    rolCodigo: row.rolCodigo,
    rolNombre: row.rolNombre,
    activo: row.activo,
    intentosFallidos: row.intentosFallidos,
    bloqueadoHasta: row.bloqueadoHasta ? row.bloqueadoHasta.toISOString() : null,
    ultimoAcceso: row.ultimoAcceso ? row.ultimoAcceso.toISOString() : null,
    creadoEn: row.creadoEn ? row.creadoEn.toISOString() : null,
  };
}

usersRoutes.get('/roles', async (c) => {
  const db = createDb(c.env.TIDB_DATABASE_URL);
  const rows = await db
    .select({
      codigo: rolesPermisos.codigo,
      nombre: rolesPermisos.nombre,
      descripcion: rolesPermisos.descripcion,
    })
    .from(rolesPermisos)
    .where(eq(rolesPermisos.activo, true))
    .orderBy(asc(rolesPermisos.codigo));

  return c.json({ ok: true, roles: rows });
});

usersRoutes.get('/', async (c) => {
  const db = createDb(c.env.TIDB_DATABASE_URL);
  const rows = await db
    .select(userProjection)
    .from(usuarios)
    .innerJoin(rolesPermisos, eq(usuarios.rolCodigo, rolesPermisos.codigo))
    .orderBy(asc(usuarios.id));

  return c.json({ ok: true, users: rows.map(serializeUser) });
});

usersRoutes.post('/', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const usuarioNorm = parsed.data.usuario.toLowerCase();
  const correoNorm = parsed.data.correo.toLowerCase();
  const db = createDb(c.env.TIDB_DATABASE_URL);
  const currentUser = c.get('user');

  const roleRows = await db
    .select({ codigo: rolesPermisos.codigo })
    .from(rolesPermisos)
    .where(
      and(eq(rolesPermisos.codigo, parsed.data.rolCodigo), eq(rolesPermisos.activo, true))
    )
    .limit(1);

  if (!roleRows[0]) {
    return c.json({ ok: false, error: 'El rol seleccionado no es válido' }, 400);
  }

  const dup = await db
    .select({ id: usuarios.id, usuario: usuarios.usuario })
    .from(usuarios)
    .where(or(eq(usuarios.usuario, usuarioNorm), eq(usuarios.correo, correoNorm)))
    .limit(1);

  if (dup[0]) {
    const campo = dup[0].usuario === usuarioNorm ? 'usuario' : 'correo electrónico';
    return c.json({ ok: false, error: `Ya existe una cuenta con ese ${campo}` }, 409);
  }

  const { hash, salt } = await hashPassword(parsed.data.password, c.env.PASSWORD_PEPPER);

  await db.insert(usuarios).values({
    sucursalId: currentUser.sucursalId,
    nombre: parsed.data.nombre,
    usuario: usuarioNorm,
    correo: correoNorm,
    passwordHash: hash,
    passwordSalt: salt,
    rolCodigo: parsed.data.rolCodigo,
    activo: true,
  });

  const [created] = await db
    .select(userProjection)
    .from(usuarios)
    .innerJoin(rolesPermisos, eq(usuarios.rolCodigo, rolesPermisos.codigo))
    .where(eq(usuarios.usuario, usuarioNorm))
    .limit(1);

  await db.insert(auditoria).values({
    sucursalId: currentUser.sucursalId,
    usuarioId: currentUser.id,
    accion: 'USUARIO_CREADO',
    entidad: 'usuarios',
    entidadId: String(created.id),
    detalle: { usuario: usuarioNorm, rolCodigo: parsed.data.rolCodigo },
    ip: getClientIp(c),
  });

  return c.json({ ok: true, user: serializeUser(created) }, 201);
});

usersRoutes.put('/:id', async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) {
    return c.json({ ok: false, error: 'ID de usuario inválido' }, 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = updateUserSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const currentUser = c.get('user');
  if (id === currentUser.id) {
    if (!parsed.data.activo) {
      return c.json({ ok: false, error: 'No puedes desactivar tu propia cuenta' }, 400);
    }
    if (parsed.data.rolCodigo !== currentUser.rolCodigo) {
      return c.json({ ok: false, error: 'No puedes cambiar tu propio rol' }, 400);
    }
  }

  const db = createDb(c.env.TIDB_DATABASE_URL);
  const existing = await db
    .select({ id: usuarios.id })
    .from(usuarios)
    .where(eq(usuarios.id, id))
    .limit(1);

  if (!existing[0]) {
    return c.json({ ok: false, error: 'Usuario no encontrado' }, 404);
  }

  const roleRows = await db
    .select({ codigo: rolesPermisos.codigo })
    .from(rolesPermisos)
    .where(
      and(eq(rolesPermisos.codigo, parsed.data.rolCodigo), eq(rolesPermisos.activo, true))
    )
    .limit(1);

  if (!roleRows[0]) {
    return c.json({ ok: false, error: 'El rol seleccionado no es válido' }, 400);
  }

  const correoNorm = parsed.data.correo.toLowerCase();
  const emailDup = await db
    .select({ id: usuarios.id })
    .from(usuarios)
    .where(and(eq(usuarios.correo, correoNorm), ne(usuarios.id, id)))
    .limit(1);

  if (emailDup[0]) {
    return c.json({ ok: false, error: 'Ese correo ya está en uso por otro usuario' }, 409);
  }

  await db
    .update(usuarios)
    .set({
      nombre: parsed.data.nombre,
      correo: correoNorm,
      rolCodigo: parsed.data.rolCodigo,
      activo: parsed.data.activo,
    })
    .where(eq(usuarios.id, id));

  if (!parsed.data.activo) {
    await db
      .update(sesiones)
      .set({ revocadaEn: new Date() })
      .where(and(eq(sesiones.usuarioId, id), isNull(sesiones.revocadaEn)));
  }

  await db.insert(auditoria).values({
    sucursalId: currentUser.sucursalId,
    usuarioId: currentUser.id,
    accion: 'USUARIO_ACTUALIZADO',
    entidad: 'usuarios',
    entidadId: String(id),
    detalle: { rolCodigo: parsed.data.rolCodigo, activo: parsed.data.activo },
    ip: getClientIp(c),
  });

  const [updated] = await db
    .select(userProjection)
    .from(usuarios)
    .innerJoin(rolesPermisos, eq(usuarios.rolCodigo, rolesPermisos.codigo))
    .where(eq(usuarios.id, id))
    .limit(1);

  return c.json({ ok: true, user: serializeUser(updated) });
});

usersRoutes.patch('/:id/password', async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) {
    return c.json({ ok: false, error: 'ID de usuario inválido' }, 400);
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = resetPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Contraseña inválida' },
      400
    );
  }

  const db = createDb(c.env.TIDB_DATABASE_URL);
  const existing = await db
    .select({ id: usuarios.id })
    .from(usuarios)
    .where(eq(usuarios.id, id))
    .limit(1);

  if (!existing[0]) {
    return c.json({ ok: false, error: 'Usuario no encontrado' }, 404);
  }

  const { hash, salt } = await hashPassword(parsed.data.password, c.env.PASSWORD_PEPPER);

  await db
    .update(usuarios)
    .set({
      passwordHash: hash,
      passwordSalt: salt,
      intentosFallidos: 0,
      bloqueadoHasta: null,
    })
    .where(eq(usuarios.id, id));

  const currentUser = c.get('user');
  if (id !== currentUser.id) {
    await db
      .update(sesiones)
      .set({ revocadaEn: new Date() })
      .where(and(eq(sesiones.usuarioId, id), isNull(sesiones.revocadaEn)));
  }

  await db.insert(auditoria).values({
    sucursalId: currentUser.sucursalId,
    usuarioId: currentUser.id,
    accion: 'USUARIO_CLAVE_RESETEADA',
    entidad: 'usuarios',
    entidadId: String(id),
    ip: getClientIp(c),
  });

  return c.json({ ok: true });
});

usersRoutes.patch('/:id/unlock', async (c) => {
  const id = parseId(c.req.param('id'));
  if (!id) {
    return c.json({ ok: false, error: 'ID de usuario inválido' }, 400);
  }

  const db = createDb(c.env.TIDB_DATABASE_URL);
  const existing = await db
    .select({ id: usuarios.id })
    .from(usuarios)
    .where(eq(usuarios.id, id))
    .limit(1);

  if (!existing[0]) {
    return c.json({ ok: false, error: 'Usuario no encontrado' }, 404);
  }

  await db
    .update(usuarios)
    .set({ intentosFallidos: 0, bloqueadoHasta: null })
    .where(eq(usuarios.id, id));

  const currentUser = c.get('user');
  await db.insert(auditoria).values({
    sucursalId: currentUser.sucursalId,
    usuarioId: currentUser.id,
    accion: 'USUARIO_DESBLOQUEADO',
    entidad: 'usuarios',
    entidadId: String(id),
    ip: getClientIp(c),
  });

  return c.json({ ok: true });
});