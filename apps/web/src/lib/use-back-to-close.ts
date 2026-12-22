import { useEffect, useId, useRef } from 'react';

/**
 * Back closes an open panel (UX_PLAN U3.4): opening pushes a history entry for the same URL,
 * Back pops it and closes the panel, and closing any other way pops the entry again.
 *
 * The entry copies the router's history state (its `key` and `idx`), so React Router sees a POP
 * to the same location and the page stays mounted.
 *
 * To go to another page after saving, navigate with `{ replace: true }` and leave the panel
 * open: the route change unmounts it once the router has replaced the panel's entry. (The
 * router navigates asynchronously; closing the panel first would pop the entry too early.)
 */
export const PANEL_STATE_KEY = 'mmPanel';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** The history state for a panel's entry: the current state plus the panel's id. */
export function withPanelEntry(state: unknown, id: string): Record<string, unknown> {
  return { ...(isRecord(state) ? state : {}), [PANEL_STATE_KEY]: id };
}

/** Whether the current history entry is this panel's. */
export function isPanelEntry(state: unknown, id: string): boolean {
  return isRecord(state) && state[PANEL_STATE_KEY] === id;
}

/** The id of the panel whose entry is current, or null. */
export function panelEntryId(state: unknown): string | null {
  return isRecord(state) && typeof state[PANEL_STATE_KEY] === 'string'
    ? (state[PANEL_STATE_KEY] as string)
    : null;
}

/** Panels whose effect is mounted: StrictMode runs effects twice, so popping waits a tick. */
const live = new Set<string>();

/**
 * While `open`, Back calls `onBack`. Return `false` from it to stay open (unsaved changes): the
 * entry is pushed again, so the next Back asks again.
 */
export function useBackToClose(open: boolean, onBack: () => boolean | void) {
  const id = useId();
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  });

  useEffect(() => {
    if (!open) return;
    live.add(id);
    if (!isPanelEntry(history.state, id)) {
      // A panel that just closed as this one opened (one dialog leading to another) leaves its
      // entry behind: take it over rather than stacking a second one.
      const stale = panelEntryId(history.state);
      if (stale !== null && !live.has(stale)) {
        history.replaceState(withPanelEntry(history.state, id), '');
      } else {
        history.pushState(withPanelEntry(history.state, id), '');
      }
    }

    const onPop = () => {
      // A nested panel's entry was popped: this panel's entry is current again.
      if (isPanelEntry(history.state, id)) return;
      if (onBackRef.current() === false) {
        history.pushState(withPanelEntry(history.state, id), '');
      }
    };
    window.addEventListener('popstate', onPop);
    return () => {
      live.delete(id);
      window.removeEventListener('popstate', onPop);
      // Closed some other way (Save, Close, a swipe): drop the entry, unless a navigation has
      // already replaced it or the effect is about to run again (StrictMode).
      setTimeout(() => {
        if (!live.has(id) && isPanelEntry(history.state, id)) history.back();
      }, 0);
    };
  }, [open, id]);
}

/**
 * Run `fn` once no panel's history entry is current: at once, or after the entry of a panel that
 * just closed has been popped (its cleanup pops it a tick later). For a sheet whose choice changes
 * the URL with `replace` (the Transactions list's filters, UX_PLAN U9.3): replacing the panel's
 * own entry would leave it behind as an extra Back step holding the old URL.
 */
export function afterPanelEntry(fn: () => void): void {
  if (panelEntryId(history.state) === null) {
    fn();
    return;
  }
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    window.removeEventListener('popstate', onPop);
    // After the router has handled the pop.
    setTimeout(fn, 0);
  };
  const onPop = () => run();
  window.addEventListener('popstate', onPop);
  // A panel that stays (a nested one) never pops: don't wait for ever.
  setTimeout(run, 500);
}
