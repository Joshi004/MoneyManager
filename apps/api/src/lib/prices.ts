/**
 * Storing fetched prices (SPEC §6.6, v0.14–v0.17; PLAN 8.1–8.2.2): each instrument has one live
 * row in `prices`, its current price, replaced when a fetched price passes `fetchedPriceReplaces`.
 */
import { fetchedPriceReplaces, newId, nowIso, type PriceSource } from '@mm/core';

export interface FetchedPriceRow {
  instrumentId: string;
  date: string;
  price: number;
}

/**
 * Make each fetched price the instrument's current price where the rule allows (a later date, or
 * the same date over a price that wasn't entered by hand), in one batch. Returns how many current
 * prices changed.
 *
 * Plain D1 statements rather than Drizzle: building statements in the Worker counts against the
 * request's ~10 ms of CPU (R19). A `batch()` counts as one query against D1's limit of 50 per
 * request, however many statements it holds (docs checked 2026-12-19).
 */
export async function storeFetchedPrices(
  d1: D1Database,
  rows: readonly FetchedPriceRow[],
): Promise<number> {
  if (rows.length === 0) return 0;
  const { results } = await d1
    .prepare(
      `SELECT instrument_id AS instrumentId, date, price, source FROM prices
       WHERE deleted_at IS NULL AND instrument_id IN (SELECT value FROM json_each(?1))`,
    )
    .bind(JSON.stringify(rows.map((r) => r.instrumentId)))
    .all<{ instrumentId: string; date: string; price: number; source: PriceSource }>();
  const current = new Map(results.map(({ instrumentId, ...p }) => [instrumentId, p]));

  const changed = rows.filter((r) => fetchedPriceReplaces(current.get(r.instrumentId), r));
  if (changed.length === 0) return 0;
  const now = nowIso();
  const statement = d1.prepare(
    `INSERT INTO prices (id, instrument_id, date, price, source, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, 'api', ?5, ?5)
     ON CONFLICT (instrument_id) WHERE deleted_at IS NULL DO UPDATE SET
       date = excluded.date, price = excluded.price, source = 'api', import_batch_id = NULL,
       updated_at = excluded.updated_at`,
  );
  await d1.batch(changed.map((r) => statement.bind(newId(), r.instrumentId, r.date, r.price, now)));
  return changed.length;
}
