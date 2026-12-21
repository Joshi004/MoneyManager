import { backupSql, nowIso, todayLocal } from '@mm/core';
import { fetchBackupTables } from '@/data';
import { SQL_TYPE, saveFile } from '@/lib/download';

/**
 * The full backup file (SPEC §6.10): every table read page by page, built into SQL in the browser
 * (R19) and saved. Used by Backup & export and the ⌘K palette.
 */
export async function downloadBackup(
  onProgress?: (table: string, rows: number) => void,
): Promise<{ tables: number; rows: number }> {
  const tables = await fetchBackupTables(onProgress);
  const rows = tables.reduce((s, t) => s + t.rows.length, 0);
  await saveFile(`moneymanager-backup-${todayLocal()}.sql`, backupSql(tables, nowIso()), SQL_TYPE);
  return { tables: tables.length, rows };
}
