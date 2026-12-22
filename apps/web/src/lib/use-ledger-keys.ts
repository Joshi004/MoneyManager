import { useEffect, useEffectEvent } from 'react';
import { isTypingTarget, ledgerKeyFor } from './hotkeys';
import { useAnyPanelOpen } from './overlay-open';

const ROW = '[data-testid="txn-row"]';
const PANE = '[data-testid="transaction-pane"]';

/** A row of the Transactions list by its transaction's id. */
export function ledgerRow(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`${ROW}[data-txn-id="${CSS.escape(id)}"]`);
}

/**
 * The Transactions list's keys on a tablet or the Mac (UX_PLAN U9.5): `j`/↓ and `k`/↑ move the
 * focus between the rows (with the pane open, `onMove` switches it to the new row, which asks
 * first when the pane has changes), Esc closes the pane. Enter is the focused row link's own.
 * Not while typing, nor with a sheet, menu or dialog open.
 */
export function useLedgerKeys({
  enabled,
  paneOpen,
  onMove,
  onClose,
}: {
  enabled: boolean;
  paneOpen: boolean;
  /** With the pane open: show this row in it. */
  onMove: (id: string, row: HTMLElement) => void;
  onClose: () => void;
}) {
  const panelOpen = useAnyPanelOpen();
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (!enabled || e.defaultPrevented || e.isComposing) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (target?.closest('[role=dialog],[role=alertdialog],[role=menu],[role=listbox]')) return;
    const key = ledgerKeyFor(e, isTypingTarget(target), panelOpen);
    if (key === null) return;
    // Somewhere in the page that isn't a control of its own: the page, a row, or the pane.
    const onPage = !target || target === document.body || target.closest(ROW) !== null;

    if (key === 'close') {
      // Esc in the header's search clears it instead.
      if (!paneOpen || e.repeat || (!onPage && !target?.closest(PANE))) return;
      e.preventDefault();
      onClose();
      return;
    }
    // An arrow stays with a control that uses it; j and k work anywhere outside a field.
    if (e.key.startsWith('Arrow') && !onPage) return;
    const rows = [...document.querySelectorAll<HTMLElement>(ROW)];
    if (rows.length === 0) return;
    const from =
      target?.closest<HTMLElement>(ROW) ?? rows.find((r) => r.getAttribute('aria-current'));
    const index = from ? rows.indexOf(from) : -1;
    const step = key === 'next' ? 1 : -1;
    const next =
      index === -1
        ? rows[key === 'next' ? 0 : rows.length - 1]!
        : rows[Math.min(rows.length - 1, Math.max(0, index + step))]!;
    e.preventDefault();
    if (paneOpen && next.dataset.txnId) onMove(next.dataset.txnId, next);
    else next.focus();
  });

  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
}
