/**
 * Words for Settings, Backup & export, System status and More (UX_PLAN U15, SPEC §6.10 and §7.6
 * v0.48). Pure, so the pages and their tests share them.
 */
import {
  BACKUP_STALE_DAYS,
  backupFreshness,
  type BackupFreshness,
  type CaptureChannel,
  type InboxChannel,
} from '@mm/core';
import { formatUpdatedAgo } from '@/data/sync-status';

export interface BackupStatus {
  freshness: BackupFreshness;
  /** "just now", "3 days ago"; null without a backup. */
  ago: string | null;
  /** Amber: none yet, or older than `BACKUP_STALE_DAYS`. */
  overdue: boolean;
}

/** How old the last backup downloaded from the app is (`settings.lastBackupAt`). */
export function backupStatus(lastBackupAt: string | null | undefined, now: number): BackupStatus {
  const at = lastBackupAt ?? null;
  const freshness = backupFreshness(at, now);
  return {
    freshness,
    ago: freshness === 'never' ? null : formatUpdatedAgo(Date.parse(at!), now),
    overdue: freshness !== 'fresh',
  };
}

/** More's and Settings' line: "Last backup 3 days ago", "Overdue: last backup 40 days ago". */
export function backupShortLine(status: BackupStatus): string {
  if (status.freshness === 'never') return 'No backup yet';
  if (status.freshness === 'stale') return `Overdue: last backup ${status.ago}`;
  return `Last backup ${status.ago}`;
}

/** The Backup & export card's heading and the line under it. */
export function backupCardText(
  status: BackupStatus,
  exact: string | null,
): { title: string; detail: string } {
  if (status.freshness === 'never') {
    return {
      title: 'No backup downloaded from the app yet',
      detail: 'Download one below; it takes a few seconds.',
    };
  }
  const title = `Last backup downloaded ${status.ago}`;
  return status.freshness === 'stale'
    ? { title, detail: `${exact} · more than ${BACKUP_STALE_DAYS} days ago` }
    : { title, detail: exact ?? '' };
}

/** Capture's rows, in the order the API lists the channels. */
export const CHANNEL_LABEL: Record<InboxChannel, string> = {
  shortcut: 'iPhone Shortcut',
  mac: 'Mac sweep',
  paste: 'Paste',
};

/** Every channel once, in the order shortcut, mac, paste (a missing one reads "Never"). */
export function captureRows(
  capture: readonly CaptureChannel[] | undefined,
): { channel: InboxChannel; label: string; lastReceivedAt: string | null }[] {
  const order: InboxChannel[] = ['shortcut', 'mac', 'paste'];
  return order.map((channel) => ({
    channel,
    label: CHANNEL_LABEL[channel],
    lastReceivedAt: capture?.find((c) => c.channel === channel)?.lastReceivedAt ?? null,
  }));
}

/** "Daily at 01:00 UTC (06:30 IST)" → "How often: Daily at …"; an on-demand job's line as is. */
export function scheduleText(schedule: string): string {
  return schedule.startsWith('On demand') ? schedule : `How often: ${schedule}`;
}
