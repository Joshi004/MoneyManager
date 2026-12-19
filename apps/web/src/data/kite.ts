/**
 * The stock check against Kite (SPEC §6.6, v0.19; PLAN 8.8). The check starts with a browser
 * navigation to the API's login route (Kite's login page can't be fetched); Kite's figures come
 * back in the check page's URL fragment and are compared with the app's trades by the API.
 */
import { KiteCheckSchema, type KiteCheck, type KiteCheckRow, type KiteHolding } from '@mm/core';
import { useQuery } from '@tanstack/react-query';
import { request } from './api';
import { keys } from './keys';

/** Leaves the app for Kite's login page; Kite sends the browser back to the check page. */
export function startKiteCheck() {
  window.location.assign('/api/kite/login');
}

/** The check page's URL fragment: Kite's figures (`#k=…`), an error (`#error=…`), or nothing. */
export function readKiteFragment(hash: string): { check: KiteCheck } | { error: string } | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const error = params.get('error');
  if (error) return { error };
  const k = params.get('k');
  if (!k) return null;
  try {
    const parsed = KiteCheckSchema.safeParse(JSON.parse(k));
    return parsed.success ? { check: parsed.data } : { error: "Kite's answer couldn't be read" };
  } catch {
    return { error: "Kite's answer couldn't be read" };
  }
}

/**
 * Kite's figures against the app's trades as they are now; refreshed after every trade change.
 * Not kept in the offline cache (gcTime 0): Kite's figures live only on the check page.
 */
export function useKiteCompare(holdings: readonly KiteHolding[] | undefined) {
  return useQuery({
    queryKey: keys.kiteCompare(holdings ?? []),
    queryFn: () =>
      request<{ rows: KiteCheckRow[] }>('POST', '/kite/compare', { body: { holdings } }),
    enabled: Boolean(holdings),
    gcTime: 0,
  });
}
