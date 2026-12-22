import { toast } from 'sonner';
import { useRecordBackup } from '@/data';
import { downloadBackup } from './backup';

/**
 * Download backup with its time recorded (SPEC §6.10, v0.48): builds and saves the file, then,
 * once it was saved (not a cancelled share sheet), writes `lastBackupAt`. Failing to record the
 * time only warns: the backup itself is saved. Used by Backup & export and ⌘K.
 */
export function useDownloadBackup() {
  const record = useRecordBackup();
  return async function run(onProgress?: (table: string, rows: number) => void) {
    const result = await downloadBackup(onProgress);
    if (result.saved) {
      try {
        await record.mutateAsync();
      } catch {
        toast.warning('Backup saved, but its time wasn’t recorded');
      }
    }
    return result;
  };
}
