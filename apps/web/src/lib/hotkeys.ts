/**
 * The desktop's keys (UX_PLAN U4.6): N for a new transaction, ⌘K (Ctrl+K) for the palette, ?
 * for the list of keys. Pure, so they're tested without a browser.
 */
export type Hotkey = 'add' | 'palette' | 'keys';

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
  return null;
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
