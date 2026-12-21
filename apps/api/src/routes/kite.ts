/**
 * The stock check against Kite (SPEC §6.6, v0.19; PLAN 8.3, 8.8). `GET /api/kite/login` sets a
 * short-lived state cookie and redirects to Kite; Kite redirects back to `GET /api/kite/callback`
 * with `request_token` and the state. The callback reads the holdings in that one request, ends
 * the Kite session, stores Kite's last prices as current prices, and redirects to the check page
 * with Kite's figures in the URL fragment, which never reaches a server: nothing else from Kite
 * is stored. The page sends them to `POST /api/kite/compare`, which compares them with the
 * app's trades as they are now, so the list updates after each Match Kite.
 */
import {
  KiteCheckSchema,
  compareWithKite,
  indiaToday,
  kitePriceDate,
  parseKiteHoldings,
  type KiteAppInstrument,
  type KiteCheck,
} from '@mm/core';
import { and, eq, isNull } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { instruments } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb } from '../lib/db';
import {
  FIXTURE_HOLDINGS,
  KiteError,
  kiteLoginUrl,
  randomState,
  readKiteHoldings,
  useKiteFixture,
  type KiteKeys,
} from '../lib/kite';
import { loadPortfolio } from '../lib/portfolio';
import { storeFetchedPrices } from '../lib/prices';
import { validate } from '../lib/validator';

export const kiteRoute = new Hono<AppEnv>();

const STATE_COOKIE = 'kite_state';
const COOKIE_PATH = '/api/kite';
// The Kite check page (UX_PLAN U4: was /portfolio/kite, which still redirects with the hash).
const PAGE = '/investments/kite';

function keys(c: Context<AppEnv>): KiteKeys | null {
  const apiKey = c.env.KITE_API_KEY?.trim();
  const apiSecret = c.env.KITE_API_SECRET?.trim();
  return apiKey && apiSecret ? { apiKey, apiSecret } : null;
}

/** Both routes are browser navigations: problems go to the check page, not into JSON. */
const toPage = (c: Context<AppEnv>, fragment: string) => c.redirect(`${PAGE}#${fragment}`, 302);
const pageError = (c: Context<AppEnv>, message: string) =>
  toPage(c, `error=${encodeURIComponent(message)}`);
const NOT_CONFIGURED = 'Kite is not configured: set KITE_API_KEY and KITE_API_SECRET';

kiteRoute.get('/login', (c) => {
  const fixture = useKiteFixture(c.env);
  const k = keys(c);
  if (!k && !fixture) return pageError(c, NOT_CONFIGURED);
  const state = randomState();
  setCookie(c, STATE_COOKIE, state, {
    path: COOKIE_PATH,
    httpOnly: true,
    sameSite: 'Lax',
    secure: new URL(c.req.url).protocol === 'https:',
    maxAge: 600,
  });
  if (fixture) {
    return c.redirect(`${COOKIE_PATH}/callback?request_token=fixture&state=${state}`, 302);
  }
  return c.redirect(kiteLoginUrl(k!.apiKey, state), 302);
});

kiteRoute.get('/callback', async (c) => {
  const fixture = useKiteFixture(c.env);
  const k = keys(c);
  if (!k && !fixture) return pageError(c, NOT_CONFIGURED);
  const expected = getCookie(c, STATE_COOKIE);
  deleteCookie(c, STATE_COOKIE, { path: COOKIE_PATH });
  const { state, request_token: requestToken, status } = c.req.query();
  if (!expected || state !== expected) {
    return pageError(c, 'This Kite login was not started here, or it expired. Check again.');
  }
  if (status && status !== 'success') return pageError(c, `The Kite login ended: ${status}`);
  if (!requestToken) return pageError(c, 'Kite sent no request token. Check again.');

  let rows: unknown[];
  try {
    rows = fixture ? FIXTURE_HOLDINGS : await readKiteHoldings(k!, requestToken);
  } catch (err) {
    if (err instanceof KiteError) return pageError(c, err.message);
    throw err;
  }
  const holdings = parseKiteHoldings(rows);
  const now = new Date();
  const date = kitePriceDate(now);

  // Kite's last prices become current prices under the usual rule (SPEC v0.19).
  const stocks = await getDb(c.env.DB)
    .select({ id: instruments.id, symbol: instruments.symbol, isin: instruments.isin })
    .from(instruments)
    .where(
      and(
        eq(instruments.type, 'equity'),
        isNull(instruments.archivedAt),
        isNull(instruments.deletedAt),
      ),
    );
  const bySymbol = new Map(stocks.map((s) => [s.symbol?.toUpperCase(), s.id]));
  const byIsin = new Map(stocks.filter((s) => s.isin).map((s) => [s.isin, s.id]));
  const priced = holdings.flatMap((h) => {
    const instrumentId = bySymbol.get(h.symbol) ?? (h.isin ? byIsin.get(h.isin) : undefined);
    return instrumentId && h.lastPrice ? [{ instrumentId, date, price: h.lastPrice }] : [];
  });
  const pricesUpdated = await storeFetchedPrices(c.env.DB, priced);

  const check: KiteCheck = { date: indiaToday(now), holdings, pricesUpdated };
  return toPage(c, `k=${encodeURIComponent(JSON.stringify(check))}`);
});

/** Kite's figures (from the check page) against the app's trades as they are now. */
kiteRoute.post(
  '/compare',
  validate('json', z.object({ holdings: KiteCheckSchema.shape.holdings })),
  async (c) => {
    const { holdings } = c.req.valid('json');
    const loaded = await loadPortfolio(getDb(c.env.DB));
    const inputs = new Map(loaded.inputs.map((i) => [i.instrumentId, i]));
    const app: KiteAppInstrument[] = loaded.instruments.map((i) => ({
      instrumentId: i.id,
      type: i.type,
      name: i.name,
      symbol: i.symbol,
      isin: i.isin,
      archived: i.archivedAt !== null,
      folios: (inputs.get(i.id)?.folios ?? []).map((f) => ({
        folioId: f.folioId,
        platform: f.platform,
        trades: f.trades,
      })),
    }));
    return c.json({ rows: compareWithKite(holdings, app) });
  },
);
