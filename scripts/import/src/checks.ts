/**
 * What the import checks in the target database, before and after applying (5.5.5, 5.5.7).
 * Pure functions over query results, so they're unit-tested without a database.
 */
import type { ImportBatch } from '@mm/core';
import { IMPORT_TABLES, batchCounts } from './sql';

export interface ExistingClose {
  month: string;
  status: string;
  import_batch_id: string | null;
}

export interface TargetState {
  closes: ExistingClose[];
  /** Names of live labels not created by an import. */
  ownLabels: string[];
  /** Names of live accounts not created by an import. */
  ownAccounts: string[];
  /** Live transactions not created by an import, dated in the imported period. */
  manualTransactions: number;
}

/** SQL for `TargetState` (each a plain read; no bound parameters needed). */
export const TARGET_QUERIES = {
  closes: 'SELECT month, status, import_batch_id FROM month_closes WHERE deleted_at IS NULL',
  ownLabels: 'SELECT name FROM labels WHERE import_batch_id IS NULL AND deleted_at IS NULL',
  ownAccounts: 'SELECT name FROM accounts WHERE import_batch_id IS NULL AND deleted_at IS NULL',
  manualTransactions: (from: string, to: string) =>
    `SELECT COUNT(*) AS n FROM transactions WHERE import_batch_id IS NULL AND deleted_at IS NULL AND date >= '${from}' AND date <= '${to}'`,
};

/** Refusals (errors) and warnings before writing a batch (SPEC §6.5, v0.9). */
export function checkTarget(
  batch: ImportBatch,
  state: TargetState,
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const batchMonths = new Set(batch.closes.map((c) => c.month));
  for (const c of state.closes) {
    if (c.import_batch_id === null) {
      if (batchMonths.has(c.month)) {
        errors.push(
          `${c.month} has a close of its own (not from an import): the import won't replace it.`,
        );
      }
    } else if (c.status !== 'locked') {
      errors.push(
        `${c.month} is an imported month that is unlocked: lock it first (a re-run would overwrite its edits).`,
      );
    } else if (!batchMonths.has(c.month)) {
      errors.push(
        `${c.month} was imported before but isn't in this import: check the cash sheet and lastMonth.`,
      );
    }
  }
  const ownLabels = new Set(state.ownLabels.map((n) => n.toLowerCase()));
  for (const l of batch.labels) {
    if (ownLabels.has(l.name.toLowerCase())) {
      errors.push(`A label named "${l.name}" already exists: rename or delete it first.`);
    }
  }
  const ownAccounts = new Set(state.ownAccounts.map((n) => n.toLowerCase()));
  for (const a of batch.accounts) {
    if (ownAccounts.has(a.name.toLowerCase())) {
      warnings.push(`An account named "${a.name}" already exists; the import adds its own.`);
    }
  }
  if (state.manualTransactions > 0) {
    warnings.push(
      `${state.manualTransactions} transaction(s) entered by hand are dated in the imported months; they're kept.`,
    );
  }
  return { errors, warnings };
}

export const READ_BACK_QUERIES = {
  /** One row of counts (D1 refuses long compound SELECTs, so no UNION ALL). */
  counts: (batchId: string) =>
    `SELECT ${IMPORT_TABLES.map(
      (t) =>
        `(SELECT COUNT(*) FROM ${t} WHERE import_batch_id = '${batchId}' AND deleted_at IS NULL) AS ${t}`,
    ).join(', ')}`,
  sums: (batchId: string) =>
    `SELECT substr(date, 1, 7) AS month, SUM(CASE type WHEN 'expense' THEN base_amount ELSE -base_amount END) AS total, COUNT(*) AS n FROM transactions WHERE import_batch_id = '${batchId}' AND deleted_at IS NULL GROUP BY month`,
};

/** Compare what D1 holds for the batch with the batch itself; differences as messages. */
export function compareReadBack(
  batch: ImportBatch,
  counts: Record<string, number>,
  sums: { month: string; total: number; n: number }[],
): string[] {
  const out: string[] = [];
  const expected = batchCounts(batch);
  for (const [tbl, n] of Object.entries(expected)) {
    const got = counts[tbl] ?? 0;
    if (got !== n) out.push(`${tbl}: ${got} rows in the database, ${n} in the batch.`);
  }
  const byMonth = new Map<string, { total: number; n: number }>();
  for (const t of batch.transactions) {
    const m = t.date.slice(0, 7);
    const v = byMonth.get(m) ?? { total: 0, n: 0 };
    byMonth.set(m, {
      total: v.total + (t.type === 'expense' ? t.baseAmount : -t.baseAmount),
      n: v.n + 1,
    });
  }
  const months = new Set([...byMonth.keys(), ...sums.map((s) => s.month)]);
  for (const m of [...months].sort()) {
    const want = byMonth.get(m) ?? { total: 0, n: 0 };
    const got = sums.find((s) => s.month === m) ?? { total: 0, n: 0 };
    if (got.total !== want.total || got.n !== want.n) {
      out.push(`${m}: the database's transactions don't match the batch.`);
    }
  }
  return out;
}
