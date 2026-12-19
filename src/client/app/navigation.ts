import {
  BarChart3,
  FileText,
  LayoutDashboard,
  Package,
  Settings,
  ShoppingCart,
  Truck,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { hasPermission, isAdmin, type ClientUser } from '../lib/api';

export type NavItem = {
  path: string;
  label: string;
  shortLabel?: string;
  icon: LucideIcon;
  fase: string;
  description: string;
  adminOnly?: boolean;
  permission?: string;
};

export const NAV_ITEMS: NavItem[] = [
  {
    path: '/',
    label: 'Inicio',
    icon: LayoutDashboard,
    fase: 'Fase 1',
    description: 'Resumen operativo, estado de sesión y accesos rápidos.',
  },
  {
    path: '/pos',
    label: 'Punto de Venta',
    shortLabel: 'POS',
    icon: ShoppingCart,
    fase: 'Fase 3',
    description: 'Cobro rápido, lector de código de barras, descuentos, IVA y tickets.',
    permission: 'pos.vender',
  },
  {
    path: '/caja',
    label: 'Control de Caja',
    shortLabel: 'Caja',
    icon: Wallet,
    fase: 'Fase 3',
    description: 'Apertura de turno, ingresos/egresos menores y cierre con arqueo.',
    permission: 'caja.propia',
  },
  {
    path: '/inventario',
    label: 'Inventario',
    icon: Package,
    fase: 'Fase 2',
    description: 'Categorías, productos, precios, stock mínimo y kardex de movimientos.',
    permission: 'productos.ver',
  },
  {
    path: '/clientes',
    label: 'Clientes',
    icon: Users,
    fase: 'Fase 2',
    description: 'Directorio con cédula/RUC, contacto e historial de compras.',
    permission: 'clientes.ver',
  },
  {
    path: '/facturacion',
    label: 'Facturación',
    icon: FileText,
    fase: 'Fase 3',
    description: 'Comprobantes emitidos, impresión térmica/A4, anulaciones y base para SRI.',
    permission: 'pos.vender',
  },
  {
    path: '/proveedores',
    label: 'Proveedores',
    icon: Truck,
    fase: 'Fase 2',
    description: 'Proveedores y registro de órdenes de compra que ingresan stock.',
    adminOnly: true,
  },
  {
    path: '/reportes',
    label: 'Reportes',
    icon: BarChart3,
    fase: 'Fase 4',
    description: 'Ventas, utilidades, auditoría y exportación a CSV/PDF.',
    adminOnly: true,
  },
  {
    path: '/usuarios',
    label: 'Usuarios',
    icon: UserCog,
    fase: 'Fase 2',
    description: 'Gestión de cuentas, roles Administrador/Cajero y bloqueo de acceso.',
    adminOnly: true,
  },
  {
    path: '/configuracion',
    label: 'Configuración',
    icon: Settings,
    fase: 'Fase 2',
    description: 'Datos del negocio, RUC, moneda, porcentaje de IVA y pie de ticket.',
    adminOnly: true,
  },
];

export function canAccessNavItem(item: NavItem, user: ClientUser): boolean {
  if (item.adminOnly) return isAdmin(user);
  if (item.permission) return hasPermission(user, item.permission);
  return true;
}