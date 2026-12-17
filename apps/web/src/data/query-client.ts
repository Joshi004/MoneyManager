import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';
import { CACHE_MAX_AGE } from './persist';

function shouldRetry(count: number, error: unknown): boolean {
  if (error instanceof ApiError) {
    // Client errors, an expired login, or no connection: retrying won't help.
    if (error.status >= 400 && error.status < 500) return false;
    if (error.code === 'SESSION_EXPIRED' || error.code === 'OFFLINE') return false;
  }
  return count < 1;
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Keep data at least as long as the persisted cache may be restored (PLAN 2.11).
        gcTime: CACHE_MAX_AGE,
        retry: shouldRetry,
        refetchOnWindowFocus: true,
      },
      mutations: {
        // Saving needs a connection (offline entry arrives in Phase 13). Try at once and fail
        // with "You're offline" instead of silently pausing until the connection returns.
        networkMode: 'always',
        retry: false,
      },
    },
  });
}
