import { useCallback, useEffect, useRef } from 'react';
import { useLocation, useSearchParams } from 'react-router';

/**
 * The search string most recently requested by any screen. URL updates are asynchronous, so
 * two quick changes (e.g. "Clear filters" then picking an account) must build on the latest
 * request, not on the last rendered URL, or the first change is lost.
 */
let latest: string | null = null;

/**
 * Read the URL's search params and update them safely (replace, no new history entry). The
 * entry keeps its history state: it is the same entry with another URL (e.g. the Transactions
 * list's filters changed while its pane is open keep the pane's "pushed" mark, UX_PLAN U9.5).
 */
export function useUrlParams() {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const current = params.toString();
  const stateRef = useRef<unknown>(state);
  useEffect(() => {
    latest = current;
    stateRef.current = state;
  }, [current, state]);

  const update = useCallback(
    (change: (next: URLSearchParams) => void) => {
      const next = new URLSearchParams(latest ?? window.location.search);
      change(next);
      latest = next.toString();
      setParams(next, { replace: true, state: stateRef.current });
    },
    [setParams],
  );
  return [params, update] as const;
}

/** The search string the next `update` builds on (the latest requested, or the URL's). */
export function latestSearch(): string {
  return latest ?? window.location.search;
}

/**
 * Note a search string that was navigated to without `update` (a pushed entry, e.g. Stats'
 * selection, U13): the next quick `update` builds on it rather than on the last rendered URL.
 */
export function rememberSearch(search: string): void {
  latest = search.startsWith('?') ? search.slice(1) : search;
}

/** Set or remove (empty value) one search param. */
export function setOrDelete(
  params: URLSearchParams,
  key: string,
  value: string | null | undefined,
) {
  if (value) params.set(key, value);
  else params.delete(key);
}
