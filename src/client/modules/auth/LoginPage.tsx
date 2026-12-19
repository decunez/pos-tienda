import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Moon,
  ShieldCheck,
  Store,
  Sun,
} from 'lucide-react';
import { ApiError } from '../../lib/api';
import { useAuth } from './AuthContext';

export function LoginPage() {
  const { login, darkMode, toggleDarkMode } = useAuth();
  const [identificador, setIdentificador] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!identificador.trim() || !password) {
      setError('Ingresa tu usuario o correo y tu contraseña.');
      return;
    }

    setSubmitting(true);
    try {
      await login(identificador.trim(), password);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('No se pudo conectar con el servidor. Intenta nuevamente.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-slate-50 p-4 dark:bg-slate-950">
      <button
        type="button"
        onClick={toggleDarkMode}
        aria-label="Cambiar tema"
        className="fixed top-4 right-4 rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 shadow-sm transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl shadow-slate-200/60 dark:border-slate-800 dark:bg-slate-900 dark:shadow-none lg:grid-cols-2">
        {/* Panel visual izquierdo (visible en escritorio) */}
        <div className="hidden flex-col justify-between bg-slate-900 p-10 text-white dark:bg-indigo-950/60 lg:flex">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-500 text-white shadow-lg shadow-indigo-500/30">
              <Store className="h-6 w-6" />
            </div>
            <div>
              <p className="text-lg font-semibold tracking-tight">POS Tienda</p>
              <p className="text-xs text-slate-300">Punto de venta y control integral</p>
            </div>
          </div>

          <div className="space-y-4">
            <h1 className="text-3xl leading-tight font-semibold tracking-tight">
              Gestiona ventas, inventario y caja desde cualquier dispositivo.
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              Acceso protegido por roles de Administrador y Cajero, con sesiones cifradas y
              respaldo en la nube.
            </p>
          </div>

          <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-xs text-slate-200">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>Conexión segura mediante sesión HttpOnly y control de permisos.</span>
          </div>
        </div>

        {/* Formulario de acceso */}
        <div className="flex flex-col justify-center p-7 sm:p-10">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-semibold tracking-tight">POS Tienda</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sistema de gestión comercial
              </p>
            </div>
          </div>

          <div className="mb-7">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Iniciar sesión
            </h2>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              Ingresa tus credenciales para acceder al panel.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="identificador"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Usuario o correo
              </label>
              <input
                id="identificador"
                type="text"
                autoComplete="username"
                autoFocus
                value={identificador}
                onChange={(e) => setIdentificador(e.target.value)}
                placeholder="admin o correo@mitienda.com"
                disabled={submitting}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder:text-slate-500"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Contraseña
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  disabled={submitting}
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-11 pl-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 transition hover:text-slate-600 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:ring-2 focus:ring-indigo-500/40 focus:outline-none disabled:cursor-not-allowed disabled:opacity-70"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting ? 'Verificando...' : 'Entrar al sistema'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}