/**
 * Daily exchange-rate job (PLAN 3.3): update the current rate of each tracked currency
 * (one row per currency, SPEC v0.5).
 */
import type { Bindings } from '../env';
import { getDb } from '../lib/db';
import { refreshRates } from '../lib/fx';
import { readSettings } from '../lib/settings';

export async function fxRatesJob(env: Bindings): Promise<string> {
  const db = getDb(env.DB);
  const { baseCurrency } = await readSettings(db);
  // Throws (the run fails) only when every source fails.
  const fetched = await refreshRates(db, env, baseCurrency);
  if (fetched.quotes.length === 0) return 'No currencies besides USD to fetch.';
  const date = fetched.quotes[0]!.date;
  const parts = [
    `Updated ${fetched.quotes.map((q) => q.currency).join(', ')} to the ${date} rates from ${fetched.source}.`,
  ];
  if (fetched.failures.length > 0) parts.push(`Fallback used (${fetched.failures.join('; ')}).`);
  return parts.join(' ');
}
