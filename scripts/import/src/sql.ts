/**
 * A batch → the SQL that applies it (run with `wrangler d1 execute --file`, no Worker CPU, R19).
 * Re-runs (SPEC v0.9): every row is upserted, on its stable id or on the table's natural key, and
 * gets the new `import_batch_id` with `deleted_at = NULL`; then rows of earlier batches that
 * didn't come back are soft-deleted (R15).
 */
import type { ImportBatch } from '@mm/core';

export type Value = string | number | boolean | null;

export const lit = (v: Value): string =>
  v === null
    ? 'NULL'
    : typeof v === 'boolean'
      ? v
        ? '1'
        : '0'
      : typeof v === 'number'
        ? Number.isSafeInteger(v)
          ? String(v)
          : fail(`Not a safe integer: ${v}`)
        : `'${v.replace(/'/g, "''")}'`;

function fail(message: string): never {
  throw new Error(message);
}

/**
 * INSERT … ON CONFLICT(<target>) DO UPDATE every column except created_at. `targetWhere` names a
 * partial unique index's condition, e.g. `deleted_at IS NULL`; `keep` the columns an existing row
 * keeps.
 */
export function upsert(
  table: string,
  row: Record<string, Value>,
  target: readonly string[],
  targetWhere?: string,
  keep: readonly string[] = [],
): string {
  const cols = Object.keys(row);
  const updates = cols
    .filter((c) => c !== 'created_at' && !target.includes(c) && !keep.includes(c))
    .map((c) => `${c} = excluded.${c}`);
  return (
    `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((c) => lit(row[c]!)).join(', ')})` +
    ` ON CONFLICT(${target.join(', ')})${targetWhere ? ` WHERE ${targetWhere}` : ''}` +
    ` DO UPDATE SET ${updates.join(', ')};`
  );
}

/** Tables the import writes, in dependency order (labels before their links, …). */
export const IMPORT_TABLES = [
  'accounts',
  'account_snapshots',
  'month_closes',
  'month_rates',
  'labels',
  'transactions',
  'transaction_labels',
] as const;

export interface BatchMeta {
  batchId: string;
  now: string;
  startedAt: string;
  sourceHashes: Record<string, string>;
}

export function batchCounts(batch: ImportBatch): Record<string, number> {
  return {
    accounts: batch.accounts.length,
    account_snapshots: batch.snapshots.length,
    month_closes: batch.closes.length,
    month_rates: batch.monthRates.length,
    labels: batch.labels.length,
    transactions: batch.transactions.length,
    transaction_labels: batch.transactionLabels.length,
  };
}

