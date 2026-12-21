/**
 * Stock price job (PLAN 8.1; SPEC §6.6, §7.6): on demand (Investments › Update prices, or System
 * status; no Cron Trigger, SPEC v0.16), the latest close of every stock that isn't archived, from
 * Yahoo Finance's last five trading days, becomes its current price (v0.17) unless the current
 * one is newer or entered by hand for the same day.
 */
import { yahooSymbol } from '@mm/core';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { instruments } from '../db/schema';
import type { Bindings } from '../env';
import { getDb } from '../lib/db';
import { fetchYahooCloses } from '../lib/price-sources';
import { storeFetchedPrices, type FetchedPriceRow } from '../lib/prices';

export async function stockPricesJob(env: Bindings): Promise<string> {
  const stocks = await getDb(env.DB)
    .select({ id: instruments.id, symbol: instruments.symbol })
    .from(instruments)
    .where(
      and(
        eq(instruments.type, 'equity'),
        isNull(instruments.archivedAt),
        isNull(instruments.deletedAt),
      ),
    )
    .orderBy(asc(instruments.symbol));
  if (stocks.length === 0) return 'No stocks to price.';

  const symbols = stocks.map((s) => yahooSymbol(s.symbol!));
  const { closes, failures, unanswered } = await fetchYahooCloses(symbols, env);

  const rows: FetchedPriceRow[] = [];
  const unknown: string[] = [];
  const noCloses: string[] = [];
  let latest = '';
  stocks.forEach((stock, i) => {
    const prices = closes.get(symbols[i]!);
    if (prices === undefined) {
      // A symbol of a failed request is reported with the failure, not as unknown.
      if (!unanswered.has(symbols[i]!)) unknown.push(stock.symbol!);
      return;
    }
    // The latest close becomes the current price (SPEC v0.17); the earlier days only cover a
    // holiday or a close Yahoo hasn't filled in yet.
    const last = prices.at(-1);
    if (!last) {
      noCloses.push(stock.symbol!);
      return;
    }
    rows.push({ instrumentId: stock.id, date: last.date, price: last.price });
    if (last.date > latest) latest = last.date;
  });
  if (rows.length === 0) {
    const reasons = [
      ...failures,
      unknown.length ? `not found: ${unknown.join(', ')}` : '',
      noCloses.length ? `no recent closes: ${noCloses.join(', ')}` : '',
    ].filter(Boolean);
    throw new Error(`No stock prices from Yahoo Finance (${reasons.join('; ')})`);
  }

  const changed = await storeFetchedPrices(env.DB, rows);
  const parts = [
    `${rows.length} of ${stocks.length} stocks priced, latest close ${latest}: ${changed} updated.`,
  ];
  if (unknown.length) parts.push(`Yahoo Finance doesn't know: ${unknown.join(', ')}.`);
  if (noCloses.length) parts.push(`No recent closes: ${noCloses.join(', ')}.`);
  if (failures.length) parts.push(`Failed requests: ${failures.join('; ')}.`);
  return parts.join(' ');
}
