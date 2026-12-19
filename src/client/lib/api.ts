export type ClientUser = {
  id: number;
  sucursalId: number;
  nombre: string;
  usuario: string;
  correo: string;
  rolCodigo: string;
  rolNombre: string;
  permisos: string[];
};

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...init,
    headers,
    credentials: 'same-origin',
  });

  let data: Record<string, unknown> | null = null;
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message =
      typeof data?.error === 'string'
        ? data.error
        : `Error de solicitud (${response.status})`;
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export function hasPermission(user: ClientUser, permiso: string): boolean {
  return user.permisos.includes('*') || user.permisos.includes(permiso);
}

export function isAdmin(user: ClientUser): boolean {
  return user.rolCodigo === 'admin' || user.permisos.includes('*');
}