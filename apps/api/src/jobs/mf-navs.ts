/**
 * Fund NAV job (PLAN 8.2; SPEC §6.6, §7.6): on demand (Investments › Update prices, or System
 * status; no Cron Trigger, SPEC v0.16), the latest NAV of every fund that isn't archived becomes
 * its current price, with the NAV's own date (v0.17). mfapi.in first (one small request per
 * scheme); AMFI's daily file for the schemes mfapi didn't answer. A run that finds no newer NAV
 * still succeeds.
 */
import type { DatedPrice } from '@mm/core';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { instruments } from '../db/schema';
import type { Bindings } from '../env';
import { getDb } from '../lib/db';
import { fetchAmfiNavs, fetchMfapiLatest } from '../lib/price-sources';
import { storeFetchedPrices, type FetchedPriceRow } from '../lib/prices';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function mfNavsJob(env: Bindings): Promise<string> {
  const funds = await getDb(env.DB)
    .select({ id: instruments.id, name: instruments.name, code: instruments.amfiCode })
    .from(instruments)
    .where(
      and(
        eq(instruments.type, 'mf'),
        isNull(instruments.archivedAt),
        isNull(instruments.deletedAt),
      ),
    )
    .orderBy(asc(instruments.name));
  if (funds.length === 0) return 'No funds to price.';

  // mfapi.in, all schemes at once: a handful of ~300-byte requests.
  const found = new Map<string, DatedPrice>();
  const mfapiFailures: string[] = [];
  await Promise.all(
    funds.map(async (fund) => {
      try {
        const nav = await fetchMfapiLatest(fund.code!, env);
        if (nav) found.set(fund.id, nav);
        else mfapiFailures.push(`${fund.code}: unknown scheme`);
      } catch (e) {
        mfapiFailures.push(`${fund.code}: ${message(e)}`);
      }
    }),
  );

  // AMFI's file for whatever mfapi didn't answer.
  const rest = funds.filter((f) => !found.has(f.id));
  let fromAmfi = 0;
  let amfiFailure: string | null = null;
  if (rest.length > 0) {
    try {
      const navs = await fetchAmfiNavs(
        rest.map((f) => f.code!),
        env,
      );
      for (const fund of rest) {
        const nav = navs.get(fund.code!);
        if (nav) {
          found.set(fund.id, nav);
          fromAmfi += 1;
        }
      }
    } catch (e) {
      amfiFailure = message(e);
    }
  }

  const missing = funds.filter((f) => !found.has(f.id)).map((f) => `${f.name} (${f.code})`);
  if (found.size === 0) {
    const reasons = [`mfapi.in: ${mfapiFailures.sort().join(', ')}`];
    if (amfiFailure) reasons.push(`AMFI: ${amfiFailure}`);
    throw new Error(`No NAV found for any fund (${reasons.join('; ')})`);
  }

  const rows: FetchedPriceRow[] = [...found].map(([instrumentId, nav]) => ({
    instrumentId,
    ...nav,
  }));
  const changed = await storeFetchedPrices(env.DB, rows);
  const latest = rows.reduce((max, r) => (r.date > max ? r.date : max), '');
  const parts = [
    `${found.size} of ${funds.length} funds priced, latest NAV ${latest}: ${changed} updated.`,
  ];
  if (fromAmfi > 0) {
    parts.push(`${fromAmfi} from AMFI's file (mfapi.in: ${mfapiFailures.sort().join(', ')}).`);
  }
  if (missing.length > 0) {
    parts.push(`No NAV for: ${missing.join(', ')}${amfiFailure ? ` (AMFI: ${amfiFailure})` : ''}.`);
  }
  return parts.join(' ');
}
