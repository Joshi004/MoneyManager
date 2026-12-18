/**
 * What the portfolio import checks in the target database, before and after applying (7.5).
 * Pure functions over query results, unit-tested without a database.
 */
import type { PortfolioBatch } from '@mm/core';
import { PORTFOLIO_TABLES, portfolioCounts } from './sql';

export interface PortfolioTargetState {
  /** How many of the four investment tables exist (migration 0005). */
  tables: number;
  /** Live instruments added in the app (not by an import). */
  ownInstruments: { type: string; symbol: string | null; amfi_code: string | null }[];
  /** Live trades added in the app. */
  ownTrades: number;
}

export const PORTFOLIO_TARGET_QUERIES = {
  tables: `SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN (${PORTFOLIO_TABLES.map((t) => `'${t}'`).join(', ')})`,
  ownInstruments:
    'SELECT type, symbol, amfi_code FROM instruments WHERE import_batch_id IS NULL AND deleted_at IS NULL',
  ownTrades:
    'SELECT COUNT(*) AS n FROM trades WHERE import_batch_id IS NULL AND deleted_at IS NULL',
};

/** Refusals (errors) and warnings before writing a batch. */
export function checkPortfolioTarget(
  batch: PortfolioBatch,
  state: PortfolioTargetState,
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (state.tables < PORTFOLIO_TABLES.length) {
    errors.push(
      'The database has no investment tables: apply migration 0005 first (pnpm db:migrate:local).',
    );
    return { errors, warnings };
  }
  const symbols = new Set(batch.instruments.map((i) => i.symbol).filter(Boolean));
  const codes = new Set(batch.instruments.map((i) => i.amfiCode).filter(Boolean));
  for (const i of state.ownInstruments) {
    if (i.type === 'equity' && i.symbol && symbols.has(i.symbol)) {
      errors.push(`${i.symbol} was added in the app already: archive or delete it first.`);
    }
    if (i.amfi_code && codes.has(i.amfi_code)) {
      errors.push(`AMFI scheme ${i.amfi_code} was added in the app already: delete it first.`);
    }
  }
  if (state.ownTrades > 0) {
    warnings.push(`${state.ownTrades} trade(s) recorded in the app are kept as they are.`);
  }
  return { errors, warnings };
}

export const PORTFOLIO_READ_BACK_QUERIES = {
  counts: (batchId: string) =>
    `SELECT ${PORTFOLIO_TABLES.map(
      (t) =>
        `(SELECT COUNT(*) FROM ${t} WHERE import_batch_id = '${batchId}' AND deleted_at IS NULL) AS ${t}`,
    ).join(', ')}`,
  folios: (batchId: string) =>
    `SELECT folio_id, COALESCE(SUM(quantity), 0) AS quantity, SUM(amount) AS amount, COUNT(*) AS n FROM trades WHERE import_batch_id = '${batchId}' AND deleted_at IS NULL GROUP BY folio_id`,
};

/** Compare what D1 holds for the batch with the batch; differences as messages (no amounts). */
export function comparePortfolioReadBack(
  batch: PortfolioBatch,
  counts: Record<string, number>,
  folios: { folio_id: string; quantity: number; amount: number; n: number }[],
): string[] {
  const out: string[] = [];
  for (const [table, n] of Object.entries(portfolioCounts(batch))) {
    const got = counts[table] ?? 0;
    if (got !== n) out.push(`${table}: ${got} rows in the database, ${n} in the batch.`);
  }
  const want = new Map<string, { quantity: number; amount: number; n: number }>();
  for (const t of batch.trades) {
    const v = want.get(t.folioId) ?? { quantity: 0, amount: 0, n: 0 };
    want.set(t.folioId, {
      quantity: v.quantity + (t.quantity ?? 0),
      amount: v.amount + t.amount,
      n: v.n + 1,
    });
  }
  const got = new Map(folios.map((f) => [f.folio_id, f]));
  const label = new Map(
    batch.folios.map((f) => [
      f.id,
      `${batch.instruments.find((i) => i.id === f.instrumentId)?.name ?? f.instrumentId} (${f.platform})`,
    ]),
  );
  for (const [folioId, w] of want) {
    const g = got.get(folioId);
    if (!g || g.quantity !== w.quantity || g.amount !== w.amount || g.n !== w.n) {
      out.push(`${label.get(folioId)}: the database's trades don't match the batch.`);
    }
  }
  return out;
}
