import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  BarChart3,
  Download,
  History,
  Loader2,
  Package,
  Printer,
  RotateCcw,
  Search,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { PAYMENT_METHOD_LABELS } from '../../../shared/pos';
import type {
  AuditReportResponse,
  CashReportResponse,
  InventoryReportResponse,
  ProductsReportResponse,
  ReportBusinessMeta,
  ReportTab,
  SalesReportResponse,
  StockStatusFilter,
} from '../../../shared/reports';
import { ApiError, apiFetch } from '../../lib/api';
import {
  daysAgoLocalIso,
  downloadCsv,
  firstDayOfMonthIso,
  fmtDateTime,
  fmtMoney,
  formatAuditDetail,
  todayLocalIso,
} from './exportUtils';

const TABS: Array<{ id: ReportTab; label: string; icon: typeof BarChart3 }> = [
  { id: 'ventas', label: 'Ventas y utilidades', icon: TrendingUp },
  { id: 'productos', label: 'Productos', icon: BarChart3 },
  { id: 'inventario', label: 'Inventario valorizado', icon: Package },
  { id: 'cajas', label: 'Arqueos de caja', icon: Wallet },
  { id: 'auditoria', label: 'Auditoría', icon: History },
];

const STOCK_LABELS: Record<StockStatusFilter, string> = {
  sin_stock: 'Sin stock',
  bajo: 'Stock bajo',
  ok: 'Normal',
  servicio: 'Servicio',
};

const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder:text-slate-500';

const REPORT_PRINT_CSS = `
  @media print {
    @page {
      size: A4 landscape;
      margin: 10mm;
    }
    html, body {
      background: #ffffff !important;
      color: #000000 !important;
      margin: 0 !important;
      padding: 0 !important;
    }
    body > *:not(#report-print-portal) {
      display: none !important;
    }
    #report-print-portal {
      display: block !important;
      background: #ffffff !important;
      color: #000000 !important;
    }
  }
`;

