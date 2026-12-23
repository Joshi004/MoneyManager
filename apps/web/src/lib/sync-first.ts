/**
 * "Sync first" (SPEC §7.4; Phase 13e): importing a statement, resetting a balance and locking a
 * month work from the server's figures, so they wait until this device has nothing unsent.
 */
import { useOnline, useOutboxStatus, useSessionExpired } from '@/data';
import { countOf, entryCount } from './sync';

export interface SyncBlock {
  /** Why it can't go ahead; `needs` completes "You’re offline. … needs a connection." */
  text: (needs: string) => string;
  /** What the owner can do about it here. */
  action: 'review' | 'sync' | null;
}

/** What stands in the way, or null. A refused entry comes first: only the owner can settle it. */
export function syncBlock(s: {
  online: boolean;
  /** Waiting and refused entries. */
  count: number;
  attention: number;
  expired: boolean;
}): SyncBlock | null {
  if (!s.online)
    return { text: (needs) => `You’re offline. ${needs} needs a connection.`, action: null };
  if (s.attention > 0) {
    const [needs, settle] = s.attention === 1 ? ['needs', 'it'] : ['need', 'them'];
    return {
      text: () => `${entryCount(s.attention)} ${needs} attention. Settle ${settle} first.`,
      action: 'review',
    };
  }
  if (s.count === 0) return null;
  const waiting =
    s.count === 1
      ? '1 entry is waiting and isn’t in these figures yet.'
      : `${s.count} entries are waiting and aren’t in these figures yet.`;
  const it = s.count === 1 ? 'it' : 'them';
  return s.expired
    ? { text: () => `${waiting} Log in again to send ${it} first.`, action: null }
    : { text: () => `${waiting} Send ${it} first.`, action: 'sync' };
}

/** While this isn't null, the action must not go ahead; show it with `SyncFirst`. */
export function useSyncFirst(): SyncBlock | null {
  const online = useOnline();
  const { count, attention } = useOutboxStatus();
  const expired = useSessionExpired();
  return syncBlock({ online, count, attention: countOf(attention), expired });
}
