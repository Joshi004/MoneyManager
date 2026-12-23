/**
 * How fresh the data on screen is and a way to refresh it (PLAN 2.11), read from the query
 * cache. From UX_PLAN U4.8 the app shows it only when something is wrong: offline, or a
 * refresh that failed. "Updated N min ago" and Refresh sit in More and ⌘K.
 */
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { flushOutbox } from './outbox';

/** Re-render on a timer so relative times ("2 min ago") stay current. */
export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

function subscribeOnline(listener: () => void) {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine);
}

export interface SyncStatus {
  /** When the oldest data on screen was fetched (ms), or null if nothing is loaded yet. */
  updatedAt: number | null;
  now: number;
  fetching: boolean;
  online: boolean;
  /** A screen's data is from before a refresh that failed (the screen still shows it). */
  failed: boolean;
  /** Offline, a query on screen has never loaded and waits for the connection (its skeleton shows). */
  waiting: boolean;
  /** Send what waits on this device, then fetch again what is on screen. */
  refresh: () => Promise<void>;
}

interface QueryTimes {
  dataUpdatedAt: number;
  errorUpdatedAt: number;
  fetchStatus: string;
}

/**
 * Whether a refresh failed on data the screen still shows: the last error is newer than the
 * data and no retry is running. A first load that failed isn't counted: its page shows the
 * error with Retry itself.
 */
export function refreshFailed(queries: readonly QueryTimes[]): boolean {
  return queries.some(
    (q) => q.dataUpdatedAt > 0 && q.errorUpdatedAt > q.dataUpdatedAt && q.fetchStatus !== 'fetching',
  );
}

/**
 * Whether a query on screen has nothing to show and waits for the connection: never loaded on
 * this device (or dropped from the cache) and paused while offline. Its page keeps its skeleton;
 * the banner says why (U16).
 */
export function waitingForConnection(
  queries: readonly { status: string; fetchStatus: string }[],
): boolean {
  return queries.some((q) => q.status === 'pending' && q.fetchStatus === 'paused');
}

export function useSyncStatus(): SyncStatus {
  const client = useQueryClient();
  // Not the offline copy, fetched behind the screens.
  const fetching = useIsFetching({ type: 'active' }) > 0;
  const online = useOnline();
  const now = useNow(30_000);

  // The oldest successful fetch among the queries the current screen uses.
  const cache = client.getQueryCache();
  const updatedAt = useSyncExternalStore(
    (listener) => cache.subscribe(listener),
    () => {
      let oldest: number | null = null;
      for (const q of cache.findAll({ type: 'active' })) {
        const at = q.state.dataUpdatedAt;
        if (at > 0 && (oldest === null || at < oldest)) oldest = at;
      }
      return oldest;
    },
  );

  const failed = useSyncExternalStore(
    (listener) => cache.subscribe(listener),
    () => refreshFailed(cache.findAll({ type: 'active' }).map((q) => q.state)),
  );

  const waiting = useSyncExternalStore(
    (listener) => cache.subscribe(listener),
    () => waitingForConnection(cache.findAll({ type: 'active' }).map((q) => q.state)),
  );

  const refresh = useCallback(async () => {
    const since = Date.now();
    await flushOutbox({ force: true });
    // What was sent has already refetched the ledger.
    await client.refetchQueries({
      type: 'active',
      predicate: (q) => q.state.dataUpdatedAt <= since,
    });
  }, [client]);
  return { updatedAt, now, fetching, online, failed, waiting, refresh };
}

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function formatUpdatedAgo(updatedAt: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - updatedAt) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? '1 day ago' : `${days} days ago`;
}
