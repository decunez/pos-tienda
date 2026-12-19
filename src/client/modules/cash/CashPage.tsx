import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Plus,
  ShoppingCart,
  Unlock,
  Wallet,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type {
  CashShiftDetail,
  CashShiftRow,
  CurrentCashResponse,
} from '../../../shared/cash';
import { ApiError, apiFetch, isAdmin } from '../../lib/api';
import { useAuth } from '../auth/AuthContext';
import { ModalShell } from '../inventory/InventoryModals';

const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder:text-slate-500';
const labelClass = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300';

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' });
}

function fmtMoney(amount: number | null, symbol: string): string {
  if (amount === null) return 'Oculto';
  return `${symbol}${amount.toFixed(2)}`;
}

export function CashPage() {
  const { user } = useAuth();
  const admin = user ? isAdmin(user) : false;

  const [currentShift, setCurrentShift] = useState<CashShiftDetail | null>(null);
  const [shifts, setShifts] = useState<CashShiftRow[]>([]);
  const [arqueoCiego, setArqueoCiego] = useState(false);
  const [currencySymbol, setCurrencySymbol] = useState('$');
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [openModal, setOpenModal] = useState(false);
  const [movementModal, setMovementModal] = useState<'ingreso' | 'egreso' | null>(null);
  const [closeModal, setCloseModal] = useState(false);
  const [detailShift, setDetailShift] = useState<CashShiftDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [curRes, listRes] = await Promise.all([
        apiFetch<CurrentCashResponse>('/api/cash/current'),
        apiFetch<{ ok: true; shifts: CashShiftRow[]; simboloMoneda: string }>(
          '/api/cash/shifts'
        ),
      ]);
      setCurrentShift(curRes.shift);
      setArqueoCiego(curRes.arqueoCiego);
      setCurrencySymbol(curRes.simboloMoneda);
      setShifts(listRes.shifts);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Error al cargar Control de Caja',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function openShiftDetail(shiftId: number) {
    setLoadingDetail(true);
    try {
      const res = await apiFetch<{ ok: true; shift: CashShiftDetail }>(
        `/api/cash/shifts/${shiftId}`
      );
      setDetailShift(res.shift);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'No se pudo cargar el detalle del turno',
      });
    } finally {
      setLoadingDetail(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-sm text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-500" />
        Cargando estado de caja...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Control de Caja</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {admin
              ? 'Gestiona tu turno actual y audita los cierres de todos los usuarios.'
              : 'Abre tu turno para operar el Punto de Venta y registra movimientos o cierre.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {currentShift ? (
            <>
              <button
                type="button"
                onClick={() => setMovementModal('ingreso')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-medium text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                <ArrowUpCircle className="h-4 w-4" />
                Ingreso
              </button>
              <button
                type="button"
                onClick={() => setMovementModal('egreso')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-sm font-medium text-amber-800 transition hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
              >
                <ArrowDownCircle className="h-4 w-4" />
                Egreso
              </button>
              <button
                type="button"
                onClick={() => setCloseModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-700"
              >
                <Lock className="h-4 w-4" />
                Cerrar caja
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setOpenModal(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
            >
              <Unlock className="h-4 w-4" />
              Abrir turno de caja
            </button>
          )}
        </div>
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

      {/* Estado actual */}
      {!currentShift ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900 sm:p-10">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <Wallet className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-lg font-semibold">No tienes un turno de caja abierto</h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
            Registra el efectivo inicial en gaveta para empezar a registrar ventas y
            movimientos menores.
            {arqueoCiego && !admin && ' Este negocio opera con arqueo ciego al cerrar.'}
          </p>
          <button
            type="button"
            onClick={() => setOpenModal(true)}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Abrir caja ahora
          </button>
        </section>
      ) : (
        <div className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  Turno #{currentShift.id} abierto
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <Clock className="h-3.5 w-3.5" />
                  Desde {fmtDate(currentShift.aperturaEn)}
                </span>
              </div>

              <Link
                to="/pos"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                <ShoppingCart className="h-4 w-4" />
                Ir al Punto de Venta
              </Link>
            </div>

            {currentShift.resumenOculto && (
              <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                <EyeOff className="h-4 w-4 shrink-0" />
                <span>
                  Arqueo ciego activado: los totales esperados se ocultan hasta la revisión
                  del Administrador.
                </span>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <SummaryCard
                label="Fondo inicial"
                value={fmtMoney(currentShift.montoInicial, currencySymbol)}
                hint={currentShift.notaApertura || 'Efectivo de apertura'}
              />
              <SummaryCard
                label="Ventas en efectivo"
                value={fmtMoney(currentShift.totalEfectivoVentas, currencySymbol)}
                hint={
                  currentShift.resumenOculto
                    ? 'Protegido por arqueo ciego'
                    : `${currentShift.cantidadVentas ?? 0} venta(s) · Otros: ${fmtMoney(
                        currentShift.totalOtrosVentas,
                        currencySymbol
                      )}`
                }
              />
              <SummaryCard
                label="Ingresos / Egresos"
                value={
                  currentShift.resumenOculto
                    ? 'Oculto'
                    : `+${fmtMoney(currentShift.totalIngresos, currencySymbol)} / -${fmtMoney(
                        currentShift.totalEgresos,
                        currencySymbol
                      )}`
                }
                hint={`${currentShift.movements.length} movimiento(s) manual(es)`}
              />
              <SummaryCard
                label="Esperado en gaveta"
                value={fmtMoney(currentShift.montoEsperado, currencySymbol)}
                hint={
                  currentShift.resumenOculto
                    ? 'Ingresa el conteo físico al cerrar'
                    : 'Inicial + efectivo + ing. - egr.'
                }
                highlight={!currentShift.resumenOculto}
              />
            </div>
          </section>

          {/* Movimientos del turno actual */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
              <h3 className="text-sm font-semibold">Movimientos manuales del turno</h3>
            </div>
            {currentShift.movements.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No has registrado ingresos ni egresos manuales en este turno.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {currentShift.movements.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 px-5 py-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900 dark:text-white">
                        {m.concepto}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {fmtDate(m.creadoEn)} · {m.usuarioNombre}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-semibold ${
                        m.tipo === 'ingreso'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {m.tipo === 'ingreso' ? '+' : '-'}
                      {currencySymbol}
                      {m.monto.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Historial de turnos */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="text-sm font-semibold">
            {admin ? 'Historial de turnos de la sucursal' : 'Mis turnos recientes'}
          </h3>
          {loadingDetail && <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />}
        </div>

        {shifts.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            Aún no hay turnos registrados.
          </p>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3">Turno / Usuario</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Inicial</th>
                    <th className="px-4 py-3 text-right">Esperado</th>
                    <th className="px-4 py-3 text-right">Contado</th>
                    <th className="px-4 py-3 text-right">Diferencia</th>
                    <th className="px-5 py-3 text-right">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {shifts.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-5 py-3">
                        <p className="font-medium">
                          #{s.id} · {s.usuarioNombre}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {fmtDate(s.aperturaEn)}
                          {s.cierreEn ? ` → ${fmtDate(s.cierreEn)}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            s.estado === 'abierta'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {s.estado === 'abierta' ? 'Abierta' : 'Cerrada'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {fmtMoney(s.montoInicial, currencySymbol)}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-500 dark:text-slate-400">
                        {fmtMoney(s.montoEsperado, currencySymbol)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium">
                        {s.montoCierre !== null ? fmtMoney(s.montoCierre, currencySymbol) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <DiffBadge diff={s.diferenciaEfectivo} hidden={s.resumenOculto} symbol={currencySymbol} />
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void openShiftDetail(s.id)}
                          className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                          title="Ver detalle del turno"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-slate-200 md:hidden dark:divide-slate-800">
              {shifts.map((s) => (
                <div key={s.id} className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">
                        #{s.id} · {s.usuarioNombre}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {fmtDate(s.aperturaEn)}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        s.estado === 'abierta'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {s.estado === 'abierta' ? 'Abierta' : 'Cerrada'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      Ini: {fmtMoney(s.montoInicial, currencySymbol)} · Contado:{' '}
                      {s.montoCierre !== null ? fmtMoney(s.montoCierre, currencySymbol) : '—'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void openShiftDetail(s.id)}
                      className="font-medium text-indigo-600 dark:text-indigo-400"
                    >
                      Ver detalle
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Modales */}
      {openModal && (
        <OpenShiftModal
          currencySymbol={currencySymbol}
          onClose={() => setOpenModal(false)}
          onOpened={(shift) => {
            setOpenModal(false);
            setCurrentShift(shift);
            setBanner({ type: 'ok', text: `Turno #${shift.id} abierto correctamente.` });
            void loadData();
          }}
        />
      )}

      {movementModal && currentShift && (
        <MovementModal
          shiftId={currentShift.id}
          initialType={movementModal}
          currencySymbol={currencySymbol}
          onClose={() => setMovementModal(null)}
          onSaved={(updated, tipo) => {
            setMovementModal(null);
            setCurrentShift(updated);
            setBanner({
              type: 'ok',
              text:
                tipo === 'ingreso'
                  ? 'Ingreso de efectivo registrado.'
                  : 'Egreso de efectivo registrado.',
            });
            void loadData();
          }}
        />
      )}

      {closeModal && currentShift && (
        <CloseShiftModal
          shift={currentShift}
          currencySymbol={currencySymbol}
          onClose={() => setCloseModal(false)}
          onClosed={(closed) => {
            setCloseModal(false);
            setCurrentShift(null);
            setBanner({
              type: 'ok',
              text: closed.resumenOculto
                ? `Turno #${closed.id} cerrado. El Administrador revisará el cuadre.`
                : `Turno #${closed.id} cerrado. Diferencia: ${fmtMoney(
                    closed.diferenciaEfectivo,
                    currencySymbol
                  )}.`,
            });
            void loadData();
          }}
        />
      )}

      {detailShift && (
        <ShiftDetailModal
          shift={detailShift}
          currencySymbol={currencySymbol}
          onClose={() => setDetailShift(null)}
        />
      )}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  hint,
  highlight = false,
}: {
  label: string;
  value: string;
  hint: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border p-4 ${
        highlight
          ? 'border-indigo-200 bg-indigo-50/70 dark:border-indigo-900 dark:bg-indigo-950/40'
          : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/40'
      }`}
    >
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {label}
      </p>
      <p className="mt-1.5 text-xl font-semibold tracking-tight">{value}</p>
      <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">{hint}</p>
    </div>
  );
}

function DiffBadge({
  diff,
  hidden,
  symbol,
}: {
  diff: number | null;
  hidden: boolean;
  symbol: string;
}) {
  if (hidden) return <span className="text-xs text-slate-400">Oculto</span>;
  if (diff === null) return <span className="text-xs text-slate-400">—</span>;
  if (Math.abs(diff) < 0.005) {
    return (
      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
        Cuadrada
      </span>
    );
  }
  const positive = diff > 0;
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
        positive
          ? 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
          : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
      }`}
    >
      {positive ? `+${symbol}${diff.toFixed(2)}` : `-${symbol}${Math.abs(diff).toFixed(2)}`}
    </span>
  );
}

function OpenShiftModal({
  currencySymbol,
  onClose,
  onOpened,
}: {
  currencySymbol: string;
  onClose: () => void;
  onOpened: (shift: CashShiftDetail) => void;
}) {
  const [montoInicial, setMontoInicial] = useState('0');
  const [notaApertura, setNotaApertura] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: true; shift: CashShiftDetail }>('/api/cash/open', {
        method: 'POST',
        body: JSON.stringify({
          montoInicial: Number(montoInicial || 0),
          notaApertura: notaApertura || null,
        }),
      });
      onOpened(res.shift);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo abrir la caja');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell title="Abrir turno de caja" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <div>
          <label htmlFor="open-monto" className={labelClass}>
            Fondo inicial en efectivo ({currencySymbol}) *
          </label>
          <input
            id="open-monto"
            type="number"
            step="0.01"
            min="0"
            required
            autoFocus
            value={montoInicial}
            onChange={(e) => setMontoInicial(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="open-nota" className={labelClass}>
            Observación (opcional)
          </label>
          <input
            id="open-nota"
            type="text"
            maxLength={255}
            value={notaApertura}
            onChange={(e) => setNotaApertura(e.target.value)}
            placeholder="Ej. Suelto en monedas y billetes pequeños"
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
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Abrir caja
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function MovementModal({
  shiftId,
  initialType,
  currencySymbol,
  onClose,
  onSaved,
}: {
  shiftId: number;
  initialType: 'ingreso' | 'egreso';
  currencySymbol: string;
  onClose: () => void;
  onSaved: (shift: CashShiftDetail, tipo: 'ingreso' | 'egreso') => void;
}) {
  const [tipo, setTipo] = useState<'ingreso' | 'egreso'>(initialType);
  const [monto, setMonto] = useState('');
  const [concepto, setConcepto] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: true; shift: CashShiftDetail }>(
        `/api/cash/${shiftId}/movements`,
        {
          method: 'POST',
          body: JSON.stringify({ tipo, monto: Number(monto), concepto }),
        }
      );
      onSaved(res.shift, tipo);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo registrar el movimiento');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title={tipo === 'ingreso' ? 'Registrar ingreso de efectivo' : 'Registrar egreso de efectivo'}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setTipo('ingreso')}
            className={`rounded-xl border px-3 py-2 text-sm font-medium transition ${
              tipo === 'ingreso'
                ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            Ingreso (+)
          </button>
          <button
            type="button"
            onClick={() => setTipo('egreso')}
            className={`rounded-xl border px-3 py-2 text-sm font-medium transition ${
              tipo === 'egreso'
                ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            Egreso (-)
          </button>
        </div>
        <div>
          <label htmlFor="mov-monto" className={labelClass}>
            Monto ({currencySymbol}) *
          </label>
          <input
            id="mov-monto"
            type="number"
            step="0.01"
            min="0.01"
            required
            autoFocus
            value={monto}
            onChange={(e) => setMonto(e.target.value)}
            placeholder="0.00"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="mov-concepto" className={labelClass}>
            Concepto / motivo *
          </label>
          <input
            id="mov-concepto"
            type="text"
            required
            maxLength={180}
            value={concepto}
            onChange={(e) => setConcepto(e.target.value)}
            placeholder={
              tipo === 'ingreso' ? 'Ej. Reposición de cambio' : 'Ej. Pago de fundas / flete'
            }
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
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Guardar movimiento
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function CloseShiftModal({
  shift,
  currencySymbol,
  onClose,
  onClosed,
}: {
  shift: CashShiftDetail;
  currencySymbol: string;
  onClose: () => void;
  onClosed: (closed: CashShiftDetail) => void;
}) {
  const [montoCierre, setMontoCierre] = useState(
    shift.resumenOculto || shift.montoEsperado === null
      ? ''
      : shift.montoEsperado.toFixed(2)
  );
  const [notaCierre, setNotaCierre] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const contadoNum = montoCierre !== '' ? Number(montoCierre) : null;
  const diff =
    !shift.resumenOculto && shift.montoEsperado !== null && contadoNum !== null
      ? contadoNum - shift.montoEsperado
      : null;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: true; shift: CashShiftDetail }>(
        `/api/cash/${shift.id}/close`,
        {
          method: 'POST',
          body: JSON.stringify({
            montoCierre: Number(montoCierre),
            notaCierre: notaCierre || null,
          }),
        }
      );
      onClosed(res.shift);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo cerrar la caja');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell title={`Cerrar turno #${shift.id}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {shift.resumenOculto ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
            Arqueo ciego: cuenta físicamente todo el efectivo en gaveta e ingresa el total. El
            Administrador verá el comparativo.
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm dark:bg-slate-800/50">
            <span className="text-slate-600 dark:text-slate-300">Saldo esperado en sistema</span>
            <span className="font-semibold">
              {fmtMoney(shift.montoEsperado, currencySymbol)}
            </span>
          </div>
        )}

        <div>
          <label htmlFor="close-monto" className={labelClass}>
            Efectivo físico contado ({currencySymbol}) *
          </label>
          <input
            id="close-monto"
            type="number"
            step="0.01"
            min="0"
            required
            autoFocus
            value={montoCierre}
            onChange={(e) => setMontoCierre(e.target.value)}
            placeholder="0.00"
            className={inputClass}
          />
          {diff !== null && (
            <p
              className={`mt-1.5 text-xs font-medium ${
                Math.abs(diff) < 0.005
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : diff > 0
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {Math.abs(diff) < 0.005
                ? 'Caja cuadrada sin diferencia.'
                : diff > 0
                  ? `Sobrante estimado: +${currencySymbol}${diff.toFixed(2)}`
                  : `Faltante estimado: -${currencySymbol}${Math.abs(diff).toFixed(2)}`}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="close-nota" className={labelClass}>
            Observación de cierre (opcional)
          </label>
          <input
            id="close-nota"
            type="text"
            maxLength={255}
            value={notaCierre}
            onChange={(e) => setNotaCierre(e.target.value)}
            placeholder="Ej. Todo entregado en sobre sellado"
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
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Confirmar cierre
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function ShiftDetailModal({
  shift,
  currencySymbol,
  onClose,
}: {
  shift: CashShiftDetail;
  currencySymbol: string;
  onClose: () => void;
}) {
  return (
    <ModalShell title={`Detalle turno #${shift.id}`} onClose={onClose} wide>
      <div className="space-y-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/40">
            <p className="text-xs text-slate-500 dark:text-slate-400">Responsable</p>
            <p className="font-medium">
              {shift.usuarioNombre} (@{shift.usuarioLogin})
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Apertura: {fmtDate(shift.aperturaEn)}
            </p>
            {shift.cierreEn && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cierre: {fmtDate(shift.cierreEn)}
              </p>
            )}
          </div>
          <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/40">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Fondo inicial:</span>
              <span className="font-medium">{fmtMoney(shift.montoInicial, currencySymbol)}</span>
            </div>
            <div className="mt-1 flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Ventas totales:</span>
              <span className="font-medium">{fmtMoney(shift.totalVentas, currencySymbol)}</span>
            </div>
            <div className="mt-1 flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Efectivo esperado:</span>
              <span className="font-medium">{fmtMoney(shift.montoEsperado, currencySymbol)}</span>
            </div>
            <div className="mt-1 flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Efectivo contado:</span>
              <span className="font-medium">
                {shift.montoCierre !== null ? fmtMoney(shift.montoCierre, currencySymbol) : '—'}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between border-t border-slate-200 pt-1.5 dark:border-slate-700">
              <span className="text-slate-500 dark:text-slate-400">Diferencia:</span>
              <DiffBadge
                diff={shift.diferenciaEfectivo}
                hidden={shift.resumenOculto}
                symbol={currencySymbol}
              />
            </div>
          </div>
        </div>

        {(shift.notaApertura || shift.notaCierre) && (
          <div className="space-y-1 rounded-xl border border-slate-200 p-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
            {shift.notaApertura && (
              <p>
                <strong>Nota apertura:</strong> {shift.notaApertura}
              </p>
            )}
            {shift.notaCierre && (
              <p>
                <strong>Nota cierre:</strong> {shift.notaCierre}
              </p>
            )}
          </div>
        )}

        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Movimientos manuales ({shift.movements.length})
          </h4>
          {shift.movements.length === 0 ? (
            <p className="rounded-xl border border-slate-200 py-6 text-center text-xs text-slate-500 dark:border-slate-800">
              Sin movimientos manuales en este turno.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {shift.movements.map((m) => (
                <div key={m.id} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                  <div>
                    <p className="font-medium text-slate-800 dark:text-slate-200">{m.concepto}</p>
                    <p className="text-slate-500 dark:text-slate-400">{fmtDate(m.creadoEn)}</p>
                  </div>
                  <span
                    className={`font-semibold ${
                      m.tipo === 'ingreso'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {m.tipo === 'ingreso' ? '+' : '-'}
                    {currencySymbol}
                    {m.monto.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
}