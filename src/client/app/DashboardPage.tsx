import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { CurrentCashResponse } from '../../shared/cash';
import type { InventorySummary } from '../../shared/inventory';
import { apiFetch, isAdmin } from '../lib/api';
import { useAuth } from '../modules/auth/AuthContext';
import { canAccessNavItem, NAV_ITEMS } from './navigation';

type TodaySalesSummary = {
  ok: true;
  totalVentas: number;
  cantidadVentas: number;
  simboloMoneda: string;
  scope: 'sucursal' | 'usuario';
};

export function DashboardPage() {
  const { user } = useAuth();
  const [inventorySummary, setInventorySummary] = useState<InventorySummary | null>(null);
  const [cashState, setCashState] = useState<CurrentCashResponse | null>(null);
  const [todaySales, setTodaySales] = useState<TodaySalesSummary | null>(null);

  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      const tzOffset = new Date().getTimezoneOffset();
      const [invRes, cashRes, salesRes] = await Promise.allSettled([
        apiFetch<{ ok: true; summary: InventorySummary }>('/api/inventory/summary'),
        apiFetch<CurrentCashResponse>('/api/cash/current'),
        apiFetch<TodaySalesSummary>(`/api/pos/today-summary?tzOffset=${tzOffset}`),
      ]);
      if (!active) return;
      if (invRes.status === 'fulfilled') setInventorySummary(invRes.value.summary);
      if (cashRes.status === 'fulfilled') setCashState(cashRes.value);
      if (salesRes.status === 'fulfilled') setTodaySales(salesRes.value);
    }
    void loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  if (!user) return null;

  const quickModules = NAV_ITEMS.filter(
    (item) => item.path !== '/' && canAccessNavItem(item, user)
  ).slice(0, 6);

  const cashValue = !cashState
    ? '—'
    : !cashState.shift
      ? 'Cerrada'
      : cashState.shift.resumenOculto || cashState.shift.montoEsperado === null
        ? 'Abierta'
        : `${cashState.simboloMoneda}${cashState.shift.montoEsperado.toFixed(2)}`;

  const cashHint = !cashState
    ? 'Cargando turno...'
    : !cashState.shift
      ? 'Abre un turno para vender'
      : cashState.shift.resumenOculto
        ? `Turno #${cashState.shift.id} · Arqueo ciego`
        : `Turno #${cashState.shift.id} abierto`;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm font-medium text-indigo-600 dark:text-indigo-400">
          Sesión activa
        </p>
        <h2 className="mt-1 text-2xl font-semibold tracking-tight">
          Hola, {user.nombre}
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Ingresaste como{' '}
          <span className="font-medium text-slate-700 dark:text-slate-200">
            {user.rolNombre}
          </span>{' '}
          ({user.correo}). Los módulos visibles se ajustan automáticamente a tus permisos.
        </p>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: 'Ventas del día',
            value: todaySales
              ? `${todaySales.simboloMoneda}${todaySales.totalVentas.toFixed(2)}`
              : '—',
            hint: todaySales
              ? `${todaySales.cantidadVentas} venta(s) · ${
                  todaySales.scope === 'sucursal' ? 'Sucursal' : 'Tus ventas'
                }`
              : 'Calculando...',
          },
          { label: 'Caja actual', value: cashValue, hint: cashHint },
          {
            label: 'Productos registrados',
            value: inventorySummary ? String(inventorySummary.productosActivos) : '—',
            hint: inventorySummary
              ? inventorySummary.stockBajo > 0
                ? `${inventorySummary.stockBajo} con stock bajo`
                : 'Stock al día'
              : 'Cargando catálogo...',
          },
          {
            label: 'Nivel de acceso',
            value: isAdmin(user) ? 'Total' : 'Operativo',
            hint: `Rol: ${user.rolNombre}`,
          },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {card.label}
            </p>
            <p className="mt-2 text-xl font-semibold tracking-tight">{card.value}</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{card.hint}</p>
          </div>
        ))}
      </section>

      <section>
        <h3 className="mb-3 text-sm font-semibold text-slate-700 dark:text-slate-300">
          Módulos disponibles para tu rol
        </h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {quickModules.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.path}
                to={item.path}
                className="group rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-indigo-300 hover:shadow-md hover:shadow-slate-200/50 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700 dark:hover:shadow-none"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700 transition group-hover:bg-indigo-600 group-hover:text-white dark:bg-slate-800 dark:text-slate-200">
                  <Icon className="h-5 w-5" />
                </div>
                <h4 className="mt-4 flex items-center gap-1.5 text-base font-semibold">
                  {item.label}
                  <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-indigo-500" />
                </h4>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {item.description}
                </p>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}