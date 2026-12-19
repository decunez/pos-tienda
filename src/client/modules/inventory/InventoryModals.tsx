import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { AlertCircle, History, Loader2, X } from 'lucide-react';
import {
  MOVEMENT_LABELS,
  UNIT_OPTIONS,
  type CategoryRow,
  type InventoryMovementRow,
  type ManualMovementType,
  type ProductRow,
} from '../../../shared/inventory';
import { ApiError, apiFetch } from '../../lib/api';

const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder:text-slate-500';
const labelClass = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300';

export function ModalShell({
  title,
  onClose,
  wide = false,
  children,
}: {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: ReactNode;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Cerrar ventana"
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs"
      />
      <div
        className={`relative max-h-[90dvh] w-full overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 ${
          wide ? 'max-w-2xl' : 'max-w-md'
        }`}
      >
        <div className="mb-5 flex items-center justify-between gap-2">
          <h3 className="truncate text-lg font-semibold tracking-tight">{title}</h3>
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

function ModalActions({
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

export function ProductModal({
  product,
  categories,
  currencySymbol,
  taxName,
  onClose,
  onSaved,
}: {
  product: ProductRow | null;
  categories: CategoryRow[];
  currencySymbol: string;
  taxName: string;
  onClose: () => void;
  onSaved: (saved: ProductRow, isNew: boolean) => void;
}) {
  const isEdit = product !== null;
  const [form, setForm] = useState({
    nombre: product?.nombre ?? '',
    categoriaId: product?.categoriaId ? String(product.categoriaId) : '',
    codigoBarras: product?.codigoBarras ?? '',
    sku: product?.sku ?? '',
    unidadMedida: product?.unidadMedida ?? 'unidad',
    precioCompra: product?.precioCompra !== null && product?.precioCompra !== undefined ? String(product.precioCompra) : '0',
    precioVenta: product ? String(product.precioVenta) : '',
    aplicaImpuesto: product?.aplicaImpuesto ?? true,
    stockInicial: '0',
    stockMinimo: product ? String(product.stockMinimo) : '5',
    descripcion: product?.descripcion ?? '',
    activo: product?.activo ?? true,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const compraNum = Number(form.precioCompra) || 0;
  const ventaNum = Number(form.precioVenta) || 0;
  const margin = ventaNum > 0 ? ((ventaNum - compraNum) / ventaNum) * 100 : null;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const base = {
        nombre: form.nombre,
        categoriaId: form.categoriaId ? Number(form.categoriaId) : null,
        codigoBarras: form.codigoBarras || null,
        sku: form.sku || null,
        unidadMedida: form.unidadMedida,
        precioCompra: Number(form.precioCompra || 0),
        precioVenta: Number(form.precioVenta || 0),
        aplicaImpuesto: form.aplicaImpuesto,
        stockMinimo: Number(form.stockMinimo || 0),
        descripcion: form.descripcion || null,
      };

      if (isEdit && product) {
        const res = await apiFetch<{ ok: true; product: ProductRow }>(
          `/api/inventory/products/${product.id}`,
          {
            method: 'PUT',
            body: JSON.stringify({ ...base, activo: form.activo }),
          }
        );
        onSaved(res.product, false);
      } else {
        const res = await apiFetch<{ ok: true; product: ProductRow }>(
          '/api/inventory/products',
          {
            method: 'POST',
            body: JSON.stringify({ ...base, stockInicial: Number(form.stockInicial || 0) }),
          }
        );
        onSaved(res.product, true);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar el producto');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell title={isEdit ? `Editar: ${product.nombre}` : 'Nuevo producto'} onClose={onClose} wide>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <ErrorBox message={error} />}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="p-nombre" className={labelClass}>
              Nombre del producto *
            </label>
            <input
              id="p-nombre"
              type="text"
              required
              autoFocus
              value={form.nombre}
              onChange={(e) => setForm({ ...form, nombre: e.target.value })}
              placeholder="Ej. Arroz Flor 1kg"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="p-cat" className={labelClass}>
              Categoría
            </label>
            <select
              id="p-cat"
              value={form.categoriaId}
              onChange={(e) => setForm({ ...form, categoriaId: e.target.value })}
              className={inputClass}
            >
              <option value="">Sin categoría</option>
              {categories
                .filter((c) => c.activo || String(c.id) === form.categoriaId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                    {!c.activo ? ' (inactiva)' : ''}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label htmlFor="p-unidad" className={labelClass}>
              Unidad de medida
            </label>
            <select
              id="p-unidad"
              value={form.unidadMedida}
              onChange={(e) => setForm({ ...form, unidadMedida: e.target.value })}
              className={inputClass}
            >
              {UNIT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="p-barcode" className={labelClass}>
              Código de barras
            </label>
            <input
              id="p-barcode"
              type="text"
              maxLength={64}
              value={form.codigoBarras}
              onChange={(e) => setForm({ ...form, codigoBarras: e.target.value })}
              placeholder="Ej. 7861000000001"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="p-sku" className={labelClass}>
              SKU / Código interno
            </label>
            <input
              id="p-sku"
              type="text"
              maxLength={64}
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
              placeholder="Ej. ARR-001"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="p-compra" className={labelClass}>
              Precio de compra ({currencySymbol}) *
            </label>
            <input
              id="p-compra"
              type="number"
              step="0.0001"
              min="0"
              required
              value={form.precioCompra}
              onChange={(e) => setForm({ ...form, precioCompra: e.target.value })}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="p-venta" className={labelClass}>
              Precio de venta ({currencySymbol}) *
            </label>
            <input
              id="p-venta"
              type="number"
              step="0.0001"
              min="0"
              required
              value={form.precioVenta}
              onChange={(e) => setForm({ ...form, precioVenta: e.target.value })}
              placeholder="0.00"
              className={inputClass}
            />
            {margin !== null && (
              <p
                className={`mt-1 text-xs font-medium ${
                  margin < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                Margen bruto estimado: {margin.toFixed(1)}% ({currencySymbol}
                {(ventaNum - compraNum).toFixed(2)} por {form.unidadMedida})
              </p>
            )}
          </div>

          {!isEdit && (
            <div>
              <label htmlFor="p-stock-ini" className={labelClass}>
                Stock inicial
              </label>
              <input
                id="p-stock-ini"
                type="number"
                step="0.001"
                min="0"
                value={form.stockInicial}
                onChange={(e) => setForm({ ...form, stockInicial: e.target.value })}
                className={inputClass}
              />
            </div>
          )}

          <div>
            <label htmlFor="p-stock-min" className={labelClass}>
              Stock mínimo (alerta)
            </label>
            <input
              id="p-stock-min"
              type="number"
              step="0.001"
              min="0"
              value={form.stockMinimo}
              onChange={(e) => setForm({ ...form, stockMinimo: e.target.value })}
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="p-desc" className={labelClass}>
              Descripción (opcional)
            </label>
            <input
              id="p-desc"
              type="text"
              maxLength={500}
              value={form.descripcion}
              onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
              className={inputClass}
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-700 sm:col-span-2 dark:text-slate-300">
            <input
              type="checkbox"
              checked={form.aplicaImpuesto}
              onChange={(e) => setForm({ ...form, aplicaImpuesto: e.target.checked })}
              className="h-4 w-4 rounded accent-indigo-600"
            />
            <span>Grava impuesto ({taxName})</span>
          </label>

          {isEdit && (
            <label className="flex items-center gap-2.5 text-sm text-slate-700 sm:col-span-2 dark:text-slate-300">
              <input
                type="checkbox"
                checked={form.activo}
                onChange={(e) => setForm({ ...form, activo: e.target.checked })}
                className="h-4 w-4 rounded accent-indigo-600"
              />
              <span>Producto activo (visible en Punto de Venta)</span>
            </label>
          )}
        </div>

        {isEdit && (
          <p className="rounded-xl bg-slate-50 px-3.5 py-2 text-xs text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
            El stock actual ({product.stockActual} {product.unidadMedida}) no se edita aquí para
            mantener el historial cuadrado. Usa el botón <strong>Ajustar stock</strong>.
          </p>
        )}

        <ModalActions
          onCancel={onClose}
          submitting={submitting}
          label={isEdit ? 'Guardar cambios' : 'Crear producto'}
        />
      </form>
    </ModalShell>
  );
}

export function StockMovementModal({
  product,
  currencySymbol,
  onClose,
  onMoved,
}: {
  product: ProductRow;
  currencySymbol: string;
  onClose: () => void;
  onMoved: (updated: ProductRow) => void;
}) {
  const [tipo, setTipo] = useState<ManualMovementType>('entrada');
  const [cantidad, setCantidad] = useState('');
  const [costoUnitario, setCostoUnitario] = useState(
    product.precioCompra !== null ? String(product.precioCompra) : ''
  );
  const [actualizarCostoCompra, setActualizarCostoCompra] = useState(false);
  const [nota, setNota] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const qtyNum = Number(cantidad) || 0;
  const isPositive = tipo === 'entrada' || tipo === 'ajuste_positivo';
  const projected = Number((isPositive ? product.stockActual + qtyNum : product.stockActual - qtyNum).toFixed(3));

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: true; product: ProductRow }>(
        `/api/inventory/products/${product.id}/movements`,
        {
          method: 'POST',
          body: JSON.stringify({
            tipo,
            cantidad: Number(cantidad),
            costoUnitario: tipo === 'entrada' && costoUnitario !== '' ? Number(costoUnitario) : null,
            actualizarCostoCompra: tipo === 'entrada' && actualizarCostoCompra,
            nota: nota || null,
          }),
        }
      );
      onMoved(res.product);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo registrar el movimiento');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell title={`Ajustar stock: ${product.nombre}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <ErrorBox message={error} />}

        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm dark:bg-slate-800/50">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Stock actual</p>
            <p className="font-semibold">
              {product.stockActual} {product.unidadMedida}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-500 dark:text-slate-400">Stock resultante</p>
            <p
              className={`font-semibold ${
                projected < 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-indigo-600 dark:text-indigo-400'
              }`}
            >
              {projected} {product.unidadMedida}
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="m-tipo" className={labelClass}>
            Tipo de movimiento *
          </label>
          <select
            id="m-tipo"
            value={tipo}
            onChange={(e) => setTipo(e.target.value as ManualMovementType)}
            className={inputClass}
          >
            <option value="entrada">Entrada de mercadería (+)</option>
            <option value="salida">Salida / merma (-)</option>
            <option value="ajuste_positivo">Ajuste de conteo positivo (+)</option>
            <option value="ajuste_negativo">Ajuste de conteo negativo (-)</option>
          </select>
        </div>

        <div>
          <label htmlFor="m-cant" className={labelClass}>
            Cantidad ({product.unidadMedida}) *
          </label>
          <input
            id="m-cant"
            type="number"
            step="0.001"
            min="0.001"
            required
            autoFocus
            value={cantidad}
            onChange={(e) => setCantidad(e.target.value)}
            placeholder="Ej. 10"
            className={inputClass}
          />
        </div>

        {tipo === 'entrada' && (
          <div className="space-y-2">
            <label htmlFor="m-costo" className={labelClass}>
              Costo unitario ({currencySymbol})
            </label>
            <input
              id="m-costo"
              type="number"
              step="0.0001"
              min="0"
              value={costoUnitario}
              onChange={(e) => setCostoUnitario(e.target.value)}
              className={inputClass}
            />
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={actualizarCostoCompra}
                onChange={(e) => setActualizarCostoCompra(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-indigo-600"
              />
              <span>Actualizar el precio de compra del producto con este costo</span>
            </label>
          </div>
        )}

        <div>
          <label htmlFor="m-nota" className={labelClass}>
            Motivo / nota
          </label>
          <input
            id="m-nota"
            type="text"
            maxLength={255}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder="Ej. Reposición, producto caducado, conteo físico"
            className={inputClass}
          />
        </div>

        <ModalActions onCancel={onClose} submitting={submitting} label="Registrar movimiento" />
      </form>
    </ModalShell>
  );
}

export function KardexModal({
  product,
  admin,
  currencySymbol,
  onClose,
}: {
  product: ProductRow;
  admin: boolean;
  currencySymbol: string;
  onClose: () => void;
}) {
  const [movements, setMovements] = useState<InventoryMovementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await apiFetch<{ ok: true; movements: InventoryMovementRow[] }>(
          `/api/inventory/products/${product.id}/movements`
        );
        if (active) setMovements(res.movements);
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Error al cargar el Kardex');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [product.id]);

  return (
    <ModalShell title={`Kardex: ${product.nombre}`} onClose={onClose} wide>
      <div className="mb-4 flex items-center justify-between rounded-xl bg-slate-50 px-4 py-2.5 text-sm dark:bg-slate-800/50">
        <span className="text-slate-600 dark:text-slate-300">
          Stock disponible: <strong>{product.stockActual}</strong> {product.unidadMedida}
        </span>
        <span className="text-xs text-slate-500 dark:text-slate-400">Últimos 100 movimientos</span>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-10 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-500" />
          Cargando historial...
        </div>
      ) : error ? (
        <ErrorBox message={error} />
      ) : movements.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
          <History className="mx-auto mb-2 h-6 w-6 opacity-50" />
          Aún no hay movimientos registrados para este producto.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Fecha</th>
                <th className="px-3 py-2.5">Tipo</th>
                <th className="px-3 py-2.5 text-right">Cant.</th>
                <th className="px-3 py-2.5 text-right">Saldo</th>
                {admin && <th className="px-3 py-2.5 text-right">Costo</th>}
                <th className="px-3 py-2.5">Usuario / Nota</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {movements.map((m) => {
                const isIn =
                  m.tipo === 'entrada' ||
                  m.tipo === 'ajuste_positivo' ||
                  m.tipo === 'anulacion_venta' ||
                  m.tipo === 'compra';
                return (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-500 dark:text-slate-400">
                      {m.creadoEn
                        ? new Date(m.creadoEn).toLocaleString('es-EC', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })
                        : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 font-medium ${
                          isIn
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                        }`}
                      >
                        {MOVEMENT_LABELS[m.tipo] ?? m.tipo}
                      </span>
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-2.5 text-right font-semibold ${
                        isIn
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {isIn ? '+' : '-'}
                      {m.cantidad}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right text-slate-600 dark:text-slate-300">
                      {m.stockAnterior} → <strong>{m.stockNuevo}</strong>
                    </td>
                    {admin && (
                      <td className="whitespace-nowrap px-3 py-2.5 text-right text-slate-500 dark:text-slate-400">
                        {m.costoUnitario !== null ? `${currencySymbol}${m.costoUnitario.toFixed(2)}` : '—'}
                      </td>
                    )}
                    <td className="px-3 py-2.5">
                      <p className="font-medium text-slate-700 dark:text-slate-200">
                        {m.usuarioNombre ?? 'Sistema'}
                      </p>
                      {m.nota && (
                        <p className="text-slate-500 dark:text-slate-400">{m.nota}</p>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </ModalShell>
  );
}

export function CategoryModal({
  category,
  onClose,
  onSaved,
}: {
  category: CategoryRow | null;
  onClose: () => void;
  onSaved: (saved: CategoryRow, isNew: boolean) => void;
}) {
  const isEdit = category !== null;
  const [nombre, setNombre] = useState(category?.nombre ?? '');
  const [descripcion, setDescripcion] = useState(category?.descripcion ?? '');
  const [activo, setActivo] = useState(category?.activo ?? true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (isEdit && category) {
        const res = await apiFetch<{ ok: true; category: CategoryRow }>(
          `/api/inventory/categories/${category.id}`,
          {
            method: 'PUT',
            body: JSON.stringify({ nombre, descripcion: descripcion || null, activo }),
          }
        );
        onSaved(res.category, false);
      } else {
        const res = await apiFetch<{ ok: true; category: CategoryRow }>(
          '/api/inventory/categories',
          {
            method: 'POST',
            body: JSON.stringify({ nombre, descripcion: descripcion || null }),
          }
        );
        onSaved(res.category, true);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo guardar la categoría');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell title={isEdit ? `Editar categoría` : 'Nueva categoría'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <ErrorBox message={error} />}
        <div>
          <label htmlFor="cat-nombre" className={labelClass}>
            Nombre *
          </label>
          <input
            id="cat-nombre"
            type="text"
            required
            autoFocus
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Ej. Bebidas, Abarrotes, Lácteos"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="cat-desc" className={labelClass}>
            Descripción (opcional)
          </label>
          <input
            id="cat-desc"
            type="text"
            maxLength={255}
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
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
            <span>Categoría activa</span>
          </label>
        )}
        <ModalActions
          onCancel={onClose}
          submitting={submitting}
          label={isEdit ? 'Guardar cambios' : 'Crear categoría'}
        />
      </form>
    </ModalShell>
  );
}