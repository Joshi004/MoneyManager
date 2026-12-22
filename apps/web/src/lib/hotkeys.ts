/**
 * The desktop's keys (UX_PLAN U4.6): N for a new transaction, ⌘K (Ctrl+K) for the palette, ?
 * for the list of keys, / to search (U9: the list's search on Transactions, else the palette).
 * Pure, so they're tested without a browser.
 */
export type Hotkey = 'add' | 'palette' | 'keys' | 'search';

/** `/` on Transactions: the list's header focuses its search field (UX_PLAN U9.5). */
export const FOCUS_SEARCH_EVENT = 'mm:focus-search';

/** Something that takes typing: a field, a select, or editable text. */
export function isTypingTarget(el: EventTarget | null): boolean {
  const e = el as { tagName?: string; isContentEditable?: boolean; type?: string } | null;
  if (!e?.tagName) return false;
  if (e.isContentEditable) return true;
  const tag = e.tagName.toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  // Buttons and boxes in an <input> don't take text.
  return !['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file'].includes(
    (e.type ?? 'text').toLowerCase(),
  );
}

interface KeyLike {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

/**
 * The key's action, or null. ⌘K works anywhere, even in a field; the others only outside fields,
 * without ⌘, Ctrl or Alt, and not while a sheet or dialog is open.
 */
export function hotkeyFor(e: KeyLike, typing: boolean, panelOpen: boolean): Hotkey | null {
  if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') return 'palette';
  if (e.metaKey || e.ctrlKey || e.altKey || typing || panelOpen) return null;
  if (e.key === 'n' || e.key === 'N') return 'add';
  if (e.key === '?') return 'keys';
  if (e.key === '/') return 'search';
  return null;
}

/**
 * A list's keys beside its pane: the Transactions list on a tablet or the Mac (UX_PLAN U9.5) and
 * the Accounts list on the Mac (U10.3), which ignores `close`.
 */
export type ListKey = 'next' | 'previous' | 'close';

/**
 * The list key's action, or null: `j`/↓ and `k`/↑ move between rows (and switch the open pane),
 * Esc closes the pane. Esc works in a field too (the pane's); the others not while typing.
 * None of them with ⌘, Ctrl or Alt, or with a sheet or dialog open. Enter is the row link's own.
 */
export function listKeyFor(e: KeyLike, typing: boolean, panelOpen: boolean): ListKey | null {
  if (panelOpen || e.metaKey || e.ctrlKey || e.altKey) return null;
  if (e.key === 'Escape') return 'close';
  if (typing) return null;
  switch (e.key) {
    case 'j':
    case 'ArrowDown':
      return 'next';
    case 'k':
    case 'ArrowUp':
      return 'previous';
    default:
      return null;
  }
}

/** The Inbox's keys on the Mac (UX_PLAN U8.7). */
export type InboxKey = 'next' | 'previous' | 'confirm' | 'ignore' | 'undo';

/**
 * The Inbox key's action, or null: `j`/↓ and `k`/↑ move, Enter confirms, `I` ignores, ⌘Z (Ctrl+Z)
 * undoes the last Confirm or Ignore. None of them while typing or with a sheet or dialog open;
 * ⌘Z only on its own (⌘⇧Z is Redo).
 */
export function inboxKeyFor(
  e: KeyLike & { shiftKey?: boolean },
  typing: boolean,
  panelOpen: boolean,
): InboxKey | null {
  if (typing || panelOpen || e.altKey) return null;
  if (e.metaKey || e.ctrlKey) {
    return e.key.toLowerCase() === 'z' && !e.shiftKey ? 'undo' : null;
  }
  switch (e.key) {
    case 'j':
    case 'ArrowDown':
      return 'next';
    case 'k':
    case 'ArrowUp':
      return 'previous';
    case 'Enter':
      return 'confirm';
    case 'i':
    case 'I':
      return 'ignore';
    default:
      return null;
  }
}

/** The palette's shortcut as shown: ⌘K on Apple devices, Ctrl K elsewhere. */
export function paletteKeyLabel(): string {
  return modKey() === '⌘' ? '⌘K' : 'Ctrl K';
}

/** ⌘ on Apple devices, Ctrl elsewhere, for showing a shortcut. */
export function modKey(): string {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent)
    ? '⌘'
    : 'Ctrl';
}
