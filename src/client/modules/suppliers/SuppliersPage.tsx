import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Search,
  Truck,
} from 'lucide-react';
import type { SupplierRow } from '../../../shared/directory';
import { ApiError, apiFetch } from '../../lib/api';
import { ModalShell } from '../inventory/InventoryModals';

const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder:text-slate-500';
const labelClass = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300';

export function SuppliersPage() {
  const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SupplierRow | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(searchInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadSuppliers = useCallback(async () => {
    setRefreshing(true);
    try {
      const params = new URLSearchParams();
      if (searchTerm) params.set('q', searchTerm);
      if (showInactive) params.set('incluirInactivos', '1');
      const qs = params.toString();
      const res = await apiFetch<{ ok: true; suppliers: SupplierRow[] }>(
        `/api/suppliers${qs ? `?${qs}` : ''}`
      );
      setSuppliers(res.suppliers);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Error al cargar proveedores',
      });
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  }, [searchTerm, showInactive]);

  useEffect(() => {
    void loadSuppliers();
  }, [loadSuppliers]);

  function openNew() {
    setEditing(null);
    setModalOpen(true);
  }

  function openEdit(supplier: SupplierRow) {
    setEditing(supplier);
    setModalOpen(true);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Proveedores</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Directorio de distribuidores y contactos para compras y reposición de mercadería.
          </p>
        </div>

        <button
          type="button"
          onClick={openNew}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          <span>Nuevo proveedor</span>
        </button>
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
            placeholder="Buscar por nombre comercial, RUC, contacto o correo..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3.5 pl-10 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white"
          />
        </div>

        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="h-4 w-4 rounded accent-indigo-600"
            />
            <span>Inactivos</span>
          </label>
          {refreshing && <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-500" />
            Cargando proveedores...
          </div>
        ) : suppliers.length === 0 ? (
          <div className="py-16 text-center">
            <Truck className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
              Aún no hay proveedores registrados
            </p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3.5">Proveedor / RUC</th>
                    <th className="px-4 py-3.5">Contacto</th>
                    <th className="px-4 py-3.5">Teléfono / Correo</th>
                    <th className="px-4 py-3.5">Dirección</th>
                    <th className="px-5 py-3.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {suppliers.map((s) => (
                    <tr
                      key={s.id}
                      className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/30 ${
                        !s.activo ? 'opacity-60' : ''
                      }`}
                    >
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-slate-900 dark:text-white">
                          {s.nombreComercial}
                          {!s.activo && (
                            <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                              Inactivo
                            </span>
                          )}
                        </p>
                        <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {s.ruc || 'Sin RUC'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">
                        {s.contacto || '—'}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                        {s.telefono && <p>{s.telefono}</p>}
                        {s.correo && (
                          <p className="text-slate-500 dark:text-slate-400">{s.correo}</p>
                        )}
                        {!s.telefono && !s.correo && '—'}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3.5 text-xs text-slate-500 dark:text-slate-400">
                        {s.direccion || '—'}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          title="Editar proveedor"
                          className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-slate-200 md:hidden dark:divide-slate-800">
              {suppliers.map((s) => (
                <div key={s.id} className={`space-y-2 p-4 ${!s.activo ? 'opacity-60' : ''}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{s.nombreComercial}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {s.ruc || 'Sin RUC'}
                        {s.contacto ? ` · ${s.contacto}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEdit(s)}
                      aria-label="Editar proveedor"
                      className="rounded-lg border border-slate-200 p-2 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    {s.telefono && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-3 w-3" /> {s.telefono}
                      </span>
                    )}
                    {s.correo && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="h-3 w-3" /> {s.correo}
                      </span>
                    )}
                    {s.direccion && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" /> {s.direccion}
                      </span>
                    )}
                    {!s.telefono && !s.correo && !s.direccion && (
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="h-3 w-3" /> Sin datos de contacto
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {modalOpen && (
        <SupplierModal
          supplier={editing}
          onClose={() => setModalOpen(false)}
          onSaved={(saved, isNew) => {
            setModalOpen(false);
            setBanner({
              type: 'ok',
              text: isNew
                ? `Proveedor "${saved.nombreComercial}" registrado.`
                : `Proveedor "${saved.nombreComercial}" actualizado.`,
            });
            void loadSuppliers();
          }}
        />
      )}
    </div>
  );
}

function SupplierModal({
  supplier,
  onClose,
  onSaved,
}: {
  supplier: SupplierRow | null;
  onClose: () => void;
  onSaved: (saved: SupplierRow, isNew: boolean) => void;
}) {
  const isEdit = supplier !== null;
  const [nombreComercial, setNombreComercial] = useState(supplier?.nombreComercial ?? '');
  const [ruc, setRuc] = useState(supplier?.ruc ?? '');
  const [contacto, setContacto] = useState(supplier?.contacto ?? '');
  const [telefono, setTelefono] = useState(supplier?.telefono ?? '');
  const [correo, setCorreo] = useState(supplier?.correo ?? '');
  const [direccion, setDireccion] = useState(supplier?.direccion ?? '');
  const [activo, setActivo] = useState(supplier?.activo ?? true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const payload = {
        nombreComercial,
        ruc: ruc || null,
        contacto: contacto || null,
        telefono: telefono || null,
        correo: correo || null,
        direccion: direccion || null,
      };
      if (isEdit && supplier) {
        const res = await apiFetch<{ ok: true; supplier: SupplierRow }>(
          `/api/suppliers/${supplier.id}`,
          {
            method: 'PUT',
            body: JSON.stringify({ ...payload, activo }),
          }
        );
        onSaved(res.supplier, false);
      } else {
        const res = await apiFetch<{ ok: true; supplier: SupplierRow }>('/api/suppliers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onSaved(res.supplier, true);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar el proveedor');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell title={isEdit ? 'Editar proveedor' : 'Nuevo proveedor'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label htmlFor="sup-nombre" className={labelClass}>
            Nombre comercial *
          </label>
          <input
            id="sup-nombre"
            type="text"
            required
            autoFocus
            value={nombreComercial}
            onChange={(e) => setNombreComercial(e.target.value)}
            placeholder="Ej. Distribuidora El Valle"
            className={inputClass}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="sup-ruc" className={labelClass}>
              RUC / ID fiscal
            </label>
            <input
              id="sup-ruc"
              type="text"
              maxLength={20}
              value={ruc}
              onChange={(e) => setRuc(e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="sup-contacto" className={labelClass}>
              Persona de contacto
            </label>
            <input
              id="sup-contacto"
              type="text"
              maxLength={120}
              value={contacto}
              onChange={(e) => setContacto(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="sup-tel" className={labelClass}>
              Teléfono
            </label>
            <input
              id="sup-tel"
              type="text"
              maxLength={30}
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="sup-correo" className={labelClass}>
              Correo electrónico
            </label>
            <input
              id="sup-correo"
              type="email"
              maxLength={120}
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label htmlFor="sup-dir" className={labelClass}>
            Dirección
          </label>
          <input
            id="sup-dir"
            type="text"
            maxLength={255}
            value={direccion}
            onChange={(e) => setDireccion(e.target.value)}
            className={inputClass}
          />
        </div>

        {isEdit && (
          <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={activo}
              onChange={(e) => setActivo(e.target.checked)}
              className="h-4 w-4 rounded accent-indigo-600"
            />
            <span>Proveedor activo</span>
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
            {isEdit ? 'Guardar cambios' : 'Registrar proveedor'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}