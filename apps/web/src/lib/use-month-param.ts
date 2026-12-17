import { currentMonth, MONTH_RE } from '@mm/core';
import { setOrDelete, useUrlParams } from './use-url-params';

/** The month shown on a screen, kept in the URL (?month=YYYY-MM) so it survives reloads. */
export function useMonthParam(): [string, (month: string) => void] {
  const [params, update] = useUrlParams();
  const raw = params.get('month');
  const month = raw && MONTH_RE.test(raw) ? raw : currentMonth();
  const setMonth = (next: string) =>
    update((p) => setOrDelete(p, 'month', next === currentMonth() ? null : next));
  return [month, setMonth];
}
