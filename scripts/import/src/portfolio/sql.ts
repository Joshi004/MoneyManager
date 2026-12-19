/**
 * A portfolio batch → the SQL that applies it (`wrangler d1 execute --file`, no Worker CPU, R19).
 * Same re-run rules as the history import (SPEC v0.9): rows are upserted on their stable ids
 * (prices on the instrument's one live price, SPEC v0.17, so the sheet's price becomes the current
 * price, replacing one fetched or entered in the app) with the new `import_batch_id` and
 * `deleted_at = NULL`; then rows of earlier portfolio batches that didn't come back are
 * soft-deleted (R15). Other rows added in the app (no `import_batch_id`) are never touched.
 */
import type { PortfolioBatch } from '@mm/core';
import { lit, upsert } from '../sql';

/** Tables the portfolio import writes, parents first. */
export const PORTFOLIO_TABLES = ['instruments', 'folios', 'trades', 'prices'] as const;
export type PortfolioTable = (typeof PORTFOLIO_TABLES)[number];

export interface PortfolioBatchMeta {
  batchId: string;
  now: string;
  startedAt: string;
  sourceHashes: Record<string, string>;
}

export function portfolioCounts(batch: PortfolioBatch): Record<PortfolioTable, number> {
  return {
    instruments: batch.instruments.length,
    folios: batch.folios.length,
    trades: batch.trades.length,
    prices: batch.prices.length,
  };
}

export function portfolioSql(batch: PortfolioBatch, meta: PortfolioBatchMeta): string {
  const { batchId, now } = meta;
  const std = { import_batch_id: batchId, created_at: now, updated_at: now, deleted_at: null };
  const out: string[] = [
    '-- MoneyManager portfolio import (Phase 7). Generated; private data (R10): never commit.',
  ];
  for (const i of batch.instruments) {
    out.push(
      upsert(
        'instruments',
        {
          id: i.id,
          type: i.type,
          name: i.name,
          symbol: i.symbol,
          amfi_code: i.amfiCode,
          isin: i.isin,
          sector: i.sector,
          currency: i.currency,
          archived_at: null,
          notes: null,
          ...std,
        },
        ['id'],
      ),
    );
  }
  for (const f of batch.folios) {
    out.push(
      upsert(
        'folios',
        {
          id: f.id,
          instrument_id: f.instrumentId,
          platform: f.platform,
          folio_number: null,
          status: f.status,
          notes: null,
          ...std,
        },
        ['id'],
      ),
    );
  }
  for (const t of batch.trades) {
    out.push(
      upsert(
        'trades',
        {
          id: t.id,
          folio_id: t.folioId,
          date: t.date,
          kind: t.kind,
          adjustment_kind: t.adjustmentKind,
          quantity: t.quantity,
          price: t.price,
          amount: t.amount,
          charges: t.charges,
          transaction_id: null,
          notes: t.notes,
          ...std,
        },
        ['id'],
      ),
    );
  }
  for (const p of batch.prices) {
    out.push(
      upsert(
        'prices',
        {
          id: p.id,
          instrument_id: p.instrumentId,
          date: p.date,
          price: p.price,
          source: 'sheet',
          ...std,
        },
        ['instrument_id'],
        'deleted_at IS NULL',
      ),
    );
  }

  // Rows of earlier portfolio batches that didn't come back: soft-deleted (children first).
  for (const table of [...PORTFOLIO_TABLES].reverse()) {
    out.push(
      `UPDATE ${table} SET deleted_at = ${lit(now)}, updated_at = ${lit(now)}` +
        ` WHERE import_batch_id IS NOT NULL AND import_batch_id <> ${lit(batchId)} AND deleted_at IS NULL;`,
    );
  }

  out.push(
    `INSERT INTO import_batches (id, kind, source_hashes_json, started_at, finished_at, counts_json, status, created_at, updated_at, deleted_at) VALUES (${[
      batchId,
      'portfolio',
      JSON.stringify(meta.sourceHashes),
      meta.startedAt,
      now,
      JSON.stringify(portfolioCounts(batch)),
      'applied',
      now,
      now,
      null,
    ]
      .map(lit)
      .join(', ')});`,
  );
  return out.join('\n') + '\n';
}
