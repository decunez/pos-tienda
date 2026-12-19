import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  FolderPlus,
  History,
  Loader2,
  Package,
  Pencil,
  Plus,
  Search,
  Tags,
} from 'lucide-react';
import type { ConfigData } from '../../../shared/admin';
import type {
  CategoryRow,
  InventorySummary,
  ProductRow,
} from '../../../shared/inventory';
import { ApiError, apiFetch, isAdmin } from '../../lib/api';
import { useAuth } from '../auth/AuthContext';
import {
  CategoryModal,
  KardexModal,
  ProductModal,
  StockMovementModal,
} from './InventoryModals';

export function InventoryPage() {
  const { user } = useAuth();
  const admin = user ? isAdmin(user) : false;

  const [tab, setTab] = useState<'productos' | 'categorias'>('productos');
  const [summary, setSummary] = useState<InventorySummary>({
    totalProductos: 0,
    productosActivos: 0,
    stockBajo: 0,
    sinStock: 0,
    categoriasActivas: 0,
  });
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [currencySymbol, setCurrencySymbol] = useState('$');
  const [taxName, setTaxName] = useState('IVA');

  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [showInactive, setShowInactive] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Modales
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductRow | null>(null);
  const [movingProduct, setMovingProduct] = useState<ProductRow | null>(null);
  const [kardexProduct, setKardexProduct] = useState<ProductRow | null>(null);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryRow | null>(null);

  // Debounce simple para búsqueda
  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(searchInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadMeta = useCallback(async () => {
    try {
      const catQuery = admin ? '?incluirInactivas=1' : '';
      const [sumRes, catRes, cfgRes] = await Promise.all([
        apiFetch<{ ok: true; summary: InventorySummary }>('/api/inventory/summary'),
        apiFetch<{ ok: true; categories: CategoryRow[] }>(
          `/api/inventory/categories${catQuery}`
        ),
        apiFetch<{ ok: true; config: ConfigData }>('/api/config'),
      ]);
      setSummary(sumRes.summary);
      setCategories(catRes.categories);
      setCurrencySymbol(cfgRes.config.simboloMoneda);
      setTaxName(
        cfgRes.config.impuestoPorcentaje > 0
          ? `${cfgRes.config.impuestoNombre} ${cfgRes.config.impuestoPorcentaje}%`
          : cfgRes.config.impuestoNombre
      );
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Error al cargar datos del catálogo',
      });
    }
  }, [admin]);

  const loadProducts = useCallback(async () => {
    setRefreshing(true);
    try {
      const params = new URLSearchParams();
      if (searchTerm) params.set('q', searchTerm);
      if (categoryFilter) params.set('categoriaId', categoryFilter);
      if (onlyLowStock) params.set('stockBajo', '1');
      if (admin && showInactive) params.set('incluirInactivos', '1');
      const qs = params.toString();
      const res = await apiFetch<{ ok: true; products: ProductRow[] }>(
        `/api/inventory/products${qs ? `?${qs}` : ''}`
      );
      setProducts(res.products);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Error al cargar productos',
      });
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  }, [admin, categoryFilter, onlyLowStock, searchTerm, showInactive]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  function openNewProduct() {
    setEditingProduct(null);
    setProductModalOpen(true);
  }

  function openEditProduct(p: ProductRow) {
    setEditingProduct(p);
    setProductModalOpen(true);
  }

  function openNewCategory() {
    setEditingCategory(null);
    setCategoryModalOpen(true);
  }

  function openEditCategory(cat: CategoryRow) {
    setEditingCategory(cat);
    setCategoryModalOpen(true);
  }

  function stockBadge(p: ProductRow) {
    if (p.stockActual <= 0) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
          {p.stockActual} {p.unidadMedida}
        </span>
      );
    }
    if (p.stockActual <= p.stockMinimo) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
          <AlertTriangle className="h-3 w-3" />
          {p.stockActual} {p.unidadMedida}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
        {p.stockActual} {p.unidadMedida}
      </span>
    );
  }

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Inventario</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {admin
              ? 'Administra productos, categorías, precios, stock mínimo y Kardex.'
              : 'Consulta catálogo, precios, disponibilidad e historial de stock.'}
          </p>
        </div>

        {admin && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={openNewCategory}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FolderPlus className="h-4 w-4" />
              <span>Categoría</span>
            </button>
            <button
              type="button"
              onClick={openNewProduct}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              <span>Nuevo producto</span>
            </button>
          </div>
        )}
      </div>

      {/* Tarjetas de resumen */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Productos activos
          </p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight">
            {summary.productosActivos}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setTab('productos');
            setOnlyLowStock((prev) => !prev);
          }}
          className={`rounded-2xl border p-4 text-left transition ${
            onlyLowStock
              ? 'border-amber-400 bg-amber-50/70 dark:border-amber-700 dark:bg-amber-950/30'
              : 'border-slate-200 bg-white hover:border-amber-300 dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Stock bajo
          </p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight text-amber-600 dark:text-amber-400">
            {summary.stockBajo}
          </p>
        </button>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Sin stock
          </p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight text-rose-600 dark:text-rose-400">
            {summary.sinStock}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Categorías activas
          </p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight">
            {summary.categoriasActivas}
          </p>
        </div>
      </section>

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

      {/* Pestañas */}
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setTab('productos')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            tab === 'productos'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <Package className="h-4 w-4" />
          Productos
        </button>
        <button
          type="button"
          onClick={() => setTab('categorias')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            tab === 'categorias'
              ? 'bg-indigo-600 text-white'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <Tags className="h-4 w-4" />
          Categorías
        </button>
      </div>

      {tab === 'productos' ? (
        <div className="space-y-4">
          {/* Filtros */}
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar por nombre, código de barras o SKU..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3.5 pl-10 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-white"
              >
                <option value="">Todas las categorías</option>
                <option value="sin_categoria">Sin categoría</option>
                {categories
                  .filter((c) => c.activo)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
              </select>

              <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={onlyLowStock}
                  onChange={(e) => setOnlyLowStock(e.target.checked)}
                  className="h-4 w-4 rounded accent-amber-500"
                />
                <span>Stock bajo</span>
              </label>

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

          {/* Listado */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {loading ? (
              <div className="flex items-center justify-center py-16 text-sm text-slate-500">
                <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-500" />
                Cargando inventario...
              </div>
            ) : products.length === 0 ? (
              <div className="py-16 text-center">
                <Package className="mx-auto h-8 w-8 text-slate-400" />
                <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
                  No hay productos que coincidan
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {admin
                    ? 'Agrega tu primer producto o cambia los filtros.'
                    : 'Prueba con otro término de búsqueda o categoría.'}
                </p>
              </div>
            ) : (
              <>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                      <tr>
                        <th className="px-5 py-3.5">Producto / Código</th>
                        <th className="px-4 py-3.5">Categoría</th>
                        {admin && <th className="px-4 py-3.5 text-right">Costo</th>}
                        <th className="px-4 py-3.5 text-right">Precio venta</th>
                        <th className="px-4 py-3.5 text-center">Stock</th>
                        <th className="px-5 py-3.5 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {products.map((p) => (
                        <tr
                          key={p.id}
                          className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/30 ${
                            !p.activo ? 'opacity-60' : ''
                          }`}
                        >
                          <td className="px-5 py-3.5">
                            <p className="font-medium text-slate-900 dark:text-white">
                              {p.nombre}
                              {!p.activo && (
                                <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                                  Inactivo
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {[p.codigoBarras, p.sku].filter(Boolean).join(' · ') || 'Sin código'}
                              {p.aplicaImpuesto ? ` · +${taxName}` : ' · Exento'}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">
                            {p.categoriaNombre ?? '—'}
                          </td>
                          {admin && (
                            <td className="px-4 py-3.5 text-right text-slate-500 dark:text-slate-400">
                              {p.precioCompra !== null
                                ? `${currencySymbol}${p.precioCompra.toFixed(2)}`
                                : '—'}
                            </td>
                          )}
                          <td className="px-4 py-3.5 text-right font-semibold text-slate-900 dark:text-white">
                            {currencySymbol}
                            {p.precioVenta.toFixed(2)}
                          </td>
                          <td className="px-4 py-3.5 text-center">{stockBadge(p)}</td>
                          <td className="px-5 py-3.5">
                            <div className="flex justify-end gap-1.5">
                              {admin && (
                                <button
                                  type="button"
                                  onClick={() => setMovingProduct(p)}
                                  title="Ajustar stock"
                                  className="rounded-lg border border-slate-200 p-2 text-indigo-600 hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
                                >
                                  <ArrowUpDown className="h-4 w-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setKardexProduct(p)}
                                title="Ver Kardex"
                                className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                <History className="h-4 w-4" />
                              </button>
                              {admin && (
                                <button
                                  type="button"
                                  onClick={() => openEditProduct(p)}
                                  title="Editar producto"
                                  className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Vista móvil */}
                <div className="divide-y divide-slate-200 md:hidden dark:divide-slate-800">
                  {products.map((p) => (
                    <div key={p.id} className={`space-y-2.5 p-4 ${!p.activo ? 'opacity-60' : ''}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{p.nombre}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {p.categoriaNombre ?? 'Sin categoría'} ·{' '}
                            {p.codigoBarras || p.sku || 'Sin código'}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-semibold">
                          {currencySymbol}
                          {p.precioVenta.toFixed(2)}
                        </p>
                      </div>
                      <div className="flex items-center justify-between">
                        {stockBadge(p)}
                        <div className="flex gap-1.5">
                          {admin && (
                            <button
                              type="button"
                              onClick={() => setMovingProduct(p)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-indigo-600 dark:border-slate-700 dark:text-indigo-400"
                            >
                              Stock
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setKardexProduct(p)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                          >
                            Kardex
                          </button>
                          {admin && (
                            <button
                              type="button"
                              onClick={() => openEditProduct(p)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
                            >
                              Editar
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {categories.length === 0 ? (
            <div className="py-16 text-center">
              <Tags className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-200">
                Aún no hay categorías creadas
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className={`flex items-center justify-between gap-4 px-5 py-4 ${
                    !cat.activo ? 'opacity-60' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-white">
                      {cat.nombre}
                      {!cat.activo && (
                        <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                          Inactiva
                        </span>
                      )}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {cat.descripcion || 'Sin descripción'} · {cat.productCount} producto(s) activo(s)
                    </p>
                  </div>

                  {admin && (
                    <button
                      type="button"
                      onClick={() => openEditCategory(cat)}
                      className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      title="Editar categoría"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modales */}
      {productModalOpen && (
        <ProductModal
          product={editingProduct}
          categories={categories}
          currencySymbol={currencySymbol}
          taxName={taxName}
          onClose={() => setProductModalOpen(false)}
          onSaved={(_saved, isNew) => {
            setProductModalOpen(false);
            setBanner({
              type: 'ok',
              text: isNew ? 'Producto creado correctamente.' : 'Producto actualizado.',
            });
            void loadMeta();
            void loadProducts();
          }}
        />
      )}

      {movingProduct && (
        <StockMovementModal
          product={movingProduct}
          currencySymbol={currencySymbol}
          onClose={() => setMovingProduct(null)}
          onMoved={(updated) => {
            setMovingProduct(null);
            setBanner({
              type: 'ok',
              text: `Stock actualizado: ${updated.nombre} ahora tiene ${updated.stockActual} ${updated.unidadMedida}.`,
            });
            void loadMeta();
            void loadProducts();
          }}
        />
      )}

      {kardexProduct && (
        <KardexModal
          product={kardexProduct}
          admin={admin}
          currencySymbol={currencySymbol}
          onClose={() => setKardexProduct(null)}
        />
      )}

      {categoryModalOpen && (
        <CategoryModal
          category={editingCategory}
          onClose={() => setCategoryModalOpen(false)}
          onSaved={(_saved, isNew) => {
            setCategoryModalOpen(false);
            setBanner({
              type: 'ok',
              text: isNew ? 'Categoría creada correctamente.' : 'Categoría actualizada.',
            });
            void loadMeta();
            void loadProducts();
          }}
        />
      )}
    </div>
  );
}