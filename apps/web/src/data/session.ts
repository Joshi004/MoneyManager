/**
 * Session expiry (PLAN 2.13). The whole site is behind Cloudflare Access; when its session
 * ends, API calls get a 401 (we send X-Requested-With, so Access answers 401 instead of
 * redirecting to the login page). The app then shows "Session expired — Log in again".
 */
import { useSyncExternalStore } from 'react';

let expired = false;
const listeners = new Set<() => void>();

export function markSessionExpired(): void {
  if (expired) return;
  expired = true;
  for (const listener of listeners) listener();
}

export const isSessionExpired = () => expired;

export function useSessionExpired(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => expired,
  );
}

/**
 * Reload in a way that reaches the network (the service worker lets `?relogin=` through), so
 * Cloudflare Access can redirect to the Google login and back.
 */
export function logInAgain(): void {
  window.location.assign(`/?relogin=${Date.now()}`);
}

/** After logging in again, drop the `relogin` marker from the address bar. */
export function clearReloginMarker(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('relogin')) return;
  url.searchParams.delete('relogin');
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
}

/** Test hook: reset the module state between unit tests. */
export function resetSessionForTests(): void {
  expired = false;
}
