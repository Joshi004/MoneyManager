/**
 * "Updated N min ago" and the refresh button (PLAN 2.11): how fresh the data on screen is,
 * and a way to refresh it, read from the query cache.
 */
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

/** Re-render on a timer so relative times ("2 min ago") stay current. */
function useNow(intervalMs: number): number {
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
  refresh: () => Promise<void>;
}

export function useSyncStatus(): SyncStatus {
  const client = useQueryClient();
  const fetching = useIsFetching() > 0;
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

  const refresh = useCallback(() => client.refetchQueries({ type: 'active' }), [client]);
  return { updatedAt, now, fetching, online, refresh };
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
