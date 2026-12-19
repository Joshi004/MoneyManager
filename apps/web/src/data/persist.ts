/**
 * Keep the query cache on the device (IndexedDB), so screens show the last-known data instantly
 * on open and refresh in the background (PLAN 2.11, SPEC §7.4). iOS may evict it; that's
 * harmless, the cache is rebuilt from the server.
 */
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import { createStore, del, get, set } from 'idb-keyval';

/** How long cached data may be shown before it's discarded. Matches the queries' gcTime. */
export const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

/** Bump when cached data shapes change, so old caches are discarded instead of misread. */
const CACHE_VERSION = 'phase8-v1';

const store = createStore('money-manager', 'query-cache');

export const persister = createAsyncStoragePersister({
  storage: {
    getItem: (key) => get<string>(key, store).then((v) => v ?? null),
    setItem: (key, value) => set(key, value, store),
    removeItem: (key) => del(key, store),
  },
  key: 'money-manager-queries',
});

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister,
  maxAge: CACHE_MAX_AGE,
  buster: CACHE_VERSION,
};
