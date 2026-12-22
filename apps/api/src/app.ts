/**
 * The MoneyManager API (Hono), mounted at `/api/*`; the web app is served as static assets
 * (wrangler.jsonc `assets`). Every `/api` request passes the Access login check first.
 * Routes stay thin: validate with core Zod schemas → query with Drizzle → core functions (R16).
 * The Worker entry (fetch + scheduled) is src/index.ts.
 */
import { Hono } from 'hono';
import type { AppEnv } from './env';
import { requireAccess } from './lib/auth';
import { handleError, handleNotFound } from './lib/errors';
import { accountsRoute } from './routes/accounts';
import { categoriesRoute } from './routes/categories';
import { categoryLimitsRoute } from './routes/category-limits';
import { foliosRoute } from './routes/folios';
import { fxRoute } from './routes/fx';
import { healthRoute } from './routes/health';
import { inboxRoute } from './routes/inbox';
import { instrumentsRoute } from './routes/instruments';
import { jobsRoute } from './routes/jobs';
import { kiteRoute } from './routes/kite';
import { labelsRoute } from './routes/labels';
import { monthsRoute } from './routes/months';
import { portfolioRoute } from './routes/portfolio';
import { exportRoute } from './routes/export';
import { reportsRoute } from './routes/reports';
import { settingsRoute } from './routes/settings';
import { spendingRoute } from './routes/spending';
import { summaryRoute } from './routes/summary';
import { tradesRoute } from './routes/trades';
import { transactionsRoute } from './routes/transactions';

export const app = new Hono<AppEnv>();

app.use('/api/*', requireAccess());
app.route('/api/health', healthRoute);
app.route('/api/accounts', accountsRoute);
app.route('/api/categories', categoriesRoute);
app.route('/api/category-limits', categoryLimitsRoute);
app.route('/api/transactions', transactionsRoute);
app.route('/api/inbox', inboxRoute);
app.route('/api/labels', labelsRoute);
app.route('/api/instruments', instrumentsRoute);
app.route('/api/folios', foliosRoute);
app.route('/api/trades', tradesRoute);
app.route('/api/portfolio', portfolioRoute);
app.route('/api/summary', summaryRoute);
app.route('/api/spending', spendingRoute);
app.route('/api/settings', settingsRoute);
app.route('/api/fx', fxRoute);
app.route('/api/jobs', jobsRoute);
app.route('/api/kite', kiteRoute);
app.route('/api/months', monthsRoute);
app.route('/api/reports', reportsRoute);
app.route('/api/export', exportRoute);

app.onError(handleError);
app.notFound(handleNotFound);

export default app;
