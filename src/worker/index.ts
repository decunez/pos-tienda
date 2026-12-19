import { sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { createDb } from './db';
import { authRoutes } from './modules/auth/routes';
import { cashRoutes } from './modules/cash/routes';
import { configRoutes } from './modules/config/routes';
import { customersRoutes } from './modules/customers/routes';
import { inventoryRoutes } from './modules/inventory/routes';
import { invoicesRoutes } from './modules/invoices/routes';
import { posRoutes } from './modules/pos/routes';
import { reportsRoutes } from './modules/reports/routes';
import { suppliersRoutes } from './modules/suppliers/routes';
import { usersRoutes } from './modules/users/routes';
import type { AppEnv } from './types';

const app = new Hono<AppEnv>();

app.use('/api/*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Cache-Control', 'no-store');
});

app.get('/api/health', async (c) => {
  try {
    const db = createDb(c.env.TIDB_DATABASE_URL);
    await db.execute(sql`SELECT 1`);
    return c.json({ ok: true, db: 'connected' });
  } catch (error) {
    console.error('Error de conexión a TiDB:', error);
    return c.json({ ok: false, error: 'No se pudo conectar a la base de datos' }, 500);
  }
});

app.route('/api/auth', authRoutes);
app.route('/api/config', configRoutes);
app.route('/api/users', usersRoutes);
app.route('/api/inventory', inventoryRoutes);
app.route('/api/customers', customersRoutes);
app.route('/api/suppliers', suppliersRoutes);
app.route('/api/cash', cashRoutes);
app.route('/api/pos', posRoutes);
app.route('/api/invoices', invoicesRoutes);
app.route('/api/reports', reportsRoutes);

app.onError((err, c) => {
  console.error('Error no controlado:', err);
  return c.json({ ok: false, error: 'Error interno del servidor' }, 500);
});

export default app;