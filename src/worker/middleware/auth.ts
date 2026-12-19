import { and, eq, gt, isNull } from 'drizzle-orm';
import { deleteCookie, getCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { createDb } from '../db';
import { rolesPermisos, sesiones, usuarios } from '../db/schema';
import { sha256Hex } from '../lib/crypto';
import type { AppEnv } from '../types';

export const SESSION_COOKIE_NAME = 'pos_session';

function parsePermisos(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === 'string');
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === 'string')
        : [];
    } catch {
      return [];
    }
  }
  return [];
}

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (!token) {
    return c.json({ ok: false, error: 'No autenticado' }, 401);
  }

  const tokenHash = await sha256Hex(token);
  const db = createDb(c.env.TIDB_DATABASE_URL);
  const now = new Date();

  const rows = await db
    .select({
      sessionId: sesiones.id,
      userId: usuarios.id,
      sucursalId: usuarios.sucursalId,
      nombre: usuarios.nombre,
      usuario: usuarios.usuario,
      correo: usuarios.correo,
      rolCodigo: rolesPermisos.codigo,
      rolNombre: rolesPermisos.nombre,
      permisos: rolesPermisos.permisos,
    })
    .from(sesiones)
    .innerJoin(usuarios, eq(sesiones.usuarioId, usuarios.id))
    .innerJoin(rolesPermisos, eq(usuarios.rolCodigo, rolesPermisos.codigo))
    .where(
      and(
        eq(sesiones.tokenHash, tokenHash),
        isNull(sesiones.revocadaEn),
        gt(sesiones.expiraEn, now),
        eq(usuarios.activo, true),
        eq(rolesPermisos.activo, true)
      )
    )
    .limit(1);

  const row = rows[0];
  if (!row) {
    const isHttps = new URL(c.req.url).protocol === 'https:';
    deleteCookie(c, SESSION_COOKIE_NAME, {
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
      secure: isHttps,
    });
    return c.json({ ok: false, error: 'Sesión inválida o expirada' }, 401);
  }

  c.set('sessionId', row.sessionId);
  c.set('user', {
    id: row.userId,
    sucursalId: row.sucursalId,
    nombre: row.nombre,
    usuario: row.usuario,
    correo: row.correo,
    rolCodigo: row.rolCodigo,
    rolNombre: row.rolNombre,
    permisos: parsePermisos(row.permisos),
  });

  await next();
});

export function requireRole(...roles: string[]) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get('user');
    if (!user) {
      return c.json({ ok: false, error: 'No autenticado' }, 401);
    }
    if (!roles.includes(user.rolCodigo)) {
      return c.json({ ok: false, error: 'No tienes permisos para esta acción' }, 403);
    }
    await next();
  });
}

export function requirePermission(permiso: string) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get('user');
    if (!user) {
      return c.json({ ok: false, error: 'No autenticado' }, 401);
    }
    if (!user.permisos.includes('*') && !user.permisos.includes(permiso)) {
      return c.json({ ok: false, error: 'No tienes permisos para esta acción' }, 403);
    }
    await next();
  });
}