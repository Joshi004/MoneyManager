import { useCallback, useEffect } from 'react';
import { useSearchParams } from 'react-router';

/**
 * The search string most recently requested by any screen. URL updates are asynchronous, so
 * two quick changes (e.g. "Clear filters" then picking an account) must build on the latest
 * request, not on the last rendered URL, or the first change is lost.
 */
let latest: string | null = null;

/** Read the URL's search params and update them safely (replace, no new history entry). */
export function useUrlParams() {
  const [params, setParams] = useSearchParams();
  const current = params.toString();
  useEffect(() => {
    latest = current;
  }, [current]);

  const update = useCallback(
    (change: (next: URLSearchParams) => void) => {
      const next = new URLSearchParams(latest ?? window.location.search);
      change(next);
      latest = next.toString();
      setParams(next, { replace: true });
    },
    [setParams],
  );
  return [params, update] as const;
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
