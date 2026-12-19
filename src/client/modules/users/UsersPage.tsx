import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LockOpen,
  Pencil,
  Plus,
  Shield,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import type { RoleOption, UserRow } from '../../../shared/admin';
import { ApiError, apiFetch } from '../../lib/api';
import { useAuth } from '../auth/AuthContext';

const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder:text-slate-500';
const labelClass = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300';

function isLocked(iso: string | null): boolean {
  return Boolean(iso && new Date(iso).getTime() > Date.now());
}

function formatDate(iso: string | null): string {
  if (!iso) return 'Sin ingresos';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' });
}

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Modal de creación
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    nombre: '',
    usuario: '',
    correo: '',
    password: '',
    rolCodigo: 'cajero',
  });
  const [showCreatePwd, setShowCreatePwd] = useState(false);

  // Modal de edición
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [editForm, setEditForm] = useState({
    nombre: '',
    correo: '',
    rolCodigo: 'cajero',
    activo: true,
  });

  // Modal de reseteo de clave
  const [resetting, setResetting] = useState<UserRow | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [showResetPwd, setShowResetPwd] = useState(false);

  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [usersRes, rolesRes] = await Promise.all([
        apiFetch<{ ok: true; users: UserRow[] }>('/api/users'),
        apiFetch<{ ok: true; roles: RoleOption[] }>('/api/users/roles'),
      ]);
      setUsers(usersRes.users);
      setRoles(rolesRes.roles);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Error al cargar los usuarios',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function openCreate() {
    setModalError(null);
    setShowCreatePwd(false);
    setCreateForm({
      nombre: '',
      usuario: '',
      correo: '',
      password: '',
      rolCodigo: roles.find((r) => r.codigo === 'cajero')?.codigo ?? roles[0]?.codigo ?? 'cajero',
    });
    setCreateOpen(true);
  }

  function openEdit(target: UserRow) {
    setModalError(null);
    setEditForm({
      nombre: target.nombre,
      correo: target.correo,
      rolCodigo: target.rolCodigo,
      activo: target.activo,
    });
    setEditing(target);
  }

  function openReset(target: UserRow) {
    setModalError(null);
    setShowResetPwd(false);
    setNewPassword('');
    setResetting(target);
  }

  async function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setModalError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: true; user: UserRow }>('/api/users', {
        method: 'POST',
        body: JSON.stringify(createForm),
      });
      setUsers((prev) => [...prev, res.user]);
      setCreateOpen(false);
      setBanner({ type: 'ok', text: `Usuario "${res.user.usuario}" creado correctamente.` });
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : 'No se pudo crear el usuario');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editing) return;
    setModalError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: true; user: UserRow }>(`/api/users/${editing.id}`, {
        method: 'PUT',
        body: JSON.stringify(editForm),
      });
      setUsers((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
      setEditing(null);
      setBanner({ type: 'ok', text: `Usuario "${res.user.usuario}" actualizado.` });
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : 'No se pudo actualizar el usuario');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReset(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!resetting) return;
    setModalError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/users/${resetting.id}/password`, {
        method: 'PATCH',
        body: JSON.stringify({ password: newPassword }),
      });
      setUsers((prev) =>
        prev.map((u) =>
          u.id === resetting.id ? { ...u, intentosFallidos: 0, bloqueadoHasta: null } : u
        )
      );
      const username = resetting.usuario;
      setResetting(null);
      setBanner({ type: 'ok', text: `Contraseña actualizada para "${username}".` });
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : 'No se pudo cambiar la contraseña');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUnlock(target: UserRow) {
    setBanner(null);
    try {
      await apiFetch(`/api/users/${target.id}/unlock`, { method: 'PATCH' });
      setUsers((prev) =>
        prev.map((u) =>
          u.id === target.id ? { ...u, intentosFallidos: 0, bloqueadoHasta: null } : u
        )
      );
      setBanner({ type: 'ok', text: `Cuenta "${target.usuario}" desbloqueada.` });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'No se pudo desbloquear la cuenta',
      });
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-sm text-slate-500 dark:text-slate-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-500" />
        Cargando usuarios...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Usuarios y roles</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Crea cuentas de Cajero o Administrador y controla el acceso al sistema.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Nuevo usuario
        </button>
      </div>

      {banner && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
            banner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
          }`}
        >
          {banner.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Tabla escritorio */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3.5">Nombre / Usuario</th>
                <th className="px-5 py-3.5">Correo</th>
                <th className="px-5 py-3.5">Rol</th>
                <th className="px-5 py-3.5">Estado</th>
                <th className="px-5 py-3.5">Último acceso</th>
                <th className="px-5 py-3.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {users.map((u) => {
                const locked = isLocked(u.bloqueadoHasta);
                return (
                  <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900 dark:text-white">
                        {u.nombre}
                        {u.id === currentUser?.id && (
                          <span className="ml-2 text-xs font-normal text-indigo-500">(tú)</span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">@{u.usuario}</p>
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">{u.correo}</td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300">
                        <Shield className="h-3 w-3" />
                        {u.rolNombre}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      {!u.activo ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                          <UserX className="h-3 w-3" />
                          Inactivo
                        </span>
                      ) : locked ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          <AlertCircle className="h-3 w-3" />
                          Bloqueado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          <UserCheck className="h-3 w-3" />
                          Activo
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500 dark:text-slate-400">
                      {formatDate(u.ultimoAcceso)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end gap-1.5">
                        {locked && (
                          <button
                            type="button"
                            onClick={() => void handleUnlock(u)}
                            title="Desbloquear cuenta"
                            className="rounded-lg border border-amber-200 p-2 text-amber-700 hover:bg-amber-50 dark:border-amber-900 dark:text-amber-300 dark:hover:bg-amber-950/40"
                          >
                            <LockOpen className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(u)}
                          title="Editar usuario"
                          className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openReset(u)}
                          title="Cambiar contraseña"
                          className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <KeyRound className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Tarjetas móvil */}
        <div className="divide-y divide-slate-200 md:hidden dark:divide-slate-800">
          {users.map((u) => {
            const locked = isLocked(u.bloqueadoHasta);
            return (
              <div key={u.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">
                      {u.nombre}{' '}
                      <span className="text-xs font-normal text-slate-500">@{u.usuario}</span>
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{u.correo}</p>
                  </div>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                    {u.rolNombre}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{!u.activo ? 'Inactivo' : locked ? 'Bloqueado' : 'Activo'}</span>
                  <span>{formatDate(u.ultimoAcceso)}</span>
                </div>
                <div className="flex gap-2">
                  {locked && (
                    <button
                      type="button"
                      onClick={() => void handleUnlock(u)}
                      className="flex-1 rounded-xl border border-amber-200 py-2 text-xs font-medium text-amber-700 dark:border-amber-900 dark:text-amber-300"
                    >
                      Desbloquear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(u)}
                    className="flex-1 rounded-xl border border-slate-200 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => openReset(u)}
                    className="flex-1 rounded-xl border border-slate-200 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                  >
                    Clave
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Modal Crear Usuario */}
      {createOpen && (
        <Modal title="Nuevo usuario" onClose={() => setCreateOpen(false)}>
          <form onSubmit={handleCreate} className="space-y-4">
            {modalError && <ErrorBox message={modalError} />}
            <div>
              <label htmlFor="c-nombre" className={labelClass}>
                Nombre completo *
              </label>
              <input
                id="c-nombre"
                type="text"
                required
                value={createForm.nombre}
                onChange={(e) => setCreateForm({ ...createForm, nombre: e.target.value })}
                placeholder="Ej. María López"
                className={inputClass}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="c-usuario" className={labelClass}>
                  Usuario *
                </label>
                <input
                  id="c-usuario"
                  type="text"
                  required
                  value={createForm.usuario}
                  onChange={(e) => setCreateForm({ ...createForm, usuario: e.target.value })}
                  placeholder="Ej. cajero1"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="c-rol" className={labelClass}>
                  Rol *
                </label>
                <select
                  id="c-rol"
                  value={createForm.rolCodigo}
                  onChange={(e) => setCreateForm({ ...createForm, rolCodigo: e.target.value })}
                  className={inputClass}
                >
                  {roles.map((r) => (
                    <option key={r.codigo} value={r.codigo}>
                      {r.nombre}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="c-correo" className={labelClass}>
                Correo electrónico *
              </label>
              <input
                id="c-correo"
                type="email"
                required
                value={createForm.correo}
                onChange={(e) => setCreateForm({ ...createForm, correo: e.target.value })}
                placeholder="cajero1@mitienda.com"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="c-pass" className={labelClass}>
                Contraseña inicial *
              </label>
              <div className="relative">
                <input
                  id="c-pass"
                  type={showCreatePwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={createForm.password}
                  onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                  placeholder="Mínimo 6 caracteres"
                  className={`${inputClass} pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowCreatePwd((p) => !p)}
                  aria-label="Mostrar u ocultar contraseña"
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  {showCreatePwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <ModalFooter
              onCancel={() => setCreateOpen(false)}
              submitting={submitting}
              label="Crear usuario"
            />
          </form>
        </Modal>
      )}

      {/* Modal Editar Usuario */}
      {editing && (
        <Modal title={`Editar @${editing.usuario}`} onClose={() => setEditing(null)}>
          <form onSubmit={handleEdit} className="space-y-4">
            {modalError && <ErrorBox message={modalError} />}
            <div>
              <label htmlFor="e-nombre" className={labelClass}>
                Nombre completo *
              </label>
              <input
                id="e-nombre"
                type="text"
                required
                value={editForm.nombre}
                onChange={(e) => setEditForm({ ...editForm, nombre: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="e-correo" className={labelClass}>
                Correo electrónico *
              </label>
              <input
                id="e-correo"
                type="email"
                required
                value={editForm.correo}
                onChange={(e) => setEditForm({ ...editForm, correo: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="e-rol" className={labelClass}>
                Rol *
              </label>
              <select
                id="e-rol"
                disabled={editing.id === currentUser?.id}
                value={editForm.rolCodigo}
                onChange={(e) => setEditForm({ ...editForm, rolCodigo: e.target.value })}
                className={`${inputClass} disabled:opacity-60`}
              >
                {roles.map((r) => (
                  <option key={r.codigo} value={r.codigo}>
                    {r.nombre}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                disabled={editing.id === currentUser?.id}
                checked={editForm.activo}
                onChange={(e) => setEditForm({ ...editForm, activo: e.target.checked })}
                className="h-4 w-4 rounded accent-indigo-600 disabled:opacity-60"
              />
              <span>Cuenta activa (si la desactivas se cerrarán sus sesiones abiertas)</span>
            </label>
            <ModalFooter
              onCancel={() => setEditing(null)}
              submitting={submitting}
              label="Guardar cambios"
            />
          </form>
        </Modal>
      )}

      {/* Modal Resetear Contraseña */}
      {resetting && (
        <Modal title={`Cambiar clave de @${resetting.usuario}`} onClose={() => setResetting(null)}>
          <form onSubmit={handleReset} className="space-y-4">
            {modalError && <ErrorBox message={modalError} />}
            <div>
              <label htmlFor="r-pass" className={labelClass}>
                Nueva contraseña *
              </label>
              <div className="relative">
                <input
                  id="r-pass"
                  type={showResetPwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className={`${inputClass} pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowResetPwd((p) => !p)}
                  aria-label="Mostrar u ocultar contraseña"
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  {showResetPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                También desbloquea la cuenta y cierra las sesiones activas de otros usuarios.
              </p>
            </div>
            <ModalFooter
              onCancel={() => setResetting(null)}
              submitting={submitting}
              label="Actualizar clave"
            />
          </form>
        </Modal>
      )}
    </div>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Cerrar ventana"
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs"
      />
      <div className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-5 flex items-center justify-between">
          <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
      <AlertCircle className="h-4 w-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

function ModalFooter({
  onCancel,
  submitting,
  label,
}: {
  onCancel: () => void;
  submitting: boolean;
  label: string;
}) {
  return (
    <div className="flex justify-end gap-2 pt-2">
      <button
        type="button"
        onClick={onCancel}
        disabled={submitting}
        className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        Cancelar
      </button>
      <button
        type="submit"
        disabled={submitting}
        className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
      >
        {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
        {label}
      </button>
    </div>
  );
}