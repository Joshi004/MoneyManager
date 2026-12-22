import { useEffect, useEffectEvent, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import {
  selectParams,
  showParams,
  withSelection,
  type SelectionLevel,
  type StatsSelection,
} from './stats-url';
import { latestSearch, rememberSearch } from './use-url-params';

/** The history state's count of Stats drill entries pushed up to this one. */
const DRILL_KEY = 'statsDrill';

function drillOf(state: unknown): number {
  const value =
    typeof state === 'object' && state !== null
      ? (state as Record<string, unknown>)[DRILL_KEY]
      : undefined;
  return typeof value === 'number' && value > 0 ? value : 0;
}

/**
 * Stats' selection in the URL (UX_PLAN U13 decision 11): the first pick and every deeper one push
 * a history entry, so Back steps out; another pick at the same level (the next month while a month
 * is shown) replaces it, so clicking through months doesn't stack entries. Closing, or stepping
 * back through the breadcrumbs, goes back over the entries this page pushed; a deep link opened
 * directly has none, so it replaces the URL instead. The page doesn't scroll on any of these.
 */
export function useStatsSelection() {
  const navigate = useNavigate();
  const location = useLocation();
  const drill = drillOf(location.state);
  // After going back over fewer entries than levels: the URL to replace the popped one with.
  const pending = useRef<URLSearchParams | null>(null);

  const go = (next: URLSearchParams, push: boolean, depth: number) => {
    const search = `?${next.toString()}`;
    rememberSearch(search);
    void navigate(
      { search },
      {
        replace: !push,
        state: { [DRILL_KEY]: depth },
        preventScrollReset: true,
        viewTransition: false,
      },
    );
  };

  const settle = useEffectEvent(() => {
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    go(next, false, drillOf(location.state));
  });
  useEffect(() => settle(), [location.key]);

  /** Select something at a level (a month, a category, …); `deeper` for a sub-category. */
  const select = (level: SelectionLevel, value: string, opts: { deeper?: boolean } = {}) => {
    const { next, mode } = selectParams(new URLSearchParams(latestSearch()), level, value, opts);
    go(next, mode === 'push', mode === 'push' ? drill + 1 : drill);
  };

  /** Show a selection from a card on the page (the period's): push the first, replace after. */
  const show = (sel: StatsSelection) => {
    const { next, mode } = showParams(new URLSearchParams(latestSearch()), sel);
    go(next, mode === 'push', mode === 'push' ? drill + 1 : drill);
  };

  /**
   * Step out to `target`, `levels` crumbs up from the selection shown: Back over the entries this
   * page pushed, and a replace for the rest.
   */
  const stepTo = (target: StatsSelection, levels: number) => {
    if (levels <= 0) return;
    const back = Math.min(drill, levels);
    const next = withSelection(new URLSearchParams(latestSearch()), target);
    if (back < levels) pending.current = back > 0 ? next : null;
    if (back > 0) void navigate(-back);
    else go(next, false, 0);
  };

  return { select, show, stepTo, drill };
}
