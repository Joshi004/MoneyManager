/**
 * MoneyManager API Worker (Hono). Serves `/api/*`; the web app is served as static assets
 * (wrangler.jsonc `assets`). Every `/api` request passes the Access login check first.
 * Routes stay thin: validate with core Zod schemas → query with Drizzle → core functions (R16).
 */
import { Hono } from 'hono';
import type { AppEnv } from './env';
import { requireAccess } from './lib/auth';
import { handleError, handleNotFound } from './lib/errors';
import { accountsRoute } from './routes/accounts';
import { categoriesRoute } from './routes/categories';
import { healthRoute } from './routes/health';
import { settingsRoute } from './routes/settings';
import { summaryRoute } from './routes/summary';
import { transactionsRoute } from './routes/transactions';

const app = new Hono<AppEnv>();

app.use('/api/*', requireAccess());
app.route('/api/health', healthRoute);
app.route('/api/accounts', accountsRoute);
app.route('/api/categories', categoriesRoute);
app.route('/api/transactions', transactionsRoute);
app.route('/api/summary', summaryRoute);
app.route('/api/settings', settingsRoute);

app.onError(handleError);
app.notFound(handleNotFound);

export default app;
