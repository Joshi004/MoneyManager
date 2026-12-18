/**
 * `GET /api/portfolio` (SPEC §6.6 "Portfolio screen", v0.13): every holding with its figures,
 * the totals, shares and allocation from `buildPortfolio`, at each instrument's latest price.
 */
import { buildPortfolio, type PortfolioView } from '@mm/core';
import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { getDb } from '../lib/db';
import { dividendTotals, loadPortfolio } from '../lib/portfolio';
import { readSettings } from '../lib/settings';

export const portfolioRoute = new Hono<AppEnv>();

portfolioRoute.get('/', async (c) => {
  const db = getDb(c.env.DB);
  const { baseCurrency } = await readSettings(db);
  const [loaded, dividends] = await Promise.all([
    loadPortfolio(db),
    dividendTotals(db, baseCurrency, baseCurrency),
  ]);
  const portfolio = buildPortfolio(loaded.inputs, baseCurrency);
  const meta = new Map(loaded.instruments.map((i) => [i.id, i]));
  const view: PortfolioView = {
    ...portfolio,
    holdings: portfolio.holdings.map((h) => {
      const i = meta.get(h.instrumentId)!;
      const price = loaded.prices.get(h.instrumentId);
      return {
        ...h,
        symbol: i.symbol,
        amfiCode: i.amfiCode,
        archived: i.archivedAt !== null,
        priceDate: price?.date ?? null,
        priceSource: price?.source ?? null,
        dividends: dividends.get(h.instrumentId) ?? 0,
      };
    }),
  };
  return c.json(view);
});
