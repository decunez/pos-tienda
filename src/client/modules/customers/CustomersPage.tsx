import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Search,
  Users,
} from 'lucide-react';
import {
  IDENTIFICATION_LABELS,
  IDENTIFICATION_TYPES,
  type CustomerRow,
  type IdentificationType,
} from '../../../shared/directory';
import { ApiError, apiFetch, hasPermission, isAdmin } from '../../lib/api';
import { useAuth } from '../auth/AuthContext';
import { ModalShell } from '../inventory/InventoryModals';

const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder:text-slate-500';
const labelClass = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300';

export function CustomersPage() {
  const { user } = useAuth();
  const admin = user ? isAdmin(user) : false;
  const canCreate = user ? hasPermission(user, 'clientes.crear') : false;

  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerRow | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(searchInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadCustomers = useCallback(async () => {
    setRefreshing(true);
    try {
      const params = new URLSearchParams();
      if (searchTerm) params.set('q', searchTerm);
      if (admin && showInactive) params.set('incluirInactivos', '1');
      const qs = params.toString();
      const res = await apiFetch<{ ok: true; customers: CustomerRow[] }>(
        `/api/customers${qs ? `?${qs}` : ''}`
      );
      setCustomers(res.customers);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Error al cargar clientes',
      });
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  }, [admin, searchTerm, showInactive]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  function openNew() {
    setEditing(null);
    setModalOpen(true);
  }

  function openEdit(customer: CustomerRow) {
    setEditing(customer);
    setModalOpen(true);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Clientes</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Directorio de clientes para emisión de facturas, tickets y control de ventas.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={openNew}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            <span>Nuevo cliente</span>
          </button>
        )}
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm ${
            banner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-medium underline opacity-75 hover:opacity-100"
          >
            Cerrar
          </button>
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Buscar por nombre, cédula/RUC, correo o teléfono..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3.5 pl-10 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white"
          />
        </div>

        <div className="flex items-center gap-3">
          {admin && (
            <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
                className="h-4 w-4 rounded accent-indigo-600"
              />
              <span>Inactivos</span>
            </label>
          )}
          {refreshing && <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-500" />
            Cargando clientes...
          </div>
        ) : customers.length === 0 ? (
          <div className="py-16 text-center">
            <Users className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
              No se encontraron clientes
            </p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3.5">Nombre / Razón social</th>
                    <th className="px-4 py-3.5">Identificación</th>
                    <th className="px-4 py-3.5">Contacto</th>
                    <th className="px-4 py-3.5">Dirección</th>
                    {admin && <th className="px-5 py-3.5 text-right">Acciones</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {customers.map((c) => {
                    const isCF = c.tipoIdentificacion === 'consumidor_final';
                    return (
                      <tr
                        key={c.id}
                        className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/30 ${
                          !c.activo ? 'opacity-60' : ''
                        }`}
                      >
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-slate-900 dark:text-white">
                            {c.nombre}
                            {isCF && (
                              <span className="ml-2 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                                Por defecto
                              </span>
                            )}
                            {!c.activo && (
                              <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                                Inactivo
                              </span>
                            )}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-mono text-xs text-slate-800 dark:text-slate-200">
                            {c.identificacion}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {IDENTIFICATION_LABELS[c.tipoIdentificacion] ?? c.tipoIdentificacion}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                          {c.telefono && <p>{c.telefono}</p>}
                          {c.correo && (
                            <p className="text-slate-500 dark:text-slate-400">{c.correo}</p>
                          )}
                          {!c.telefono && !c.correo && '—'}
                        </td>
                        <td className="max-w-xs truncate px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400">
                          {c.direccion || '—'}
                        </td>
                        {admin && (
                          <td className="px-5 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => openEdit(c)}
                              title="Editar cliente"
                              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-slate-200 md:hidden dark:divide-slate-800">
              {customers.map((c) => {
                const isCF = c.tipoIdentificacion === 'consumidor_final';
                return (
                  <div key={c.id} className={`space-y-2 p-4 ${!c.activo ? 'opacity-60' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {c.nombre}
                          {isCF && (
                            <span className="ml-2 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                              Por defecto
                            </span>
                          )}
                        </p>
                        <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {IDENTIFICATION_LABELS[c.tipoIdentificacion]} · {c.identificacion}
                        </p>
                      </div>
                      {admin && (
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          aria-label="Editar cliente"
                          className="rounded-lg border border-slate-200 p-2 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      {c.telefono && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3" /> {c.telefono}
                        </span>
                      )}
                      {c.correo && (
                        <span className="inline-flex items-center gap-1">
                          <Mail className="h-3 w-3" /> {c.correo}
                        </span>
                      )}
                      {c.direccion && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" /> {c.direccion}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {modalOpen && (
        <CustomerModal
          customer={editing}
          onClose={() => setModalOpen(false)}
          onSaved={(saved, isNew) => {
            setModalOpen(false);
            setBanner({
              type: 'ok',
              text: isNew
                ? `Cliente "${saved.nombre}" registrado correctamente.`
                : `Cliente "${saved.nombre}" actualizado.`,
            });
            void loadCustomers();
          }}
        />
      )}
    </div>
  );
}

function CustomerModal({
  customer,
  onClose,
  onSaved,
}: {
  customer: CustomerRow | null;
  onClose: () => void;
  onSaved: (saved: CustomerRow, isNew: boolean) => void;
}) {
  const isEdit = customer !== null;
  const isDefaultCF = customer?.tipoIdentificacion === 'consumidor_final';

  const [tipoIdentificacion, setTipoIdentificacion] = useState<IdentificationType>(
    customer?.tipoIdentificacion ?? 'cedula'
  );
  const [identificacion, setIdentificacion] = useState(customer?.identificacion ?? '');
  const [nombre, setNombre] = useState(customer?.nombre ?? '');
  const [correo, setCorreo] = useState(customer?.correo ?? '');
  const [telefono, setTelefono] = useState(customer?.telefono ?? '');
  const [direccion, setDireccion] = useState(customer?.direccion ?? '');
  const [activo, setActivo] = useState(customer?.activo ?? true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const payload = {
        tipoIdentificacion,
        identificacion,
        nombre,
        correo: correo || null,
        telefono: telefono || null,
        direccion: direccion || null,
      };
      if (isEdit && customer) {
        const res = await apiFetch<{ ok: true; customer: CustomerRow }>(
          `/api/customers/${customer.id}`,
          {
            method: 'PUT',
            body: JSON.stringify({ ...payload, activo }),
          }
        );
        onSaved(res.customer, false);
      } else {
        const res = await apiFetch<{ ok: true; customer: CustomerRow }>('/api/customers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onSaved(res.customer, true);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar el cliente');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell title={isEdit ? `Editar cliente` : 'Nuevo cliente'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="cli-tipo" className={labelClass}>
              Tipo de ID *
            </label>
            <select
              id="cli-tipo"
              disabled={isDefaultCF}
              value={tipoIdentificacion}
              onChange={(e) => setTipoIdentificacion(e.target.value as IdentificationType)}
              className={inputClass}
            >
              {isDefaultCF ? (
                <option value="consumidor_final">Consumidor Final</option>
              ) : (
                IDENTIFICATION_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label htmlFor="cli-id" className={labelClass}>
              Número de ID *
            </label>
            <input
              id="cli-id"
              type="text"
              required
              disabled={isDefaultCF}
              maxLength={20}
              value={identificacion}
              onChange={(e) => setIdentificacion(e.target.value)}
              placeholder={
                tipoIdentificacion === 'ruc'
                  ? '1790000000001'
                  : tipoIdentificacion === 'cedula'
                    ? '1700000001'
                    : 'AB123456'
              }
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label htmlFor="cli-nombre" className={labelClass}>
            Nombre completo / Razón social *
          </label>
          <input
            id="cli-nombre"
            type="text"
            required
            autoFocus
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Ej. Ana Pérez"
            className={inputClass}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="cli-tel" className={labelClass}>
              Teléfono
            </label>
            <input
              id="cli-tel"
              type="text"
              maxLength={30}
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="cli-correo" className={labelClass}>
              Correo electrónico
            </label>
            <input
              id="cli-correo"
              type="email"
              maxLength={120}
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label htmlFor="cli-dir" className={labelClass}>
            Dirección
          </label>
          <input
            id="cli-dir"
            type="text"
            maxLength={255}
            value={direccion}
            onChange={(e) => setDireccion(e.target.value)}
            className={inputClass}
          />
        </div>

        {isEdit && !isDefaultCF && (
          <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={activo}
              onChange={(e) => setActivo(e.target.checked)}
              className="h-4 w-4 rounded accent-indigo-600"
            />
            <span>Cliente activo</span>
          </label>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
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
            {isEdit ? 'Guardar cambios' : 'Registrar cliente'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}