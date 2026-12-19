import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  FileText,
  Loader2,
  Printer,
  RotateCcw,
  Search,
  ShoppingCart,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type {
  BusinessFiscalInfo,
  InvoiceDetail,
  InvoiceListItem,
  InvoiceSummary,
} from '../../../shared/invoices';
import { PAYMENT_METHOD_LABELS, RECEIPT_TYPE_LABELS, round2 } from '../../../shared/pos';
import { ApiError, apiFetch, isAdmin } from '../../lib/api';
import { useAuth } from '../auth/AuthContext';
import { ModalShell } from '../inventory/InventoryModals';
import { InvoicePrintModal } from './InvoicePrintModal';

type InvoicesListResponse = {
  ok: true;
  invoices: InvoiceListItem[];
  summary: InvoiceSummary;
  business: BusinessFiscalInfo;
  isAdmin: boolean;
  adminOpenShiftId: number | null;
};

type InvoiceDetailResponse = {
  ok: true;
  invoice: InvoiceDetail;
  business: BusinessFiscalInfo;
  adminOpenShiftId: number | null;
};

const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder:text-slate-500';
const labelClass = 'mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300';

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' });
}

function fmtMoney(amount: number, symbol: string): string {
  return `${symbol}${amount.toFixed(2)}`;
}

function todayLocalIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function InvoicesPage() {
  const { user } = useAuth();
  const admin = user ? isAdmin(user) : false;

  const [invoices, setInvoices] = useState<InvoiceListItem[]>([]);
  const [summary, setSummary] = useState<InvoiceSummary>({
    cantidadCompletadas: 0,
    cantidadAnuladas: 0,
    totalCompletadas: 0,
    totalAnuladas: 0,
    totalImpuestos: 0,
  });
  const [business, setBusiness] = useState<BusinessFiscalInfo | null>(null);
  const [adminOpenShiftId, setAdminOpenShiftId] = useState<number | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [tipoFilter, setTipoFilter] = useState('');
  const [estadoFilter, setEstadoFilter] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingActionId, setLoadingActionId] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [printTarget, setPrintTarget] = useState<InvoiceDetail | null>(null);
  const [voidTarget, setVoidTarget] = useState<InvoiceDetail | null>(null);

  const symbol = business?.simboloMoneda ?? '$';

  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(searchInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadInvoices = useCallback(async () => {
    setRefreshing(true);
    try {
      const params = new URLSearchParams();
      params.set('tzOffset', String(new Date().getTimezoneOffset()));
      if (searchTerm) params.set('q', searchTerm);
      if (tipoFilter) params.set('tipo', tipoFilter);
      if (estadoFilter) params.set('estado', estadoFilter);
      if (desde) params.set('desde', desde);
      if (hasta) params.set('hasta', hasta);

      const res = await apiFetch<InvoicesListResponse>(`/api/invoices?${params.toString()}`);
      setInvoices(res.invoices);
      setSummary(res.summary);
      setBusiness(res.business);
      setAdminOpenShiftId(res.adminOpenShiftId);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Error al cargar comprobantes',
      });
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  }, [searchTerm, tipoFilter, estadoFilter, desde, hasta]);

  useEffect(() => {
    void loadInvoices();
  }, [loadInvoices]);

  async function openInvoice(id: number, action: 'print' | 'void') {
    setLoadingActionId(id);
    setBanner(null);
    try {
      const res = await apiFetch<InvoiceDetailResponse>(`/api/invoices/${id}`);
      setBusiness(res.business);
      setAdminOpenShiftId(res.adminOpenShiftId);
      if (action === 'print') {
        setPrintTarget(res.invoice);
      } else {
        setVoidTarget(res.invoice);
      }
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'No se pudo cargar el comprobante',
      });
    } finally {
      setLoadingActionId(null);
    }
  }

  function clearFilters() {
    setSearchInput('');
    setSearchTerm('');
    setTipoFilter('');
    setEstadoFilter('');
    setDesde('');
    setHasta('');
  }

  const hasFilters = Boolean(searchTerm || tipoFilter || estadoFilter || desde || hasta);

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Facturación y Comprobantes</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {admin
              ? 'Historial completo de la sucursal, reimpresión térmica/A4 y anulaciones.'
              : 'Consulta y reimprime tus tickets y facturas emitidas.'}
          </p>
        </div>

        <Link
          to="/pos"
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
        >
          <ShoppingCart className="h-4 w-4" />
          <span>Ir al POS</span>
        </Link>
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

      {/* Resumen KPI */}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Válidos
          </p>
          <p className="mt-1.5 text-xl font-semibold">{summary.cantidadCompletadas}</p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Comprobantes completados
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Total facturado
          </p>
          <p className="mt-1.5 text-xl font-semibold text-indigo-600 dark:text-indigo-400">
            {fmtMoney(summary.totalCompletadas, symbol)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Según filtros activos
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Impuestos
          </p>
          <p className="mt-1.5 text-xl font-semibold">
            {fmtMoney(summary.totalImpuestos, symbol)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            De ventas válidas
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Anulados
          </p>
          <p className="mt-1.5 text-xl font-semibold text-rose-600 dark:text-rose-400">
            {summary.cantidadAnuladas}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {fmtMoney(summary.totalAnuladas, symbol)} reversados
          </p>
        </div>
      </section>

      {/* Filtros */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Nro. comprobante, cliente o cédula/RUC..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-10 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white"
            />
          </div>

          <div className="md:col-span-2">
            <select
              value={tipoFilter}
              onChange={(e) => setTipoFilter(e.target.value)}
              className={inputClass}
              aria-label="Tipo de comprobante"
            >
              <option value="">Todos los tipos</option>
              <option value="ticket">Ticket / Nota</option>
              <option value="factura">Factura</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={estadoFilter}
              onChange={(e) => setEstadoFilter(e.target.value)}
              className={inputClass}
              aria-label="Estado"
            >
              <option value="">Todos los estados</option>
              <option value="completada">Completadas</option>
              <option value="anulada">Anuladas</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <input
              type="date"
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
              className={inputClass}
              aria-label="Fecha desde"
              title="Desde"
            />
          </div>

          <div className="md:col-span-2">
            <input
              type="date"
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
              className={inputClass}
              aria-label="Fecha hasta"
              title="Hasta"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const today = todayLocalIso();
                setDesde(today);
                setHasta(today);
              }}
              className="rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Hoy
            </button>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3 w-3" />
                Limpiar filtros
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
            {refreshing && <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />}
            <span>Mostrando {invoices.length} (máx. 100 recientes)</span>
          </div>
        </div>
      </section>

      {/* Tabla / Tarjetas */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-500" />
            Cargando comprobantes...
          </div>
        ) : invoices.length === 0 ? (
          <div className="py-16 text-center">
            <FileText className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
              No se encontraron comprobantes
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {hasFilters
                ? 'Prueba quitando o ajustando los filtros.'
                : 'Las ventas cobradas en el Punto de Venta aparecerán aquí.'}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3.5">Comprobante</th>
                    <th className="px-4 py-3.5">Cliente</th>
                    <th className="px-4 py-3.5">Pagos</th>
                    <th className="px-4 py-3.5 text-right">Total</th>
                    <th className="px-4 py-3.5">Estado</th>
                    <th className="px-5 py-3.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {invoices.map((inv) => {
                    const busy = loadingActionId === inv.id;
                    return (
                      <tr
                        key={inv.id}
                        className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/30 ${
                          inv.estado === 'anulada' ? 'opacity-70' : ''
                        }`}
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                              {inv.numeroComprobante}
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {RECEIPT_TYPE_LABELS[inv.tipoComprobante]}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {fmtDate(inv.creadoEn)} · {inv.usuarioNombre} · Turno #{inv.cajaTurnoId}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="truncate font-medium text-slate-900 dark:text-white">
                            {inv.clienteNombre}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {inv.clienteIdentificacion} · {inv.itemsCount} ítem(s)
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap gap-1">
                            {inv.metodosPago.map((m) => (
                              <span
                                key={m}
                                className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                              >
                                {PAYMENT_METHOD_LABELS[m]}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right font-semibold">
                          <span className={inv.estado === 'anulada' ? 'line-through' : ''}>
                            {fmtMoney(inv.total, symbol)}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              inv.estado === 'completada'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            }`}
                          >
                            {inv.estado === 'completada' ? 'Completada' : 'Anulada'}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void openInvoice(inv.id, 'print')}
                              title="Ver e imprimir comprobante"
                              className="rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              {busy ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Printer className="h-4 w-4" />
                              )}
                            </button>
                            {admin && inv.estado === 'completada' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void openInvoice(inv.id, 'void')}
                                title="Anular comprobante"
                                className="rounded-lg border border-rose-200 p-2 text-rose-600 transition hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40"
                              >
                                <Ban className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-slate-200 md:hidden dark:divide-slate-800">
              {invoices.map((inv) => {
                const busy = loadingActionId === inv.id;
                return (
                  <div
                    key={inv.id}
                    className={`space-y-2 p-4 ${inv.estado === 'anulada' ? 'opacity-70' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-semibold">
                          {inv.numeroComprobante}{' '}
                          <span className="font-sans text-[10px] text-slate-500">
                            · {RECEIPT_TYPE_LABELS[inv.tipoComprobante]}
                          </span>
                        </p>
                        <p className="text-sm font-medium">{inv.clienteNombre}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {fmtDate(inv.creadoEn)} · {inv.usuarioNombre}
                        </p>
                      </div>
                      <div className="text-right">
                        <p
                          className={`text-sm font-bold ${
                            inv.estado === 'anulada' ? 'line-through' : ''
                          }`}
                        >
                          {fmtMoney(inv.total, symbol)}
                        </p>
                        <span
                          className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            inv.estado === 'completada'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                          }`}
                        >
                          {inv.estado === 'completada' ? 'Completada' : 'Anulada'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex flex-wrap gap-1">
                        {inv.metodosPago.map((m) => (
                          <span
                            key={m}
                            className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                          >
                            {PAYMENT_METHOD_LABELS[m]}
                          </span>
                        ))}
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void openInvoice(inv.id, 'print')}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                        >
                          Imprimir
                        </button>
                        {admin && inv.estado === 'completada' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void openInvoice(inv.id, 'void')}
                            className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-600 dark:border-rose-900/60 dark:text-rose-400"
                          >
                            Anular
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Modal de vista previa e impresión */}
      {printTarget && business && (
        <InvoicePrintModal
          invoice={printTarget}
          business={business}
          canVoid={admin}
          onClose={() => setPrintTarget(null)}
          onRequestVoid={(inv) => {
            setPrintTarget(null);
            setVoidTarget(inv);
          }}
        />
      )}

      {/* Modal de anulación */}
      {voidTarget && (
        <VoidInvoiceModal
          invoice={voidTarget}
          currencySymbol={symbol}
          adminOpenShiftId={adminOpenShiftId}
          onClose={() => setVoidTarget(null)}
          onVoided={(updated, egresoTurnoId, turnoEstabaCerrado) => {
            setVoidTarget(null);
            setBanner({
              type: 'ok',
              text: egresoTurnoId
                ? `Comprobante ${updated.numeroComprobante} anulado, stock restaurado y egreso registrado en turno #${egresoTurnoId}.`
                : turnoEstabaCerrado
                  ? `Comprobante ${updated.numeroComprobante} anulado y stock restaurado. El turno #${updated.cajaTurnoId} ya estaba cerrado (arqueo histórico preservado).`
                  : `Comprobante ${updated.numeroComprobante} anulado, stock restaurado y caja #${updated.cajaTurnoId} actualizada.`,
            });
            void loadInvoices();
          }}
        />
      )}
    </div>
  );
}

function VoidInvoiceModal({
  invoice,
  currencySymbol,
  adminOpenShiftId,
  onClose,
  onVoided,
}: {
  invoice: InvoiceDetail;
  currencySymbol: string;
  adminOpenShiftId: number | null;
  onClose: () => void;
  onVoided: (
    updated: InvoiceDetail,
    egresoTurnoId: number | null,
    turnoEstabaCerrado: boolean
  ) => void;
}) {
  const [motivo, setMotivo] = useState('');
  const [registrarEgreso, setRegistrarEgreso] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cashNet = useMemo(
    () =>
      round2(
        invoice.pagos
          .filter((p) => p.metodo === 'efectivo')
          .reduce((acc, p) => acc + p.monto, 0)
      ),
    [invoice.pagos]
  );

  const shiftClosed = invoice.turnoEstado === 'cerrada';

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        ok: true;
        invoice: InvoiceDetail;
        turnoEstabaCerrado: boolean;
        egresoRegistradoEnTurnoId: number | null;
      }>(`/api/invoices/${invoice.id}/void`, {
        method: 'POST',
        body: JSON.stringify({
          motivo,
          registrarEgresoEnCajaActual: shiftClosed && cashNet > 0 ? registrarEgreso : false,
        }),
      });
      onVoided(res.invoice, res.egresoRegistradoEnTurnoId, res.turnoEstabaCerrado);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo anular el comprobante');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell title={`Anular ${invoice.numeroComprobante}`} onClose={onClose}>
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="font-semibold">
            Esta acción es irreversible y aplicará lo siguiente:
          </p>
          <ul className="list-disc space-y-0.5 pl-4">
            <li>
              El comprobante de <strong>{fmtMoney(invoice.total, currencySymbol)}</strong>{' '}
              ({invoice.clienteNombre}) quedará marcado como <strong>Anulado</strong>.
            </li>
            <li>
              El stock de los productos vendidos (excepto servicios) regresará a{' '}
              <strong>Inventario</strong> y se registrará en el Kardex.
            </li>
            {shiftClosed ? (
              <li>
                El turno original <strong>#{invoice.cajaTurnoId} ya está cerrado</strong>: su
                arqueo histórico no se modificará.
              </li>
            ) : (
              <li>
                Se descontará automáticamente de los totales del turno abierto{' '}
                <strong>#{invoice.cajaTurnoId}</strong>.
              </li>
            )}
          </ul>
        </div>

        {shiftClosed && cashNet > 0 && (
          adminOpenShiftId ? (
            <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={registrarEgreso}
                onChange={(e) => setRegistrarEgreso(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-rose-600"
              />
              <span>
                Registrar devolución en efectivo de{' '}
                <strong>{fmtMoney(cashNet, currencySymbol)}</strong> como{' '}
                <strong>egreso</strong> en mi turno abierto (#{adminOpenShiftId}).
              </span>
            </label>
          ) : (
            <p className="rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-400">
              Esta venta incluyó {fmtMoney(cashNet, currencySymbol)} en efectivo. No tienes un
              turno abierto ahora; si devolviste el dinero desde gaveta, regístralo como egreso
              cuando abras caja.
            </p>
          )
        )}

        <div>
          <label htmlFor="void-motivo" className={labelClass}>
            Motivo de la anulación *
          </label>
          <textarea
            id="void-motivo"
            required
            minLength={3}
            maxLength={255}
            rows={3}
            autoFocus
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Ej. Error en cantidad digitada / devolución solicitada por el cliente"
            className={inputClass}
          />
        </div>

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
            disabled={submitting || motivo.trim().length < 3}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Confirmar anulación
          </button>
        </div>
      </form>
    </ModalShell>
  );
}