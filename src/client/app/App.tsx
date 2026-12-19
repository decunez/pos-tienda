import { lazy, Suspense, type ComponentType, type LazyExoticComponent } from 'react';
import { Loader2 } from 'lucide-react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from '../modules/auth/AuthContext';
import { AppLayout } from './AppLayout';
import { ModulePlaceholder } from './ModulePlaceholder';
import { canAccessNavItem, NAV_ITEMS } from './navigation';

const LoginPage = lazy(() =>
  import('../modules/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const DashboardPage = lazy(() =>
  import('./DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const ConfigPage = lazy(() =>
  import('../modules/config/ConfigPage').then((m) => ({ default: m.ConfigPage }))
);
const UsersPage = lazy(() =>
  import('../modules/users/UsersPage').then((m) => ({ default: m.UsersPage }))
);
const InventoryPage = lazy(() =>
  import('../modules/inventory/InventoryPage').then((m) => ({ default: m.InventoryPage }))
);
const CustomersPage = lazy(() =>
  import('../modules/customers/CustomersPage').then((m) => ({ default: m.CustomersPage }))
);
const SuppliersPage = lazy(() =>
  import('../modules/suppliers/SuppliersPage').then((m) => ({ default: m.SuppliersPage }))
);
const CashPage = lazy(() =>
  import('../modules/cash/CashPage').then((m) => ({ default: m.CashPage }))
);
const PosPage = lazy(() =>
  import('../modules/pos/PosPage').then((m) => ({ default: m.PosPage }))
);
const InvoicesPage = lazy(() =>
  import('../modules/invoices/InvoicesPage').then((m) => ({ default: m.InvoicesPage }))
);
const ReportsPage = lazy(() =>
  import('../modules/reports/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);

const MODULE_COMPONENTS: Record<string, LazyExoticComponent<ComponentType>> = {
  '/configuracion': ConfigPage,
  '/usuarios': UsersPage,
  '/inventario': InventoryPage,
  '/clientes': CustomersPage,
  '/proveedores': SuppliersPage,
  '/caja': CashPage,
  '/pos': PosPage,
  '/facturacion': InvoicesPage,
  '/reportes': ReportsPage,
};

function FullScreenLoader({ label }: { label: string }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-50 dark:bg-slate-950">
      <div className="flex items-center gap-2.5 text-sm text-slate-600 dark:text-slate-400">
        <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
        <span>{label}</span>
      </div>
    </div>
  );
}

function ModuleLoader() {
  return (
    <div className="flex items-center justify-center py-20 text-sm text-slate-500 dark:text-slate-400">
      <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-600" />
      <span>Cargando módulo...</span>
    </div>
  );
}

function AppRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return <FullScreenLoader label="Cargando sesión..." />;
  }

  if (!user) {
    return (
      <Suspense fallback={<FullScreenLoader label="Cargando acceso..." />}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
    );
  }

  const allowedModuleRoutes = NAV_ITEMS.filter(
    (item) => item.path !== '/' && canAccessNavItem(item, user)
  );

  return (
    <Routes>
      <Route path="/login" element={<Navigate to="/" replace />} />
      <Route path="/" element={<AppLayout />}>
        <Route
          index
          element={
            <Suspense fallback={<ModuleLoader />}>
              <DashboardPage />
            </Suspense>
          }
        />
        {allowedModuleRoutes.map((item) => {
          const ModuleComponent = MODULE_COMPONENTS[item.path];
          return (
            <Route
              key={item.path}
              path={item.path.slice(1)}
              element={
                ModuleComponent ? (
                  <Suspense fallback={<ModuleLoader />}>
                    <ModuleComponent />
                  </Suspense>
                ) : (
                  <ModulePlaceholder item={item} />
                )
              }
            />
          );
        })}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}