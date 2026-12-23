import { useEffect, useEffectEvent } from 'react';
import { isTypingTarget, listKeyFor } from '@/lib/hotkeys';
import { useAnyPanelOpen } from '@/lib/overlay-open';

const ROW = '[data-review-row]';
/** A row's first control after its tick is the row itself; `data-tick` marks what Space presses. */
const targetOf = (row: Element) => row.querySelector<HTMLElement>('a[href], button');

/**
 * The review's keys on the Mac (SPEC §6.8): j/k or the arrows move over the rows, Space ticks (or
 * takes the first choice of a row to check), Enter opens the row, ⌘Enter adds. None while typing
 * or while a sheet or dialog is open.
 */
export function useReviewKeys(enabled: boolean, onAdd: () => void) {
  const panelOpen = useAnyPanelOpen();

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || panelOpen || isTypingTarget(e.target)) return;
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (!e.repeat) onAdd();
      return;
    }
    const current = document.activeElement?.closest(ROW) ?? null;
    const key = listKeyFor(e, false, false);
    if (key === 'next' || key === 'previous') {
      const rows = [...document.querySelectorAll(ROW)];
      const at = current ? rows.indexOf(current) : -1;
      const next = key === 'next' ? at + 1 : Math.max(at - 1, 0);
      const row = rows[Math.min(next, rows.length - 1)];
      if (!row) return;
      e.preventDefault();
      targetOf(row)?.focus();
      row.scrollIntoView({ block: 'nearest' });
    } else if (e.key === ' ' && onRow(current)) {
      e.preventDefault();
      if (!e.repeat) current?.querySelector<HTMLElement>('[data-tick]')?.click();
    }
  });

  const onKeyUp = useEffectEvent((e: KeyboardEvent) => {
    // A button is pressed when Space comes up: the row must not open as well.
    if (e.key === ' ' && !panelOpen && onRow(document.activeElement?.closest(ROW) ?? null))
      e.preventDefault();
  });

  useEffect(() => {
    if (!enabled) return;
    const down = (e: KeyboardEvent) => onKeyDown(e);
    const up = (e: KeyboardEvent) => onKeyUp(e);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [enabled]);
}

/** The row itself has the focus, not its checkbox, chip or choices (Space is theirs). */
const onRow = (row: Element | null) => row !== null && document.activeElement === targetOf(row);