export function ReportsPage() {
  const [tab, setTab] = useState<ReportTab>('ventas');
  const [desde, setDesde] = useState(() => daysAgoLocalIso(29));
  const [hasta, setHasta] = useState(() => todayLocalIso());

  const [invSearchInput, setInvSearchInput] = useState('');
  const [invSearchTerm, setInvSearchTerm] = useState('');
  const [invEstado, setInvEstado] = useState('');
  const [cashEstado, setCashEstado] = useState('');
  const [auditAccion, setAuditAccion] = useState('');
  const [auditEntidad, setAuditEntidad] = useState('');
  const [auditSearchInput, setAuditSearchInput] = useState('');
  const [auditSearchTerm, setAuditSearchTerm] = useState('');

  const [salesData, setSalesData] = useState<SalesReportResponse | null>(null);
  const [productsData, setProductsData] = useState<ProductsReportResponse | null>(null);
  const [inventoryData, setInventoryData] = useState<InventoryReportResponse | null>(null);
  const [cashData, setCashData] = useState<CashReportResponse | null>(null);
  const [auditData, setAuditData] = useState<AuditReportResponse | null>(null);
  const [business, setBusiness] = useState<ReportBusinessMeta | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const symbol = business?.simboloMoneda ?? '$';
  const usesDateRange = tab !== 'inventario';

  useEffect(() => {
    const timer = setTimeout(() => setInvSearchTerm(invSearchInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [invSearchInput]);

  useEffect(() => {
    const timer = setTimeout(() => setAuditSearchTerm(auditSearchInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [auditSearchInput]);

  const loadActiveReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    const tzOffset = String(new Date().getTimezoneOffset());

    try {
      if (tab === 'ventas') {
        const params = new URLSearchParams({ desde, hasta, tzOffset });
        const res = await apiFetch<SalesReportResponse>(`/api/reports/sales?${params}`);
        setSalesData(res);
        setBusiness(res.business);
      } else if (tab === 'productos') {
        const params = new URLSearchParams({ desde, hasta, tzOffset });
        const res = await apiFetch<ProductsReportResponse>(
          `/api/reports/products?${params}`
        );
        setProductsData(res);
        setBusiness(res.business);
      } else if (tab === 'inventario') {
        const params = new URLSearchParams();
        if (invSearchTerm) params.set('q', invSearchTerm);
        if (invEstado) params.set('estado', invEstado);
        const res = await apiFetch<InventoryReportResponse>(
          `/api/reports/inventory?${params}`
        );
        setInventoryData(res);
        setBusiness(res.business);
      } else if (tab === 'cajas') {
        const params = new URLSearchParams({ desde, hasta, tzOffset });
        if (cashEstado) params.set('estado', cashEstado);
        const res = await apiFetch<CashReportResponse>(`/api/reports/cash?${params}`);
        setCashData(res);
        setBusiness(res.business);
      } else {
        const params = new URLSearchParams({ desde, hasta, tzOffset });
        if (auditAccion) params.set('accion', auditAccion);
        if (auditEntidad) params.set('entidad', auditEntidad);
        if (auditSearchTerm) params.set('q', auditSearchTerm);
        const res = await apiFetch<AuditReportResponse>(`/api/reports/audit?${params}`);
        setAuditData(res);
        setBusiness(res.business);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo cargar el reporte');
    } finally {
      setLoading(false);
    }
  }, [
    tab,
    desde,
    hasta,
    invSearchTerm,
    invEstado,
    cashEstado,
    auditAccion,
    auditEntidad,
    auditSearchTerm,
  ]);

  useEffect(() => {
    void loadActiveReport();
  }, [loadActiveReport]);

  const maxDailyTotal = useMemo(() => {
    if (!salesData || salesData.daily.length === 0) return 0;
    return Math.max(...salesData.daily.map((d) => d.total), 0);
  }, [salesData]);

  const maxProductSale = useMemo(() => {
    if (!productsData || productsData.products.length === 0) return 0;
    return Math.max(...productsData.products.map((p) => p.ventaBruta), 0);
  }, [productsData]);

  const canExport =
    !loading &&
    !error &&
    ((tab === 'ventas' && Boolean(salesData)) ||
      (tab === 'productos' && Boolean(productsData)) ||
      (tab === 'inventario' && Boolean(inventoryData)) ||
      (tab === 'cajas' && Boolean(cashData)) ||
      (tab === 'auditoria' && Boolean(auditData)));

  function handleExportCsv() {
    if (tab === 'ventas' && salesData) {
      downloadCsv(
        `reporte-ventas-${salesData.desde}-a-${salesData.hasta}.csv`,
        [
          'Fecha',
          'Ventas',
          'Venta Neta s/Imp',
          'Impuestos',
          'Total Facturado',
          'Costo Estimado',
          'Utilidad Bruta',
        ],
        [
          ...salesData.daily.map((d) => [
            d.fecha,
            d.cantidadVentas,
            d.ventaNeta.toFixed(2),
            d.impuestos.toFixed(2),
            d.total.toFixed(2),
            d.costo.toFixed(2),
            d.utilidad.toFixed(2),
          ]),
          [
            'TOTAL',
            salesData.summary.cantidadCompletadas,
            salesData.summary.ventaNetaSinImpuestos.toFixed(2),
            salesData.summary.impuestos.toFixed(2),
            salesData.summary.totalFacturado.toFixed(2),
            salesData.summary.costoEstimado.toFixed(2),
            salesData.summary.utilidadBruta.toFixed(2),
          ],
        ]
      );
      return;
    }

    if (tab === 'productos' && productsData) {
      downloadCsv(
        `reporte-productos-${productsData.desde}-a-${productsData.hasta}.csv`,
        [
          'ID',
          'Producto',
          'Unidad',
          'Cantidad Vendida',
          'Venta Bruta (antes desc.)',
          'Costo Total',
          'Utilidad Bruta',
          'Margen (%)',
        ],
        productsData.products.map((p) => [
          p.productoId,
          p.nombreProducto,
          p.unidadMedida,
          p.cantidadVendida,
          p.ventaBruta.toFixed(2),
          p.costoTotal.toFixed(2),
          p.utilidadBruta.toFixed(2),
          p.margenPorcentaje.toFixed(2),
        ])
      );
      return;
    }

    if (tab === 'inventario' && inventoryData) {
      downloadCsv(
        `reporte-inventario-${todayLocalIso()}.csv`,
        [
          'ID',
          'Código/SKU',
          'Producto',
          'Categoría',
          'Unidad',
          'Stock Actual',
          'Stock Mínimo',
          'Precio Compra',
          'Precio Venta',
          'Valor al Costo',
          'Valor a la Venta',
          'Estado',
        ],
        inventoryData.items.map((item) => [
          item.id,
          item.codigo ?? '',
          item.nombre,
          item.categoriaNombre ?? 'Sin categoría',
          item.unidadMedida,
          item.stockActual,
          item.stockMinimo,
          item.precioCompra.toFixed(4),
          item.precioVenta.toFixed(4),
          item.valorCosto.toFixed(2),
          item.valorVenta.toFixed(2),
          STOCK_LABELS[item.estadoStock],
        ])
      );
      return;
    }

    if (tab === 'cajas' && cashData) {
      downloadCsv(
        `reporte-cajas-${cashData.desde}-a-${cashData.hasta}.csv`,
        [
          'Turno',
          'Responsable',
          'Estado',
          'Apertura',
          'Cierre',
          'Fondo Inicial',
          'Ventas Efectivo',
          'Ventas Otros',
          'Total Ventas',
          'Ingresos',
          'Egresos',
          'Esperado',
          'Contado',
          'Diferencia',
          'Arqueo Ciego',
        ],
        cashData.shifts.map((s) => [
          s.id,
          s.usuarioNombre,
          s.estado,
          fmtDateTime(s.aperturaEn),
          fmtDateTime(s.cierreEn),
          s.montoInicial.toFixed(2),
          s.totalEfectivoVentas.toFixed(2),
          s.totalOtrosVentas.toFixed(2),
          s.totalVentas.toFixed(2),
          s.totalIngresos.toFixed(2),
          s.totalEgresos.toFixed(2),
          s.montoEsperado !== null ? s.montoEsperado.toFixed(2) : '',
          s.montoCierre !== null ? s.montoCierre.toFixed(2) : '',
          s.diferenciaEfectivo !== null ? s.diferenciaEfectivo.toFixed(2) : '',
          s.arqueoCiegoAplicado ? 'Sí' : 'No',
        ])
      );
      return;
    }

    if (tab === 'auditoria' && auditData) {
      downloadCsv(
        `auditoria-${auditData.desde}-a-${auditData.hasta}.csv`,
        ['ID', 'Fecha', 'Usuario', 'Acción', 'Entidad', 'ID Entidad', 'IP', 'Detalle'],
        auditData.rows.map((r) => [
          r.id,
          fmtDateTime(r.creadoEn),
          r.usuarioNombre ?? 'Sistema',
          r.accion,
          r.entidad,
          r.entidadId ?? '',
          r.ip ?? '',
          formatAuditDetail(r.detalle),
        ])
      );
    }
  }

  return (
    <div className="space-y-6">
      {/* Encabezado y exportaciones */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Reportes y Auditoría</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Ventas, utilidades, valorización de inventario, arqueos y bitácora del sistema.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!canExport}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-4 w-4" />
            Exportar CSV
          </button>
          <button
            type="button"
            disabled={!canExport}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
          >
            <Printer className="h-4 w-4" />
            Exportar PDF
          </button>
        </div>
      </div>

      {/* Pestañas */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
                active
                  ? 'border-indigo-500 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Filtros */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        {usesDateRange && (
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Desde
                </label>
                <input
                  type="date"
                  value={desde}
                  onChange={(e) => setDesde(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Hasta
                </label>
                <input
                  type="date"
                  value={hasta}
                  onChange={(e) => setHasta(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 text-xs">
              {[
                { label: 'Hoy', d: todayLocalIso(), h: todayLocalIso() },
                { label: '7 días', d: daysAgoLocalIso(6), h: todayLocalIso() },
                { label: '30 días', d: daysAgoLocalIso(29), h: todayLocalIso() },
                { label: 'Este mes', d: firstDayOfMonthIso(), h: todayLocalIso() },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setDesde(preset.d);
                    setHasta(preset.h);
                  }}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === 'inventario' && (
          <div className="grid gap-3 sm:grid-cols-12">
            <div className="relative sm:col-span-7">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={invSearchInput}
                onChange={(e) => setInvSearchInput(e.target.value)}
                placeholder="Buscar producto por nombre, código o SKU..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-10 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white"
              />
            </div>
            <div className="sm:col-span-5">
              <select
                value={invEstado}
                onChange={(e) => setInvEstado(e.target.value)}
                className={inputClass}
              >
                <option value="">Todos los estados de stock</option>
                <option value="sin_stock">Sin stock</option>
                <option value="bajo">Stock bajo</option>
                <option value="ok">Normal</option>
                <option value="servicio">Servicios</option>
              </select>
            </div>
          </div>
        )}

        {tab === 'cajas' && (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <div className="w-full sm:w-56">
              <select
                value={cashEstado}
                onChange={(e) => setCashEstado(e.target.value)}
                className={inputClass}
              >
                <option value="">Todos los estados</option>
                <option value="abierta">Solo abiertas</option>
                <option value="cerrada">Solo cerradas</option>
              </select>
            </div>
          </div>
        )}

        {tab === 'auditoria' && (
          <div className="grid gap-3 pt-1 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={auditSearchInput}
                onChange={(e) => setAuditSearchInput(e.target.value)}
                placeholder="Buscar usuario, acción, entidad, ID o IP..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-10 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white"
              />
            </div>
            <div className="md:col-span-3">
              <select
                value={auditAccion}
                onChange={(e) => setAuditAccion(e.target.value)}
                className={inputClass}
              >
                <option value="">Todas las acciones</option>
                {(auditData?.acciones ?? []).map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-3">
              <select
                value={auditEntidad}
                onChange={(e) => setAuditEntidad(e.target.value)}
                className={inputClass}
              >
                <option value="">Todas las entidades</option>
                {(auditData?.entidades ?? []).map((e) => (
                  <option key={e} value={e}>
                    {e}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-1">
              <button
                type="button"
                title="Limpiar filtros de auditoría"
                onClick={() => {
                  setAuditSearchInput('');
                  setAuditSearchTerm('');
                  setAuditAccion('');
                  setAuditEntidad('');
                }}
                className="flex h-full w-full items-center justify-center rounded-xl border border-slate-200 px-3 py-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </section>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-500" />
          Generando reporte...
        </div>
      ) : (
        <>
          {/* TAB 1: Ventas y utilidades */}
          {tab === 'ventas' && salesData && (
            <div className="space-y-4">
              {salesData.truncated && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                  Mostrando las 10,000 ventas más recientes del periodo. Acorta el rango de
                  fechas para un detalle completo.
                </div>
              )}

              <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard
                  label="Venta neta (sin imp.)"
                  value={fmtMoney(salesData.summary.ventaNetaSinImpuestos, symbol)}
                  hint={`Descuentos: ${fmtMoney(salesData.summary.descuentos, symbol)}`}
                />
                <KpiCard
                  label="Total facturado"
                  value={fmtMoney(salesData.summary.totalFacturado, symbol)}
                  hint={`${salesData.summary.cantidadCompletadas} venta(s) · ${business?.impuestoNombre ?? 'IVA'}: ${fmtMoney(salesData.summary.impuestos, symbol)}`}
                  highlight
                />
                <KpiCard
                  label="Utilidad bruta estimada"
                  value={fmtMoney(salesData.summary.utilidadBruta, symbol)}
                  hint={`Margen ${salesData.summary.margenPorcentaje.toFixed(1)}% · Costo: ${fmtMoney(salesData.summary.costoEstimado, symbol)}`}
                />
                <KpiCard
                  label="Ticket promedio"
                  value={fmtMoney(salesData.summary.ticketPromedio, symbol)}
                  hint={`Anuladas: ${salesData.summary.cantidadAnuladas} (${fmtMoney(salesData.summary.totalAnuladas, symbol)})`}
                />
              </section>

              <div className="grid gap-4 lg:grid-cols-12">
                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
                  <div className="border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                    <h3 className="text-sm font-semibold">Ventas por día</h3>
                  </div>
                  {salesData.daily.length === 0 ? (
                    <p className="py-10 text-center text-sm text-slate-500">
                      No hay ventas completadas en este rango.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                          <tr>
                            <th className="px-4 py-3">Fecha</th>
                            <th className="px-3 py-3 text-right">Ventas</th>
                            <th className="px-3 py-3 text-right">Neta s/imp</th>
                            <th className="px-3 py-3 text-right">Utilidad</th>
                            <th className="px-4 py-3 text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {salesData.daily.map((d) => {
                            const pct =
                              maxDailyTotal > 0 ? Math.max(4, (d.total / maxDailyTotal) * 100) : 0;
                            return (
                              <tr key={d.fecha}>
                                <td className="px-4 py-2.5">
                                  <p className="font-mono text-xs font-medium">{d.fecha}</p>
                                  <div className="mt-1 h-1.5 w-full max-w-44 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                    <div
                                      className="h-full rounded-full bg-indigo-500"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-right text-xs">{d.cantidadVentas}</td>
                                <td className="px-3 py-2.5 text-right text-xs">
                                  {fmtMoney(d.ventaNeta, symbol)}
                                </td>
                                <td className="px-3 py-2.5 text-right text-xs font-medium text-emerald-600 dark:text-emerald-400">
                                  {fmtMoney(d.utilidad, symbol)}
                                </td>
                                <td className="px-4 py-2.5 text-right font-semibold">
                                  {fmtMoney(d.total, symbol)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                <div className="space-y-4 lg:col-span-4">
                  <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <h3 className="mb-3 text-sm font-semibold">Por método de pago</h3>
                    {salesData.byPayment.length === 0 ? (
                      <p className="text-xs text-slate-500">Sin cobros registrados.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {salesData.byPayment.map((p) => {
                          const share =
                            salesData.summary.totalFacturado > 0
                              ? (p.total / salesData.summary.totalFacturado) * 100
                              : 0;
                          return (
                            <div key={p.metodo} className="space-y-1 text-xs">
                              <div className="flex justify-between">
                                <span className="font-medium">
                                  {PAYMENT_METHOD_LABELS[p.metodo] ?? p.metodo} ({p.cantidadPagos})
                                </span>
                                <span className="font-semibold">
                                  {fmtMoney(p.total, symbol)}
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-emerald-500"
                                  style={{ width: `${Math.min(100, share)}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <h3 className="mb-3 text-sm font-semibold">Por cajero</h3>
                    {salesData.byCashier.length === 0 ? (
                      <p className="text-xs text-slate-500">Sin ventas registradas.</p>
                    ) : (
                      <div className="divide-y divide-slate-200 dark:divide-slate-800">
                        {salesData.byCashier.map((c) => (
                          <div
                            key={c.usuarioId}
                            className="flex items-center justify-between py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium">{c.usuarioNombre}</p>
                              <p className="text-slate-500 dark:text-slate-400">
                                {c.cantidadVentas} venta(s)
                              </p>
                            </div>
                            <span className="font-semibold">{fmtMoney(c.total, symbol)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Productos */}
          {tab === 'productos' && productsData && (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                <h3 className="text-sm font-semibold">
                  Ranking de productos ({productsData.products.length})
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Importes antes de impuestos y descuentos generales
                </span>
              </div>
              {productsData.products.length === 0 ? (
                <p className="py-12 text-center text-sm text-slate-500">
                  Sin ventas de productos en este periodo.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                      <tr>
                        <th className="px-5 py-3">Producto</th>
                        <th className="px-4 py-3 text-right">Cantidad</th>
                        <th className="px-4 py-3 text-right">Venta bruta</th>
                        <th className="px-4 py-3 text-right">Costo</th>
                        <th className="px-4 py-3 text-right">Utilidad</th>
                        <th className="px-5 py-3 text-right">Margen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {productsData.products.map((p) => {
                        const pct =
                          maxProductSale > 0
                            ? Math.max(4, (p.ventaBruta / maxProductSale) * 100)
                            : 0;
                        return (
                          <tr key={p.productoId}>
                            <td className="px-5 py-3">
                              <p className="font-medium">{p.nombreProducto}</p>
                              <div className="mt-1 h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-indigo-500"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right text-xs">
                              {p.cantidadVendida} {p.unidadMedida}
                            </td>
                            <td className="px-4 py-3 text-right font-medium">
                              {fmtMoney(p.ventaBruta, symbol)}
                            </td>
                            <td className="px-4 py-3 text-right text-xs text-slate-500 dark:text-slate-400">
                              {fmtMoney(p.costoTotal, symbol)}
                            </td>
                            <td className="px-4 py-3 text-right font-medium text-emerald-600 dark:text-emerald-400">
                              {fmtMoney(p.utilidadBruta, symbol)}
                            </td>
                            <td className="px-5 py-3 text-right text-xs">
                              {p.margenPorcentaje.toFixed(1)}%
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* TAB 3: Inventario valorizado */}
          {tab === 'inventario' && inventoryData && (
            <div className="space-y-4">
              <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard
                  label="Valor al costo"
                  value={fmtMoney(inventoryData.summary.valorInventarioCosto, symbol)}
                  hint={`${inventoryData.summary.unidadesEnStock} unidad(es) en existencia`}
                />
                <KpiCard
                  label="Valor a la venta"
                  value={fmtMoney(inventoryData.summary.valorInventarioVenta, symbol)}
                  hint={`${inventoryData.summary.totalActivos} producto(s) activo(s)`}
                  highlight
                />
                <KpiCard
                  label="Utilidad potencial"
                  value={fmtMoney(inventoryData.summary.utilidadPotencial, symbol)}
                  hint="Antes de impuestos y descuentos"
                />
                <KpiCard
                  label="Alertas de stock"
                  value={`${inventoryData.summary.productosSinStock} sin / ${inventoryData.summary.productosStockBajo} bajo`}
                  hint="Productos físicos que requieren reposición"
                />
              </section>

              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                {inventoryData.items.length === 0 ? (
                  <p className="py-12 text-center text-sm text-slate-500">
                    No se encontraron productos con esos filtros.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                        <tr>
                          <th className="px-5 py-3">Producto</th>
                          <th className="px-3 py-3 text-right">Stock</th>
                          <th className="px-3 py-3 text-right">P. Compra</th>
                          <th className="px-3 py-3 text-right">P. Venta</th>
                          <th className="px-3 py-3 text-right">Val. Costo</th>
                          <th className="px-3 py-3 text-right">Val. Venta</th>
                          <th className="px-5 py-3">Estado</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {inventoryData.items.map((item) => (
                          <tr key={item.id}>
                            <td className="px-5 py-3">
                              <p className="font-medium">{item.nombre}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {item.codigo || 'Sin código'} ·{' '}
                                {item.categoriaNombre || 'Sin categoría'}
                              </p>
                            </td>
                            <td className="px-3 py-3 text-right text-xs">
                              {item.estadoStock === 'servicio'
                                ? '—'
                                : `${item.stockActual} ${item.unidadMedida}`}
                            </td>
                            <td className="px-3 py-3 text-right text-xs">
                              {fmtMoney(item.precioCompra, symbol)}
                            </td>
                            <td className="px-3 py-3 text-right text-xs">
                              {fmtMoney(item.precioVenta, symbol)}
                            </td>
                            <td className="px-3 py-3 text-right font-medium">
                              {fmtMoney(item.valorCosto, symbol)}
                            </td>
                            <td className="px-3 py-3 text-right font-semibold">
                              {fmtMoney(item.valorVenta, symbol)}
                            </td>
                            <td className="px-5 py-3">
                              <StockBadge status={item.estadoStock} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 4: Arqueos de caja */}
          {tab === 'cajas' && cashData && (
            <div className="space-y-4">
              <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard
                  label="Turnos"
                  value={String(cashData.summary.cantidadTurnos)}
                  hint={`${cashData.summary.abiertos} abierto(s) · ${cashData.summary.cerrados} cerrado(s)`}
                />
                <KpiCard
                  label="Ventas en turnos"
                  value={fmtMoney(cashData.summary.totalVentas, symbol)}
                  hint={`Ing: +${fmtMoney(cashData.summary.totalIngresos, symbol)} · Egr: -${fmtMoney(cashData.summary.totalEgresos, symbol)}`}
                  highlight
                />
                <KpiCard
                  label="Sobrantes / Faltantes"
                  value={`+${fmtMoney(cashData.summary.sobrantes, symbol)} / -${fmtMoney(cashData.summary.faltantes, symbol)}`}
                  hint="Suma de arqueos cerrados"
                />
                <KpiCard
                  label="Diferencia neta"
                  value={fmtMoney(cashData.summary.diferenciaAcumulada, symbol)}
                  hint="Positivo = sobrante, negativo = faltante"
                />
              </section>

              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                {cashData.shifts.length === 0 ? (
                  <p className="py-12 text-center text-sm text-slate-500">
                    No hay turnos en este rango de fechas.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                        <tr>
                          <th className="px-5 py-3">Turno / Cajero</th>
                          <th className="px-3 py-3">Estado</th>
                          <th className="px-3 py-3 text-right">Inicial</th>
                          <th className="px-3 py-3 text-right">Ventas</th>
                          <th className="px-3 py-3 text-right">Esperado</th>
                          <th className="px-3 py-3 text-right">Contado</th>
                          <th className="px-5 py-3 text-right">Diferencia</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {cashData.shifts.map((s) => (
                          <tr key={s.id}>
                            <td className="px-5 py-3">
                              <p className="font-medium">
                                #{s.id} · {s.usuarioNombre}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {fmtDateTime(s.aperturaEn)}
                                {s.cierreEn ? ` → ${fmtDateTime(s.cierreEn)}` : ''}
                              </p>
                            </td>
                            <td className="px-3 py-3">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                  s.estado === 'abierta'
                                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                {s.estado === 'abierta' ? 'Abierta' : 'Cerrada'}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-right text-xs">
                              {fmtMoney(s.montoInicial, symbol)}
                            </td>
                            <td className="px-3 py-3 text-right text-xs font-medium">
                              {fmtMoney(s.totalVentas, symbol)}
                            </td>
                            <td className="px-3 py-3 text-right text-xs">
                              {fmtMoney(s.montoEsperado, symbol)}
                            </td>
                            <td className="px-3 py-3 text-right text-xs font-medium">
                              {fmtMoney(s.montoCierre, symbol)}
                            </td>
                            <td className="px-5 py-3 text-right text-xs font-semibold">
                              <DiffText diff={s.diferenciaEfectivo} symbol={symbol} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 5: Auditoría */}
          {tab === 'auditoria' && auditData && (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                <h3 className="text-sm font-semibold">
                  Bitácora de auditoría ({auditData.rows.length})
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Últimos 250 eventos del periodo
                </span>
              </div>
              {auditData.rows.length === 0 ? (
                <p className="py-12 text-center text-sm text-slate-500">
                  Sin eventos registrados para esos filtros.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3">Fecha</th>
                        <th className="px-3 py-3">Usuario</th>
                        <th className="px-3 py-3">Acción / Entidad</th>
                        <th className="px-4 py-3">Detalle</th>
                        <th className="px-4 py-3">IP</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
                      {auditData.rows.map((row) => (
                        <tr key={row.id}>
                          <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {fmtDateTime(row.creadoEn)}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <p className="font-medium text-slate-800 dark:text-slate-200">
                              {row.usuarioNombre ?? 'Sistema'}
                            </p>
                            {row.usuarioLogin && (
                              <p className="text-[10px] text-slate-400">@{row.usuarioLogin}</p>
                            )}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                              {row.accion}
                            </span>
                            <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                              {row.entidad}
                              {row.entidadId ? ` #${row.entidadId}` : ''}
                            </p>
                          </td>
                          <td className="max-w-md px-4 py-3 text-[11px] text-slate-600 dark:text-slate-300">
                            {formatAuditDetail(row.detalle)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap font-mono text-[10px] text-slate-400">
                            {row.ip ?? '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {/* Portal limpio A4 horizontal para Exportar PDF */}
      {canExport && business && (
        <ReportPrintPortal
          tab={tab}
          business={business}
          desde={desde}
          hasta={hasta}
          salesData={salesData}
          productsData={productsData}
          inventoryData={inventoryData}
          cashData={cashData}
          auditData={auditData}
        />
      )}
    </div>
  );
}

function KpiCard({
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
      className={`rounded-2xl border p-4 ${
        highlight
          ? 'border-indigo-200 bg-indigo-50/70 dark:border-indigo-900 dark:bg-indigo-950/40'
          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
      }`}
    >
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {label}
      </p>
      <p className="mt-1.5 text-xl font-semibold tracking-tight">{value}</p>
      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{hint}</p>
    </div>
  );
}

function StockBadge({ status }: { status: StockStatusFilter }) {
  const styles: Record<StockStatusFilter, string> = {
    sin_stock: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
    bajo: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
    ok: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
    servicio: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  };
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${styles[status]}`}>
      {STOCK_LABELS[status]}
    </span>
  );
}

function DiffText({ diff, symbol }: { diff: number | null; symbol: string }) {
  if (diff === null) return <span className="text-slate-400">—</span>;
  if (Math.abs(diff) < 0.005) {
    return <span className="text-emerald-600 dark:text-emerald-400">Cuadrada</span>;
  }
  if (diff > 0) {
    return <span className="text-sky-600 dark:text-sky-400">+{symbol}{diff.toFixed(2)}</span>;
  }
  return <span className="text-rose-600 dark:text-rose-400">-{symbol}{Math.abs(diff).toFixed(2)}</span>;
}

function ReportPrintPortal({
  tab,
  business,
  desde,
  hasta,
  salesData,
  productsData,
  inventoryData,
  cashData,
  auditData,
}: {
  tab: ReportTab;
  business: ReportBusinessMeta;
  desde: string;
  hasta: string;
  salesData: SalesReportResponse | null;
  productsData: ProductsReportResponse | null;
  inventoryData: InventoryReportResponse | null;
  cashData: CashReportResponse | null;
  auditData: AuditReportResponse | null;
}) {
  const symbol = business.simboloMoneda;
  const tabTitle = TABS.find((t) => t.id === tab)?.label ?? 'Reporte';

  return createPortal(
    <div id="report-print-portal" className="hidden bg-white text-black">
      <style>{REPORT_PRINT_CSS}</style>
      <div className="space-y-4 font-sans text-xs text-black">
        <div className="flex items-start justify-between border-b border-slate-400 pb-3">
          <div>
            <h1 className="text-lg font-bold">{business.nombreComercial}</h1>
            {business.razonSocial && business.razonSocial !== business.nombreComercial && (
              <p className="text-[11px]">{business.razonSocial}</p>
            )}
            {business.ruc && <p className="text-[11px]">RUC: {business.ruc}</p>}
            {business.direccion && <p className="text-[11px]">{business.direccion}</p>}
          </div>
          <div className="text-right">
            <p className="text-sm font-bold uppercase">{tabTitle}</p>
            {tab !== 'inventario' && (
              <p className="text-[11px]">
                Periodo: {desde} al {hasta}
              </p>
            )}
            <p className="text-[10px] text-slate-600">
              Emitido: {new Date().toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' })}
            </p>
          </div>
        </div>

        {tab === 'ventas' && salesData && (
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-2 border border-slate-300 bg-slate-50 p-2 text-[11px]">
              <p>
                <strong>Neta s/imp:</strong> {fmtMoney(salesData.summary.ventaNetaSinImpuestos, symbol)}
              </p>
              <p>
                <strong>Total facturado:</strong> {fmtMoney(salesData.summary.totalFacturado, symbol)}
              </p>
              <p>
                <strong>Utilidad bruta:</strong> {fmtMoney(salesData.summary.utilidadBruta, symbol)} (
                {salesData.summary.margenPorcentaje.toFixed(1)}%)
              </p>
              <p>
                <strong>Ventas:</strong> {salesData.summary.cantidadCompletadas} · Anuladas:{' '}
                {salesData.summary.cantidadAnuladas}
              </p>
            </div>
            <table className="w-full border-collapse text-left text-[10px]">
              <thead>
                <tr className="border-y border-slate-400 bg-slate-100">
                  <th className="p-1.5">Fecha</th>
                  <th className="p-1.5 text-right">Ventas</th>
                  <th className="p-1.5 text-right">Neta s/imp</th>
                  <th className="p-1.5 text-right">Impuestos</th>
                  <th className="p-1.5 text-right">Costo</th>
                  <th className="p-1.5 text-right">Utilidad</th>
                  <th className="p-1.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {salesData.daily.map((d) => (
                  <tr key={d.fecha}>
                    <td className="p-1.5 font-mono">{d.fecha}</td>
                    <td className="p-1.5 text-right">{d.cantidadVentas}</td>
                    <td className="p-1.5 text-right">{fmtMoney(d.ventaNeta, symbol)}</td>
                    <td className="p-1.5 text-right">{fmtMoney(d.impuestos, symbol)}</td>
                    <td className="p-1.5 text-right">{fmtMoney(d.costo, symbol)}</td>
                    <td className="p-1.5 text-right">{fmtMoney(d.utilidad, symbol)}</td>
                    <td className="p-1.5 text-right font-bold">{fmtMoney(d.total, symbol)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'productos' && productsData && (
          <table className="w-full border-collapse text-left text-[10px]">
            <thead>
              <tr className="border-y border-slate-400 bg-slate-100">
                <th className="p-1.5">Producto</th>
                <th className="p-1.5 text-right">Cantidad</th>
                <th className="p-1.5 text-right">Venta bruta</th>
                <th className="p-1.5 text-right">Costo</th>
                <th className="p-1.5 text-right">Utilidad</th>
                <th className="p-1.5 text-right">Margen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {productsData.products.map((p) => (
                <tr key={p.productoId}>
                  <td className="p-1.5">{p.nombreProducto}</td>
                  <td className="p-1.5 text-right">
                    {p.cantidadVendida} {p.unidadMedida}
                  </td>
                  <td className="p-1.5 text-right">{fmtMoney(p.ventaBruta, symbol)}</td>
                  <td className="p-1.5 text-right">{fmtMoney(p.costoTotal, symbol)}</td>
                  <td className="p-1.5 text-right">{fmtMoney(p.utilidadBruta, symbol)}</td>
                  <td className="p-1.5 text-right">{p.margenPorcentaje.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'inventario' && inventoryData && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2 border border-slate-300 bg-slate-50 p-2 text-[11px]">
              <p>
                <strong>Valor al costo:</strong> {fmtMoney(inventoryData.summary.valorInventarioCosto, symbol)}
              </p>
              <p>
                <strong>Valor a la venta:</strong> {fmtMoney(inventoryData.summary.valorInventarioVenta, symbol)}
              </p>
              <p>
                <strong>Utilidad potencial:</strong> {fmtMoney(inventoryData.summary.utilidadPotencial, symbol)}
              </p>
            </div>
            <table className="w-full border-collapse text-left text-[10px]">
              <thead>
                <tr className="border-y border-slate-400 bg-slate-100">
                  <th className="p-1.5">Producto</th>
                  <th className="p-1.5">Categoría</th>
                  <th className="p-1.5 text-right">Stock</th>
                  <th className="p-1.5 text-right">P. Compra</th>
                  <th className="p-1.5 text-right">P. Venta</th>
                  <th className="p-1.5 text-right">Val. Costo</th>
                  <th className="p-1.5 text-right">Val. Venta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {inventoryData.items.map((item) => (
                  <tr key={item.id}>
                    <td className="p-1.5">{item.nombre}</td>
                    <td className="p-1.5">{item.categoriaNombre || 'Sin categoría'}</td>
                    <td className="p-1.5 text-right">
                      {item.estadoStock === 'servicio' ? '—' : item.stockActual}
                    </td>
                    <td className="p-1.5 text-right">{fmtMoney(item.precioCompra, symbol)}</td>
                    <td className="p-1.5 text-right">{fmtMoney(item.precioVenta, symbol)}</td>
                    <td className="p-1.5 text-right">{fmtMoney(item.valorCosto, symbol)}</td>
                    <td className="p-1.5 text-right font-bold">{fmtMoney(item.valorVenta, symbol)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'cajas' && cashData && (
          <table className="w-full border-collapse text-left text-[10px]">
            <thead>
              <tr className="border-y border-slate-400 bg-slate-100">
                <th className="p-1.5">Turno</th>
                <th className="p-1.5">Cajero</th>
                <th className="p-1.5">Estado</th>
                <th className="p-1.5">Apertura</th>
                <th className="p-1.5 text-right">Inicial</th>
                <th className="p-1.5 text-right">Ventas</th>
                <th className="p-1.5 text-right">Esperado</th>
                <th className="p-1.5 text-right">Contado</th>
                <th className="p-1.5 text-right">Diferencia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {cashData.shifts.map((s) => (
                <tr key={s.id}>
                  <td className="p-1.5">#{s.id}</td>
                  <td className="p-1.5">{s.usuarioNombre}</td>
                  <td className="p-1.5">{s.estado}</td>
                  <td className="p-1.5">{fmtDateTime(s.aperturaEn)}</td>
                  <td className="p-1.5 text-right">{fmtMoney(s.montoInicial, symbol)}</td>
                  <td className="p-1.5 text-right">{fmtMoney(s.totalVentas, symbol)}</td>
                  <td className="p-1.5 text-right">{fmtMoney(s.montoEsperado, symbol)}</td>
                  <td className="p-1.5 text-right">{fmtMoney(s.montoCierre, symbol)}</td>
                  <td className="p-1.5 text-right font-bold">
                    {fmtMoney(s.diferenciaEfectivo, symbol)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'auditoria' && auditData && (
          <table className="w-full border-collapse text-left text-[9.5px]">
            <thead>
              <tr className="border-y border-slate-400 bg-slate-100">
                <th className="p-1">Fecha</th>
                <th className="p-1">Usuario</th>
                <th className="p-1">Acción</th>
                <th className="p-1">Entidad</th>
                <th className="p-1">Detalle</th>
                <th className="p-1">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {auditData.rows.map((r) => (
                <tr key={r.id}>
                  <td className="p-1 whitespace-nowrap font-mono">{fmtDateTime(r.creadoEn)}</td>
                  <td className="p-1">{r.usuarioNombre ?? 'Sistema'}</td>
                  <td className="p-1 font-mono">{r.accion}</td>
                  <td className="p-1">
                    {r.entidad}
                    {r.entidadId ? ` #${r.entidadId}` : ''}
                  </td>
                  <td className="p-1">{formatAuditDetail(r.detalle)}</td>
                  <td className="p-1 font-mono">{r.ip ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>,
    document.body
  );
}