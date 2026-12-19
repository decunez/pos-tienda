import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Barcode,
  CheckCircle2,
  CreditCard,
  Loader2,
  Minus,
  Plus,
  Printer,
  Search,
  ShoppingCart,
  Trash2,
  User,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  IDENTIFICATION_LABELS,
  IDENTIFICATION_TYPES,
  type CustomerRow,
  type IdentificationType,
} from '../../../shared/directory';
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  RECEIPT_TYPE_LABELS,
  calculateSaleTotals,
  round2,
  round3,
  type PaymentMethod,
  type PosConfig,
  type PosProductItem,
  type ReceiptType,
  type SaleReceiptDetail,
} from '../../../shared/pos';
import { ApiError, apiFetch, hasPermission } from '../../lib/api';
import { useAuth } from '../auth/AuthContext';
import { ModalShell } from '../inventory/InventoryModals';

type PosCustomerRef = {
  id: number;
  tipoIdentificacion: string;
  identificacion: string;
  nombre: string;
};

type BootstrapResponse = {
  ok: true;
  config: PosConfig;
  openShiftId: number | null;
  defaultCustomer: PosCustomerRef | null;
  maxDescuentoAplicable: number;
  isAdmin: boolean;
};

type CartItem = {
  product: PosProductItem;
  cantidad: number;
};

type PaymentRowDraft = {
  id: string;
  metodo: PaymentMethod;
  monto: string;
  referencia: string;
};

const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white dark:placeholder:text-slate-500';
const labelClass = 'mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300';

const DECIMAL_UNITS = new Set(['kg', 'g', 'litro', 'ml', 'metro']);

function fmtMoney(amount: number, symbol: string): string {
  return `${symbol}${amount.toFixed(2)}`;
}

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('es-EC', { dateStyle: 'short', timeStyle: 'short' });
}

