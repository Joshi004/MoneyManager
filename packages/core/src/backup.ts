/**
 * Download backup (SPEC §6.10, Phase 6): the browser reads every table page by page through
 * `GET /api/export/:table` and builds a data-only SQL dump with these pure functions. To restore:
 * apply the migrations to an empty database, then `wrangler d1 execute --file <backup>.sql`.
 */
import { z } from 'zod';

/**
 * The tables in a backup, parents before children. `job_runs` (a log) and `d1_migrations` (the
 * restore applies the migrations) are left out.
 */
export const EXPORT_TABLES = [
  'settings',
  'categories',
  'category_limits',
  'accounts',
  'labels',
  'import_batches',
  'instruments',
  'folios',
  'prices',
  'transactions',
  'trades',
  'transaction_labels',
  'raw_messages',
  'message_events',
  'statement_imports',
  'statement_lines',
  'account_snapshots',
  'month_closes',
  'month_rates',
  'month_prices',
  'fx_rates',
  'report_rates',
] as const;
export type ExportTable = (typeof EXPORT_TABLES)[number];

export const EXPORT_PAGE_MAX = 1000;

export const ExportQuerySchema = z.object({
  /** Rows with an id after this one (ids are UUIDv7 or fixed seed ids, ordered as text). */
  after: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(EXPORT_PAGE_MAX).optional(),
});

/** One page of a table: column names, rows as arrays, and the id to continue after (or null). */
export interface ExportPage {
  table: ExportTable;
  columns: string[];
  rows: (string | number | null)[][];
  next: string | null;
}

export interface ExportedTable {
  table: ExportTable;
  columns: string[];
  rows: (string | number | null)[][];
}

/** A value as an SQL literal: NULL, an integer or decimal, or a quoted string ('' escapes '). */
export function sqlLiteral(value: unknown): string {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new RangeError(`Not a finite number: ${value}`);
    return String(value);
  }
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'bigint') return value.toString();
  return `'${String(value).replaceAll("'", "''")}'`;
}

const ident = (name: string) => `"${name.replaceAll('"', '""')}"`;

/**
 * The SQL dump: a header, `PRAGMA defer_foreign_keys` (a category may come before its parent),
 * then one INSERT per row, table by table in EXPORT_TABLES order.
 */
export function backupSql(tables: readonly ExportedTable[], createdAt: string): string {
  const order = new Map<string, number>(EXPORT_TABLES.map((t, i) => [t, i]));
  const sorted = [...tables].sort((a, b) => order.get(a.table)! - order.get(b.table)!);
  const lines = [
    '-- MoneyManager backup (data only)',
    `-- Created ${createdAt}`,
    '-- Restore: apply the migrations to an empty database, then',
    '--   wrangler d1 execute <database> --file <this file>',
    'PRAGMA defer_foreign_keys = TRUE;',
  ];
  for (const t of sorted) {
    lines.push(`-- ${t.table}: ${t.rows.length} row${t.rows.length === 1 ? '' : 's'}`);
    const columns = t.columns.map(ident).join(', ');
    for (const row of t.rows) {
      if (row.length !== t.columns.length) {
        throw new Error(
          `A ${t.table} row has ${row.length} values for ${t.columns.length} columns`,
        );
      }
      lines.push(
        `INSERT INTO ${ident(t.table)} (${columns}) VALUES (${row.map(sqlLiteral).join(', ')});`,
      );
    }
  }
  return `${lines.join('\n')}\n`;
}

/** The in-app backup reads as Overdue after this many days (SPEC §6.10, v0.48). */
export const BACKUP_STALE_DAYS = 30;

export type BackupFreshness = 'never' | 'fresh' | 'stale';

/**
 * How recent the last backup downloaded from the app is (`settings.lastBackupAt`): none yet,
 * within `BACKUP_STALE_DAYS`, or older (Overdue). An unreadable time counts as never.
 */
export function backupFreshness(lastBackupAt: string | null, now: number): BackupFreshness {
  const at = lastBackupAt ? Date.parse(lastBackupAt) : NaN;
  if (Number.isNaN(at)) return 'never';
  return now - at > BACKUP_STALE_DAYS * 86_400_000 ? 'stale' : 'fresh';
}