export function batchSql(batch: ImportBatch, meta: BatchMeta): string {
  const { batchId, now } = meta;
  const std = { import_batch_id: batchId, created_at: now, updated_at: now, deleted_at: null };
  const out: string[] = [
    '-- MoneyManager history import (Phase 5). Generated; private data (R10): never commit.',
  ];

  for (const a of batch.accounts) {
    out.push(
      upsert(
        'accounts',
        {
          id: a.id,
          name: a.name,
          type: a.type,
          institution: null,
          currency: a.currency,
          last4: null,
          opening_balance: 0,
          opening_date: a.openingDate,
          status: a.status,
          closed_on: a.closedOn,
          notes: null,
          hide_balance: a.hideBalance,
          ...std,
        },
        ['id'],
        undefined,
        // Reset balance may have corrected it (SPEC §6.5, v0.59).
        ['opening_balance'],
      ),
    );
  }
  // `corrected_balance` isn't written, so an account's corrected starting balance stays.
  for (const s of batch.snapshots) {
    out.push(
      upsert(
        'account_snapshots',
        {
          id: s.id,
          month: s.month,
          account_id: s.accountId,
          balance: s.balance,
          source: 'import',
          ...std,
        },
        ['month', 'account_id'],
      ),
    );
  }
  for (const c of batch.closes) {
    const f = c.figures;
    out.push(
      upsert(
        'month_closes',
        {
          id: c.id,
          month: c.month,
          status: 'locked',
          kind: 'snapshot_only',
          figures_json: null,
          total_cash: f?.totalCash ?? null,
          income: f?.income ?? null,
          counted_expense: f?.countedExpense ?? null,
          net_invested: f?.netInvested ?? null,
          fx_effect: f ? 0 : null,
          unaccounted_spend: f?.unaccountedSpend ?? null,
          legacy_total_cash: f?.totalCash ?? null,
          total_reduction: f?.totalReduction ?? null,
          deficit: f?.deficit ?? null,
          asset_value: f?.assetValue ?? null,
          fixed_income: f?.fixedIncome ?? null,
          other_income: f?.otherIncome ?? null,
          invested: f?.invested ?? null,
          extracted: f?.extracted ?? null,
          sheet_counted_expense: f?.sheetCountedExpense ?? null,
          realized_passive_income: null,
          market_gain: f?.marketGain ?? null,
          combined_into: c.combinedInto,
          notes: c.notes,
          locked_at: now,
          unlock_log_json: '[]',
          ...std,
        },
        ['month'],
      ),
    );
  }
  for (const r of batch.monthRates) {
    out.push(
      upsert(
        'month_rates',
        {
          id: r.id,
          month: r.month,
          currency: r.currency,
          closing_rate: r.closingRate,
          closing_source: 'owner',
          rate_date: r.rateDate,
          opening_rate: null,
          ...std,
        },
        ['month', 'currency'],
      ),
    );
  }
  for (const l of batch.labels) {
    out.push(upsert('labels', { id: l.id, name: l.name, ...std }, ['id']));
  }
  for (const t of batch.transactions) {
    out.push(
      upsert(
        'transactions',
        {
          id: t.id,
          date: t.date,
          type: t.type,
          status: 'confirmed',
          source: 'import',
          account_id: t.accountId,
          currency: t.currency,
          amount: t.amount,
          counter_account_id: null,
          counter_amount: null,
          category_id: t.categoryId,
          merchant: null,
          note: t.note,
          ref_no: null,
          location: null,
          original_amount: t.originalAmount,
          original_currency: t.originalCurrency,
          base_amount: t.baseAmount,
          fx_rate: null,
          base_rate: null,
          counter_base_amount: null,
          amount_is_estimate: false,
          is_adjustment: t.isAdjustment,
          ...std,
        },
        ['id'],
      ),
    );
  }
  for (const tl of batch.transactionLabels) {
    out.push(
      upsert(
        'transaction_labels',
        { id: tl.id, transaction_id: tl.transactionId, label_id: tl.labelId, ...std },
        ['transaction_id', 'label_id'],
      ),
    );
  }

  // Rows of earlier batches that didn't come back: soft-deleted (children first).
  for (const table of [...IMPORT_TABLES].reverse()) {
    out.push(
      `UPDATE ${table} SET deleted_at = ${lit(now)}, updated_at = ${lit(now)}` +
        ` WHERE import_batch_id IS NOT NULL AND import_batch_id <> ${lit(batchId)} AND deleted_at IS NULL;`,
    );
  }

  // An owed part (SPEC §6.2) goes with the payment it belongs to.
  out.push(
    `UPDATE transactions SET deleted_at = ${lit(now)}, updated_at = ${lit(now)}` +
      ` WHERE deleted_at IS NULL AND part_of_id IN (SELECT id FROM transactions WHERE deleted_at IS NOT NULL);`,
  );

  out.push(
    `INSERT INTO import_batches (id, kind, source_hashes_json, started_at, finished_at, counts_json, status, created_at, updated_at, deleted_at) VALUES (${[
      batchId,
      'history',
      JSON.stringify(meta.sourceHashes),
      meta.startedAt,
      now,
      JSON.stringify(batchCounts(batch)),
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
