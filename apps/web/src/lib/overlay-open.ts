import { useEffect, useSyncExternalStore } from 'react';

/**
 * How many panels (sheets, dialogs, side panels) are open, so the phone's tab bar and add
 * button can step aside while one is (UX_PLAN U4.2). Each `ResponsivePanel` counts itself in
 * while it's open.
 */
let open = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Count a panel as open while `isOpen` is true. */
export function useCountOpenPanel(isOpen: boolean): void {
  useEffect(() => {
    if (!isOpen) return;
    open += 1;
    emit();
    return () => {
      open -= 1;
      emit();
    };
  }, [isOpen]);
}

/** Outside React: whether a panel is open now. */
export const isAnyPanelOpen = () => open > 0;

export function useAnyPanelOpen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => open > 0,
    () => false,
  );
}
