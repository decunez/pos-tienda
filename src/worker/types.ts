export type Bindings = {
  TIDB_DATABASE_URL: string;
  PASSWORD_PEPPER: string;
};

export type AuthUser = {
  id: number;
  sucursalId: number;
  nombre: string;
  usuario: string;
  correo: string;
  rolCodigo: string;
  rolNombre: string;
  permisos: string[];
};

export type Variables = {
  user: AuthUser;
  sessionId: number;
};

export type AppEnv = {
  Bindings: Bindings;
  Variables: Variables;
};