/**
 * Exports (SPEC §6.10): transactions for CSV, fetched a month at a time (small responses, at
 * most 4 requests at once), and the backup's table pages. The files are built in lib/csv.ts and
 * core backupSql; nothing heavy runs in the Worker (R19).
 */
import {
  EXPORT_TABLES,

  lastDayOfMonth,
  monthsBetween,
  type ExportPage,
  type ExportedTable,
  type Transaction,
  type TransactionQuery,
} from '@mm/core';
import { request } from './api';

const CONCURRENCY = 4;

async function pool<T, R>(items: readonly T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await run(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  return results;
}

/**
 * Every transaction a list shows (`month`, or `from`–`to`, plus filters), oldest first. A range is
 * read month by month; without a month or range (a label's list) it's one request.
 */
export async function fetchTransactionsForExport(
  query: Omit<TransactionQuery, 'limit'>,
): Promise<Transaction[]> {
  const { month, from, to, ...filters } = query;
  let slices: TransactionQuery[];
  if (from && to) {
    slices = monthsBetween(from.slice(0, 7), to.slice(0, 7)).map((m) => ({
      ...filters,
      from: `${m}-01` < from ? from : `${m}-01`,
      to: lastDayOfMonth(m) > to ? to : lastDayOfMonth(m),
    }));
  } else if (month) {
    slices = [{ ...filters, month }];
  } else {
    slices = [{ ...filters, ...(from ? { from } : {}), ...(to ? { to } : {}) }];
  }
  const pages = await pool(slices, (q) =>
    request<Transaction[]>('GET', '/transactions', { query: { ...q } }),
  );
  return pages
    .flat()
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.createdAt.localeCompare(b.createdAt) ||
        a.id.localeCompare(b.id),
    );
}

/** The months from `from` to the current month, for "Export all transactions". */
export function rangeToNow(from: string, current: string): { from: string; to: string } {
  const first = from <= current ? from : current;
  return { from: `${first}-01`, to: lastDayOfMonth(current) };
}

/** Every table, page by page (soft-deleted rows included), for the backup file. */
export async function fetchBackupTables(
  onProgress?: (table: string, rows: number) => void,
): Promise<ExportedTable[]> {
  const tables: ExportedTable[] = [];
  for (const table of EXPORT_TABLES) {
    const t: ExportedTable = { table, columns: [], rows: [] };
    let after = '';
    for (;;) {
      const page = await request<ExportPage>('GET', `/export/${table}`, {
        query: { after: after || undefined },
      });
      t.columns = page.columns;
      t.rows.push(...page.rows);
      onProgress?.(table, t.rows.length);
      if (!page.next) break;
      after = page.next;
    }
    tables.push(t);
  }
  return tables;
}

