import { backupSql, nowIso, todayLocal } from '@mm/core';
import { fetchBackupTables } from '@/data';
import { SQL_TYPE, saveFile } from '@/lib/download';

/**
 * The full backup file (SPEC §6.10): every table read page by page, built into SQL in the browser
 * (R19) and saved. `saved` is false when the iOS share sheet was cancelled. Used through
 * `useDownloadBackup` (lib/use-download-backup.ts), which records the time.
 */
export async function downloadBackup(
  onProgress?: (table: string, rows: number) => void,
): Promise<{ tables: number; rows: number; saved: boolean }> {
  const tables = await fetchBackupTables(onProgress);
  const rows = tables.reduce((s, t) => s + t.rows.length, 0);
  const saved = await saveFile(
    `moneymanager-backup-${todayLocal()}.sql`,
    backupSql(tables, nowIso()),
    SQL_TYPE,
  );
  return { tables: tables.length, rows, saved };
}