export function PosPage() {
  const { user } = useAuth();
  const canCreateCustomer = user ? hasPermission(user, 'clientes.crear') : false;

  const searchInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<PosConfig | null>(null);
  const [openShiftId, setOpenShiftId] = useState<number | null>(null);
  const [defaultCustomer, setDefaultCustomer] = useState<PosCustomerRef | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<PosCustomerRef | null>(null);
  const [maxDiscount, setMaxDiscount] = useState(0);

  const [searchInput, setSearchInput] = useState('');
  const [products, setProducts] = useState<PosProductItem[]>([]);
  const [searching, setSearching] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [tipoComprobante, setTipoComprobante] = useState<ReceiptType>('ticket');
  const [descuentoInput, setDescuentoInput] = useState('0');
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [receipt, setReceipt] = useState<SaleReceiptDetail | null>(null);

  const symbol = config?.simboloMoneda ?? '$';

  const loadProducts = useCallback(async (term: string) => {
    setSearching(true);
    try {
      const qs = term ? `?q=${encodeURIComponent(term)}` : '';
      const res = await apiFetch<{ ok: true; products: PosProductItem[] }>(
        `/api/pos/products${qs}`
      );
      setProducts(res.products);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Error al buscar productos',
      });
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const res = await apiFetch<BootstrapResponse>('/api/pos/bootstrap');
        if (!active) return;
        setConfig(res.config);
        setOpenShiftId(res.openShiftId);
        setDefaultCustomer(res.defaultCustomer);
        setSelectedCustomer(res.defaultCustomer);
        setMaxDiscount(res.maxDescuentoAplicable);
        if (res.openShiftId) {
          await loadProducts('');
        }
      } catch (err) {
        if (!active) return;
        setBanner({
          type: 'err',
          text: err instanceof ApiError ? err.message : 'No se pudo iniciar el Punto de Venta',
        });
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [loadProducts]);

  useEffect(() => {
    if (!openShiftId) return;
    const timer = setTimeout(() => {
      void loadProducts(searchInput.trim());
    }, 200);
    return () => clearTimeout(timer);
  }, [openShiftId, searchInput, loadProducts]);

  const descuentoNum = useMemo(() => {
    const parsed = Number(descuentoInput);
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return round2(Math.min(parsed, 100));
  }, [descuentoInput]);

  const discountExceeded = descuentoNum > maxDiscount + 0.0001;

  const totals = useMemo(() => {
    return calculateSaleTotals(
      cart.map((item) => ({
        cantidad: item.cantidad,
        precioUnitario: item.product.precioVenta,
        aplicaImpuesto: item.product.aplicaImpuesto,
      })),
      {
        descuentoPorcentaje: descuentoNum,
        impuestoPorcentaje: config?.impuestoPorcentaje ?? 0,
        preciosIncluyenImpuesto: config?.preciosIncluyenImpuesto ?? false,
      }
    );
  }, [cart, descuentoNum, config]);

  const hasStockIssue = useMemo(() => {
    return cart.some(
      (item) => item.product.controlaStock && item.cantidad > item.product.stockActual
    );
  }, [cart]);

  function focusSearch() {
    setTimeout(() => searchInputRef.current?.focus(), 60);
  }

  function addProductToCart(product: PosProductItem, qtyToAdd = 1) {
    setBanner(null);
    setCart((prev) => {
      const idx = prev.findIndex((item) => item.product.id === product.id);
      if (idx === -1) {
        if (product.controlaStock && product.stockActual < qtyToAdd) {
          setBanner({
            type: 'err',
            text: `"${product.nombre}" no tiene stock suficiente (${product.stockActual} ${product.unidadMedida}).`,
          });
          return prev;
        }
        return [...prev, { product, cantidad: round3(qtyToAdd) }];
      }

      const current = prev[idx];
      const nextQty = round3(current.cantidad + qtyToAdd);
      if (product.controlaStock && nextQty > product.stockActual) {
        setBanner({
          type: 'err',
          text: `Stock máximo alcanzado para "${product.nombre}" (${product.stockActual} ${product.unidadMedida}).`,
        });
        return prev;
      }

      const copy = [...prev];
      copy[idx] = { product, cantidad: nextQty };
      return copy;
    });
  }

  function updateCartQty(productId: number, rawQty: number) {
    if (!Number.isFinite(rawQty)) return;
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          const nextQty = round3(rawQty);
          if (nextQty <= 0) return null;
          return { ...item, cantidad: nextQty };
        })
        .filter((x): x is CartItem => x !== null)
    );
  }

  function removeFromCart(productId: number) {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  }

  function clearCart() {
    setCart([]);
    setDescuentoInput('0');
    setBanner(null);
    focusSearch();
  }

  async function handleSearchSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const term = searchInput.trim();
    if (!term) return;

    try {
      const res = await apiFetch<{ ok: true; product: PosProductItem | null }>(
        `/api/pos/products?barcode=${encodeURIComponent(term)}`
      );
      if (res.product) {
        addProductToCart(res.product, 1);
        setSearchInput('');
        focusSearch();
        return;
      }
      if (products.length === 1) {
        addProductToCart(products[0], 1);
        setSearchInput('');
        focusSearch();
        return;
      }
      setBanner({
        type: 'err',
        text: `No se encontró un código exacto para "${term}".`,
      });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Error al escanear producto',
      });
    }
  }

  function handleSaleCompleted(sale: SaleReceiptDetail) {
    setCheckoutOpen(false);
    setReceipt(sale);
    setCart([]);
    setDescuentoInput('0');
    setTipoComprobante('ticket');
    setSelectedCustomer(defaultCustomer);
    setBanner({
      type: 'ok',
      text: `Venta ${sale.numeroComprobante} registrada por ${fmtMoney(sale.total, symbol)}.`,
    });
    void loadProducts(searchInput.trim());
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-sm text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-500" />
        Cargando Punto de Venta...
      </div>
    );
  }

  if (!openShiftId) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Punto de Venta</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Necesitas un turno de caja abierto para empezar a cobrar.
          </p>
        </div>

        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
            <Wallet className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-lg font-semibold">Tu caja está cerrada</h3>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
            Abre un turno en Control de Caja indicando el fondo inicial de efectivo antes de
            emitir tickets o facturas.
          </p>
          <Link
            to="/caja"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            <Wallet className="h-4 w-4" />
            Ir a Control de Caja
          </Link>
        </section>
      </div>
    );
  }

  const canCheckout =
    cart.length > 0 &&
    selectedCustomer !== null &&
    totals.total > 0 &&
    !discountExceeded &&
    !hasStockIssue;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Punto de Venta</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Turno activo #{openShiftId} · {config?.impuestoNombre} {config?.impuestoPorcentaje}%
            (precios antes de impuesto)
          </p>
        </div>

        <Link
          to="/caja"
          className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Wallet className="h-3.5 w-3.5 text-emerald-500" />
          Caja abierta (#{openShiftId})
        </Link>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-sm ${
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

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Catálogo y escáner */}
        <section className="space-y-3 lg:col-span-7">
          <form
            onSubmit={(e) => void handleSearchSubmit(e)}
            className="flex gap-2 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchInputRef}
                type="text"
                autoFocus
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Escanea código de barras o busca por nombre / SKU..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-9 pl-10 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    focusSearch();
                  }}
                  aria-label="Limpiar búsqueda"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              title="Buscar código exacto"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-700"
            >
              <Barcode className="h-4 w-4" />
              <span className="hidden sm:inline">Escanear</span>
            </button>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {products.length} producto(s) mostrado(s)
              </span>
              {searching && <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />}
            </div>

            {products.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                No se encontraron productos activos para esa búsqueda.
              </div>
            ) : (
              <div className="grid max-h-[60dvh] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
                {products.map((product) => {
                  const outOfStock = product.controlaStock && product.stockActual <= 0;
                  const inCart = cart.find((c) => c.product.id === product.id);
                  return (
                    <button
                      key={product.id}
                      type="button"
                      disabled={outOfStock}
                      onClick={() => addProductToCart(product, 1)}
                      className={`group flex flex-col justify-between rounded-xl border p-3.5 text-left transition ${
                        outOfStock
                          ? 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-60 dark:border-slate-800 dark:bg-slate-800/30'
                          : inCart
                            ? 'border-indigo-400 bg-indigo-50/50 hover:bg-indigo-50 dark:border-indigo-700 dark:bg-indigo-950/30'
                            : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {product.nombre}
                          </p>
                          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {product.codigoBarras || product.sku || 'Sin código'}
                          </p>
                        </div>
                        {inCart && (
                          <span className="shrink-0 rounded-full bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                            {inCart.cantidad}
                          </span>
                        )}
                      </div>

                      <div className="mt-3 flex items-end justify-between gap-2">
                        <div>
                          <p className="text-base font-bold text-indigo-600 dark:text-indigo-400">
                            {fmtMoney(product.precioVenta, symbol)}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {product.aplicaImpuesto
                              ? `+ ${config?.impuestoNombre ?? 'IVA'}`
                              : 'Tarifa 0%'}
                          </p>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            !product.controlaStock
                              ? 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                              : outOfStock
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                : product.stockActual <= 5
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                  : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {product.controlaStock
                            ? `Stock: ${product.stockActual} ${product.unidadMedida}`
                            : 'Servicio'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Carrito y resumen */}
        <aside className="flex flex-col gap-3 lg:col-span-5">
          {/* Cliente y comprobante */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <User className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {selectedCustomer?.nombre ?? 'Sin cliente'}
                  </p>
                  <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {selectedCustomer?.identificacion ?? 'Selecciona un cliente'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCustomerModalOpen(true)}
                className="shrink-0 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-indigo-600 transition hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
              >
                Cambiar
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTipoComprobante('ticket')}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  tipoComprobante === 'ticket'
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                Ticket / Nota
              </button>
              <button
                type="button"
                onClick={() => setTipoComprobante('factura')}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  tipoComprobante === 'factura'
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                Factura
              </button>
            </div>
          </div>

          {/* Lista del carrito */}
          <div className="flex flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <ShoppingCart className="h-4 w-4 text-indigo-500" />
                <span>Carrito ({cart.length})</span>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"
                >
                  Vaciar
                </button>
              )}
            </div>

            {cart.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center px-4 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                <ShoppingCart className="mb-2 h-8 w-8 opacity-40" />
                <p>Agrega productos haciendo clic o escaneando su código.</p>
              </div>
            ) : (
              <div className="max-h-[32dvh] divide-y divide-slate-200 overflow-y-auto dark:divide-slate-800">
                {cart.map((item) => {
                  const isDecimal = DECIMAL_UNITS.has(item.product.unidadMedida);
                  const step = isDecimal ? 0.5 : 1;
                  const lineTotal = round2(item.cantidad * item.product.precioVenta);
                  const exceedsStock =
                    item.product.controlaStock && item.cantidad > item.product.stockActual;

                  return (
                    <div key={item.product.id} className="space-y-2 p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                            {item.product.nombre}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {fmtMoney(item.product.precioVenta, symbol)} c/{item.product.unidadMedida}
                            {item.product.aplicaImpuesto
                              ? ` · +${config?.impuestoNombre ?? 'IVA'}`
                              : ' · 0%'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.product.id)}
                          aria-label="Quitar producto"
                          className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.product.id, item.cantidad - step)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="number"
                            step={isDecimal ? '0.001' : '1'}
                            min="0.001"
                            value={item.cantidad}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              if (e.target.value !== '' && Number.isFinite(v)) {
                                updateCartQty(item.product.id, v);
                              }
                            }}
                            className="h-8 w-16 rounded-lg border border-slate-300 bg-white text-center text-sm font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800"
                          />
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.product.id, item.cantidad + step)}
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <p className="text-sm font-semibold">{fmtMoney(lineTotal, symbol)}</p>
                      </div>

                      {exceedsStock && (
                        <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                          Supera el stock disponible ({item.product.stockActual}{' '}
                          {item.product.unidadMedida}).
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Descuento y totales */}
            <div className="space-y-3 border-t border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/30">
              <div className="flex items-center justify-between gap-3">
                <label
                  htmlFor="pos-desc"
                  className="text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Descuento (%) <span className="text-slate-400">· Máx {maxDiscount}%</span>
                </label>
                <input
                  id="pos-desc"
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={descuentoInput}
                  onChange={(e) => setDescuentoInput(e.target.value)}
                  className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right text-sm font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              {discountExceeded && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  Tu rol permite un descuento máximo de {maxDiscount}%.
                </p>
              )}

              <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>{fmtMoney(totals.subtotal, symbol)}</span>
                </div>
                {totals.descuentoMonto > 0 && (
                  <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                    <span>Descuento ({totals.descuentoPorcentaje}%)</span>
                    <span>-{fmtMoney(totals.descuentoMonto, symbol)}</span>
                  </div>
                )}
                {totals.baseCero > 0 && (
                  <div className="flex justify-between">
                    <span>Base 0%</span>
                    <span>{fmtMoney(totals.baseCero, symbol)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>
                    Base {config?.impuestoNombre ?? 'IVA'} ({totals.impuestoPorcentaje}%)
                  </span>
                  <span>{fmtMoney(totals.baseImponible, symbol)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{config?.impuestoNombre ?? 'IVA'}</span>
                  <span>{fmtMoney(totals.impuestoMonto, symbol)}</span>
                </div>
                <div className="flex items-baseline justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900 dark:border-slate-700 dark:text-white">
                  <span>TOTAL</span>
                  <span className="text-xl text-indigo-600 dark:text-indigo-400">
                    {fmtMoney(totals.total, symbol)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={!canCheckout}
                onClick={() => setCheckoutOpen(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CreditCard className="h-4 w-4" />
                <span>Cobrar {fmtMoney(totals.total, symbol)}</span>
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Modal: Selector de cliente */}
      {customerModalOpen && (
        <CustomerPickerModal
          defaultCustomer={defaultCustomer}
          canCreate={canCreateCustomer}
          onClose={() => setCustomerModalOpen(false)}
          onSelect={(customer) => {
            setSelectedCustomer(customer);
            setCustomerModalOpen(false);
            focusSearch();
          }}
        />
      )}

      {/* Modal: Cobro y pagos mixtos */}
      {checkoutOpen && selectedCustomer && (
        <CheckoutModal
          total={totals.total}
          currencySymbol={symbol}
          customer={selectedCustomer}
          tipoComprobante={tipoComprobante}
          descuentoPorcentaje={descuentoNum}
          cart={cart}
          onClose={() => setCheckoutOpen(false)}
          onCompleted={handleSaleCompleted}
        />
      )}

      {/* Modal: Comprobante post-venta */}
      {receipt && config && (
        <ReceiptModal
          receipt={receipt}
          businessName={config.nombreNegocio}
          currencySymbol={symbol}
          onClose={() => {
            setReceipt(null);
            focusSearch();
          }}
        />
      )}
    </div>
  );
}

function CustomerPickerModal({
  defaultCustomer,
  canCreate,
  onClose,
  onSelect,
}: {
  defaultCustomer: PosCustomerRef | null;
  canCreate: boolean;
  onClose: () => void;
  onSelect: (customer: PosCustomerRef) => void;
}) {
  const [mode, setMode] = useState<'search' | 'create'>('search');
  const [q, setQ] = useState('');
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tipoIdentificacion, setTipoIdentificacion] = useState<IdentificationType>('cedula');
  const [identificacion, setIdentificacion] = useState('');
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [correo, setCorreo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (mode !== 'search') return;
    let active = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
        const res = await apiFetch<{ ok: true; customers: CustomerRow[] }>(
          `/api/customers${qs}`
        );
        if (active) setCustomers(res.customers);
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Error al cargar clientes');
        }
      } finally {
        if (active) setLoading(false);
      }
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [q, mode]);

  async function handleQuickCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: true; customer: CustomerRow }>('/api/customers', {
        method: 'POST',
        body: JSON.stringify({
          tipoIdentificacion,
          identificacion,
          nombre,
          telefono: telefono || null,
          correo: correo || null,
        }),
      });
      onSelect({
        id: res.customer.id,
        tipoIdentificacion: res.customer.tipoIdentificacion,
        identificacion: res.customer.identificacion,
        nombre: res.customer.nombre,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo crear el cliente');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell
      title={mode === 'search' ? 'Seleccionar cliente' : 'Registrar cliente rápido'}
      onClose={onClose}
    >
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {mode === 'search' ? (
          <>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  autoFocus
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Buscar por nombre o cédula/RUC..."
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white"
                />
              </div>
              {canCreate && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('create');
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <UserPlus className="h-4 w-4" />
                  Nuevo
                </button>
              )}
            </div>

            {defaultCustomer && (
              <button
                type="button"
                onClick={() => onSelect(defaultCustomer)}
                className="flex w-full items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-left text-sm hover:bg-indigo-100/70 dark:border-indigo-900 dark:bg-indigo-950/40"
              >
                <span className="font-medium text-indigo-800 dark:text-indigo-200">
                  {defaultCustomer.nombre}
                </span>
                <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400">
                  {defaultCustomer.identificacion}
                </span>
              </button>
            )}

            <div className="max-h-72 divide-y divide-slate-200 overflow-y-auto rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {loading ? (
                <div className="flex items-center justify-center py-8 text-xs text-slate-500">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-500" />
                  Buscando clientes...
                </div>
              ) : customers.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  No se encontraron clientes.
                </p>
              ) : (
                customers.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      onSelect({
                        id: c.id,
                        tipoIdentificacion: c.tipoIdentificacion,
                        identificacion: c.identificacion,
                        nombre: c.nombre,
                      })
                    }
                    className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{c.nombre}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {IDENTIFICATION_LABELS[c.tipoIdentificacion] ?? c.tipoIdentificacion} ·{' '}
                        <span className="font-mono">{c.identificacion}</span>
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </>
        ) : (
          <form onSubmit={(e) => void handleQuickCreate(e)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="pos-cli-tipo" className={labelClass}>
                  Tipo de ID *
                </label>
                <select
                  id="pos-cli-tipo"
                  value={tipoIdentificacion}
                  onChange={(e) => setTipoIdentificacion(e.target.value as IdentificationType)}
                  className={inputClass}
                >
                  {IDENTIFICATION_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="pos-cli-id" className={labelClass}>
                  Número *
                </label>
                <input
                  id="pos-cli-id"
                  type="text"
                  required
                  maxLength={20}
                  value={identificacion}
                  onChange={(e) => setIdentificacion(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
            <div>
              <label htmlFor="pos-cli-nombre" className={labelClass}>
                Nombre / Razón social *
              </label>
              <input
                id="pos-cli-nombre"
                type="text"
                required
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="pos-cli-tel" className={labelClass}>
                  Teléfono
                </label>
                <input
                  id="pos-cli-tel"
                  type="text"
                  maxLength={30}
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="pos-cli-correo" className={labelClass}>
                  Correo
                </label>
                <input
                  id="pos-cli-correo"
                  type="email"
                  maxLength={120}
                  value={correo}
                  onChange={(e) => setCorreo(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode('search');
                }}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Volver
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Guardar y seleccionar
              </button>
            </div>
          </form>
        )}
      </div>
    </ModalShell>
  );
}

function CheckoutModal({
  total,
  currencySymbol,
  customer,
  tipoComprobante,
  descuentoPorcentaje,
  cart,
  onClose,
  onCompleted,
}: {
  total: number;
  currencySymbol: string;
  customer: PosCustomerRef;
  tipoComprobante: ReceiptType;
  descuentoPorcentaje: number;
  cart: CartItem[];
  onClose: () => void;
  onCompleted: (sale: SaleReceiptDetail) => void;
}) {
  const [payments, setPayments] = useState<PaymentRowDraft[]>([
    { id: 'p-1', metodo: 'efectivo', monto: total.toFixed(2), referencia: '' },
  ]);
  const [nota, setNota] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const received = useMemo(
    () => round2(payments.reduce((acc, p) => acc + (Number(p.monto) || 0), 0)),
    [payments]
  );
  const nonCashTotal = useMemo(
    () =>
      round2(
        payments
          .filter((p) => p.metodo !== 'efectivo')
          .reduce((acc, p) => acc + (Number(p.monto) || 0), 0)
      ),
    [payments]
  );

  const missing = Math.max(0, round2(total - received));
  const change = Math.max(0, round2(received - total));
  const nonCashExceeds = nonCashTotal > total + 0.0001;

  function updatePayment(id: string, patch: Partial<PaymentRowDraft>) {
    setPayments((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }

  function addPaymentRow() {
    const remaining = Math.max(0, round2(total - received));
    setPayments((prev) => [
      ...prev,
      {
        id: `p-${Date.now()}-${prev.length}`,
        metodo: 'tarjeta',
        monto: remaining > 0 ? remaining.toFixed(2) : '',
        referencia: '',
      },
    ]);
  }

  function removePaymentRow(id: string) {
    setPayments((prev) => (prev.length > 1 ? prev.filter((p) => p.id !== id) : prev));
  }

  function setQuickCash(amount: number) {
    setPayments([{ id: 'p-1', metodo: 'efectivo', monto: amount.toFixed(2), referencia: '' }]);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (nonCashExceeds) {
      setError('Los pagos distintos de efectivo no pueden superar el total.');
      return;
    }
    if (missing > 0) {
      setError(`Faltan ${fmtMoney(missing, currencySymbol)} para cubrir el total.`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: true; sale: SaleReceiptDetail }>('/api/pos/sales', {
        method: 'POST',
        body: JSON.stringify({
          clienteId: customer.id,
          tipoComprobante,
          descuentoPorcentaje,
          nota: nota.trim() || null,
          items: cart.map((item) => ({
            productoId: item.product.id,
            cantidad: item.cantidad,
          })),
          pagos: payments.map((p) => ({
            metodo: p.metodo,
            monto: Number(p.monto),
            referencia: p.referencia.trim() || null,
          })),
        }),
      });
      onCompleted(res.sale);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'No se pudo procesar la venta');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalShell title={`Cobrar ${RECEIPT_TYPE_LABELS[tipoComprobante]}`} onClose={onClose} wide>
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-indigo-50 px-4 py-3 dark:bg-indigo-950/40">
          <div>
            <p className="text-xs text-indigo-700 dark:text-indigo-300">
              Cliente: <strong>{customer.nombre}</strong>
            </p>
            <p className="text-[11px] text-indigo-600/80 dark:text-indigo-400">
              {cart.length} línea(s) · {RECEIPT_TYPE_LABELS[tipoComprobante]}
            </p>
          </div>
          <p className="text-2xl font-bold text-indigo-700 dark:text-indigo-300">
            {fmtMoney(total, currencySymbol)}
          </p>
        </div>

        {/* Atajos de efectivo rápido */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setQuickCash(total)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Exacto ({fmtMoney(total, currencySymbol)})
          </button>
          {[5, 10, 20, 50, 100].map((bill) => (
            <button
              key={bill}
              type="button"
              onClick={() => setQuickCash(bill)}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {currencySymbol}
              {bill}
            </button>
          ))}
        </div>

        {/* Líneas de pago */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Métodos de pago
            </span>
            <button
              type="button"
              onClick={addPaymentRow}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              <Plus className="h-3.5 w-3.5" />
              Pago mixto
            </button>
          </div>

          {payments.map((p, idx) => (
            <div
              key={p.id}
              className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-12 dark:border-slate-800"
            >
              <div className="sm:col-span-4">
                <select
                  value={p.metodo}
                  onChange={(e) =>
                    updatePayment(p.id, { metodo: e.target.value as PaymentMethod })
                  }
                  className={inputClass}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  autoFocus={idx === 0}
                  value={p.monto}
                  onChange={(e) => updatePayment(p.id, { monto: e.target.value })}
                  placeholder="0.00"
                  className={inputClass}
                />
              </div>
              <div className="flex gap-2 sm:col-span-5">
                <input
                  type="text"
                  maxLength={100}
                  value={p.referencia}
                  onChange={(e) => updatePayment(p.id, { referencia: e.target.value })}
                  placeholder={p.metodo === 'efectivo' ? 'Nota (opcional)' : 'Nro. voucher / ref.'}
                  className={inputClass}
                />
                {payments.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removePaymentRow(p.id)}
                    aria-label="Eliminar método de pago"
                    className="rounded-xl border border-slate-200 px-2.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center text-xs dark:bg-slate-800/40">
          <div>
            <p className="text-slate-500 dark:text-slate-400">Recibido</p>
            <p className="mt-0.5 text-sm font-semibold">{fmtMoney(received, currencySymbol)}</p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Faltante</p>
            <p
              className={`mt-0.5 text-sm font-semibold ${
                missing > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400'
              }`}
            >
              {fmtMoney(missing, currencySymbol)}
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Cambio / Vuelto</p>
            <p className="mt-0.5 text-sm font-bold text-emerald-600 dark:text-emerald-400">
              {fmtMoney(change, currencySymbol)}
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="pos-nota" className={labelClass}>
            Observación de la venta (opcional)
          </label>
          <input
            id="pos-nota"
            type="text"
            maxLength={255}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder="Ej. Entrega a domicilio / pedido telefónico"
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
            disabled={submitting || missing > 0 || nonCashExceeds}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Confirmar venta
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function ReceiptModal({
  receipt,
  businessName,
  currencySymbol,
  onClose,
}: {
  receipt: SaleReceiptDetail;
  businessName: string;
  currencySymbol: string;
  onClose: () => void;
}) {
  return (
    <ModalShell title="Venta registrada" onClose={onClose}>
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #pos-receipt-print, #pos-receipt-print * { visibility: visible; }
          #pos-receipt-print {
            position: fixed;
            inset: 0;
            width: 80mm;
            margin: 0 auto;
            padding: 12px;
            background: white;
            color: black;
            font-size: 11px;
          }
        }
      `}</style>

      <div className="space-y-4">
        <div
          id="pos-receipt-print"
          className="rounded-xl border border-slate-200 bg-white p-4 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
        >
          <div className="border-b border-dashed border-slate-300 pb-3 text-center dark:border-slate-700">
            <p className="text-sm font-bold">{businessName}</p>
            <p className="mt-0.5 uppercase">
              {RECEIPT_TYPE_LABELS[receipt.tipoComprobante]} #{receipt.numeroComprobante}
            </p>
            <p className="text-[10px] text-slate-500">{fmtDate(receipt.creadoEn)}</p>
          </div>

          <div className="space-y-0.5 border-b border-dashed border-slate-300 py-2.5 text-[11px] dark:border-slate-700">
            <p>
              <strong>Cliente:</strong> {receipt.clienteNombre}
            </p>
            <p>
              <strong>ID:</strong> {receipt.clienteIdentificacion}
            </p>
            <p>
              <strong>Cajero:</strong> {receipt.usuarioNombre}
            </p>
          </div>

          <div className="space-y-1.5 border-b border-dashed border-slate-300 py-2.5 dark:border-slate-700">
            {receipt.items.map((item) => (
              <div key={item.id} className="flex justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate">{item.nombreProducto}</p>
                  <p className="text-[10px] text-slate-500">
                    {item.cantidad} x {fmtMoney(item.precioUnitario, currencySymbol)}
                  </p>
                </div>
                <span className="shrink-0 font-semibold">
                  {fmtMoney(item.subtotalLinea, currencySymbol)}
                </span>
              </div>
            ))}
          </div>

          <div className="space-y-0.5 border-b border-dashed border-slate-300 py-2.5 dark:border-slate-700">
            <div className="flex justify-between">
              <span>Subtotal:</span>
              <span>{fmtMoney(receipt.subtotal, currencySymbol)}</span>
            </div>
            {receipt.descuentoMonto > 0 && (
              <div className="flex justify-between">
                <span>Desc ({receipt.descuentoPorcentaje}%):</span>
                <span>-{fmtMoney(receipt.descuentoMonto, currencySymbol)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>
                {receipt.impuestoNombre} ({receipt.impuestoPorcentaje}%):
              </span>
              <span>{fmtMoney(receipt.impuestoMonto, currencySymbol)}</span>
            </div>
            <div className="flex justify-between pt-1 text-sm font-bold">
              <span>TOTAL:</span>
              <span>{fmtMoney(receipt.total, currencySymbol)}</span>
            </div>
          </div>

          <div className="space-y-0.5 pt-2.5 text-[11px]">
            {receipt.pagos.map((p) => (
              <div key={p.id} className="flex justify-between">
                <span>
                  {PAYMENT_METHOD_LABELS[p.metodo]}
                  {p.referencia ? ` (${p.referencia})` : ''}:
                </span>
                <span>{fmtMoney(p.monto, currencySymbol)}</span>
              </div>
            ))}
            <div className="flex justify-between pt-1">
              <span>Recibido:</span>
              <span>{fmtMoney(receipt.montoRecibido, currencySymbol)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>Cambio:</span>
              <span>{fmtMoney(receipt.cambio, currencySymbol)}</span>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Printer className="h-4 w-4" />
            Imprimir
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Nueva venta
          </button>
        </div>
      </div>
    </ModalShell>
  );
}