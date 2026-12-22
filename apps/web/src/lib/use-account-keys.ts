import { useEffect, useEffectEvent, useRef, type RefObject } from 'react';
import { nextId } from './accounts';
import { isTypingTarget, listKeyFor } from './hotkeys';
import { useAnyPanelOpen } from './overlay-open';

const ROW = 'a[href^="/accounts/"]';

/** The account ids of the list's rows in order, those of a collapsed section left out. */
function rowIds(list: HTMLElement): string[] {
  return [...list.querySelectorAll<HTMLAnchorElement>(ROW)]
    .filter((a) => (a.checkVisibility ? a.checkVisibility() : a.offsetParent !== null))
    .map((a) => decodeURIComponent(a.getAttribute('href')!.slice('/accounts/'.length)));
}

/**
 * The Accounts list's keys on the Mac (UX_PLAN U10.3): `j`/↓ and `k`/↑ select the next or the
 * previous account (`onSelect`, which replaces the URL), stopping at the ends; with nothing
 * selected, the first. The selected row then takes the focus, which scrolls the list to it.
 * Arrows only from the page or the list (the chart's bars keep theirs); not while typing, nor
 * with a sheet, menu or dialog open.
 */
export function useAccountKeys({
  listRef,
  selectedId,
  onSelect,
}: {
  listRef: RefObject<HTMLElement | null>;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const panelOpen = useAnyPanelOpen();
  const focusSelected = useRef(false);

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const list = listRef.current;
    if (!list || e.defaultPrevented || e.isComposing) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (target?.closest('[role=dialog],[role=alertdialog],[role=menu],[role=listbox]')) return;
    const key = listKeyFor(e, isTypingTarget(target), panelOpen);
    if (key !== 'next' && key !== 'previous') return;
    const onPage = !target || target === document.body || list.contains(target);
    if (e.key.startsWith('Arrow') && !onPage) return;
    const next = nextId(rowIds(list), selectedId, key === 'next' ? 1 : -1);
    if (next === null) return;
    e.preventDefault();
    focusSelected.current = true;
    if (next === selectedId) focusCurrent(list);
    else onSelect(next);
  });

  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  // After a key changed the selection: its row takes the focus.
  useEffect(() => {
    const list = listRef.current;
    if (!focusSelected.current || !list || selectedId === null) return;
    focusSelected.current = false;
    focusCurrent(list);
  }, [selectedId, listRef]);
}

function focusCurrent(list: HTMLElement) {
  const row = list.querySelector<HTMLElement>(`${ROW}[aria-current="page"]`);
  if (!row) return;
  row.focus({ preventScroll: true });
  row.scrollIntoView({ block: 'nearest' });
}
