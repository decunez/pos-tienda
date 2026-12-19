import { eq, or } from 'drizzle-orm';
import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { loginSchema } from '../../../shared/auth';
import { createDb } from '../../db';
import { auditoria, rolesPermisos, sesiones, usuarios } from '../../db/schema';
import { generateSessionToken, sha256Hex, verifyPassword } from '../../lib/crypto';
import { requireAuth, SESSION_COOKIE_NAME } from '../../middleware/auth';
import type { AppEnv } from '../../types';

const SESSION_DURATION_SECONDS = 60 * 60 * 12; // 12 horas (duración de turno)
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

export const authRoutes = new Hono<AppEnv>();

function getClientIp(c: { req: { header: (name: string) => string | undefined } }): string | null {
  return (
    c.req.header('cf-connecting-ip') ??
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ??
    null
  );
}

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

authRoutes.post('/login', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'Cuerpo JSON inválido' }, 400);
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos' },
      400
    );
  }

  const identificador = parsed.data.identificador.toLowerCase();
  const { password } = parsed.data;
  const db = createDb(c.env.TIDB_DATABASE_URL);
  const ip = getClientIp(c);
  const userAgent = c.req.header('user-agent')?.slice(0, 255) ?? null;

  const rows = await db
    .select({
      id: usuarios.id,
      sucursalId: usuarios.sucursalId,
      nombre: usuarios.nombre,
      usuario: usuarios.usuario,
      correo: usuarios.correo,
      passwordHash: usuarios.passwordHash,
      passwordSalt: usuarios.passwordSalt,
      activo: usuarios.activo,
      intentosFallidos: usuarios.intentosFallidos,
      bloqueadoHasta: usuarios.bloqueadoHasta,
      rolCodigo: rolesPermisos.codigo,
      rolNombre: rolesPermisos.nombre,
      permisos: rolesPermisos.permisos,
      rolActivo: rolesPermisos.activo,
    })
    .from(usuarios)
    .innerJoin(rolesPermisos, eq(usuarios.rolCodigo, rolesPermisos.codigo))
    .where(or(eq(usuarios.usuario, identificador), eq(usuarios.correo, identificador)))
    .limit(1);

  const user = rows[0];
  if (!user || !user.activo || !user.rolActivo) {
    return c.json({ ok: false, error: 'Credenciales inválidas' }, 401);
  }

  const now = new Date();
  if (user.bloqueadoHasta && user.bloqueadoHasta > now) {
    return c.json(
      {
        ok: false,
        error: 'Usuario bloqueado temporalmente por múltiples intentos fallidos. Intenta en unos minutos.',
      },
      429
    );
  }

  const validPassword = await verifyPassword(
    password,
    c.env.PASSWORD_PEPPER,
    user.passwordSalt,
    user.passwordHash
  );

  if (!validPassword) {
    const nuevosIntentos = user.intentosFallidos + 1;
    const debeBloquear = nuevosIntentos >= MAX_FAILED_ATTEMPTS;

    await db
      .update(usuarios)
      .set({
        intentosFallidos: nuevosIntentos,
        bloqueadoHasta: debeBloquear
          ? new Date(now.getTime() + LOCK_MINUTES * 60 * 1000)
          : null,
      })
      .where(eq(usuarios.id, user.id));

    await db.insert(auditoria).values({
      sucursalId: user.sucursalId,
      usuarioId: user.id,
      accion: debeBloquear ? 'LOGIN_BLOQUEADO' : 'LOGIN_FALLIDO',
      entidad: 'usuarios',
      entidadId: String(user.id),
      detalle: { intentos: nuevosIntentos },
      ip,
    });

    return c.json({ ok: false, error: 'Credenciales inválidas' }, 401);
  }

  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const expiraEn = new Date(now.getTime() + SESSION_DURATION_SECONDS * 1000);

  await db
    .update(usuarios)
    .set({
      intentosFallidos: 0,
      bloqueadoHasta: null,
      ultimoAcceso: now,
    })
    .where(eq(usuarios.id, user.id));

  await db.insert(sesiones).values({
    usuarioId: user.id,
    tokenHash,
    userAgent,
    ip,
    expiraEn,
  });

  await db.insert(auditoria).values({
    sucursalId: user.sucursalId,
    usuarioId: user.id,
    accion: 'LOGIN_EXITOSO',
    entidad: 'usuarios',
    entidadId: String(user.id),
    ip,
  });

  const isHttps = new URL(c.req.url).protocol === 'https:';
  setCookie(c, SESSION_COOKIE_NAME, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttps,
    maxAge: SESSION_DURATION_SECONDS,
  });

  return c.json({
    ok: true,
    user: {
      id: user.id,
      sucursalId: user.sucursalId,
      nombre: user.nombre,
      usuario: user.usuario,
      correo: user.correo,
      rolCodigo: user.rolCodigo,
      rolNombre: user.rolNombre,
      permisos: parsePermisos(user.permisos),
    },
  });
});

authRoutes.post('/logout', async (c) => {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (token) {
    const tokenHash = await sha256Hex(token);
    const db = createDb(c.env.TIDB_DATABASE_URL);
    await db
      .update(sesiones)
      .set({ revocadaEn: new Date() })
      .where(eq(sesiones.tokenHash, tokenHash));
  }

  const isHttps = new URL(c.req.url).protocol === 'https:';
  deleteCookie(c, SESSION_COOKIE_NAME, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttps,
  });

  return c.json({ ok: true });
});

authRoutes.get('/me', requireAuth, (c) => {
  return c.json({ ok: true, user: c.get('user') });
});