import { describe, expect, it } from 'vitest';
import { hotkeyFor, inboxKeyFor, isTypingTarget, ledgerKeyFor } from './hotkeys';

const key = (
  k: string,
  mods: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean }> = {},
) => ({
  key: k,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  ...mods,
});

describe('isTypingTarget', () => {
  it('is true for text fields, text areas, selects and editable text', () => {
    expect(isTypingTarget({ tagName: 'INPUT', type: 'text' } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: 'input', type: 'search' } as unknown as EventTarget)).toBe(
      true,
    );
    expect(isTypingTarget({ tagName: 'TEXTAREA' } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: 'SELECT' } as unknown as EventTarget)).toBe(true);
    expect(
      isTypingTarget({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget),
    ).toBe(true);
  });
  it('is false for buttons, checkboxes, the page and nothing', () => {
    expect(isTypingTarget({ tagName: 'BUTTON' } as unknown as EventTarget)).toBe(false);
    expect(isTypingTarget({ tagName: 'INPUT', type: 'checkbox' } as unknown as EventTarget)).toBe(
      false,
    );
    expect(isTypingTarget({ tagName: 'BODY' } as unknown as EventTarget)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe('hotkeyFor', () => {
  it('maps N, ? and ⌘K or Ctrl+K', () => {
    expect(hotkeyFor(key('n'), false, false)).toBe('add');
    expect(hotkeyFor(key('N'), false, false)).toBe('add');
    expect(hotkeyFor(key('?'), false, false)).toBe('keys');
    expect(hotkeyFor(key('/'), false, false)).toBe('search');
    expect(hotkeyFor(key('k', { metaKey: true }), false, false)).toBe('palette');
    expect(hotkeyFor(key('K', { ctrlKey: true }), false, false)).toBe('palette');
  });
  it('lets ⌘K through while typing or with a panel open, the others not', () => {
    expect(hotkeyFor(key('k', { metaKey: true }), true, true)).toBe('palette');
    expect(hotkeyFor(key('n'), true, false)).toBeNull();
    expect(hotkeyFor(key('n'), false, true)).toBeNull();
    expect(hotkeyFor(key('?'), true, false)).toBeNull();
    expect(hotkeyFor(key('/'), true, false)).toBeNull();
    expect(hotkeyFor(key('/'), false, true)).toBeNull();
  });
  it('ignores N with a modifier (⌘N is the browser’s) and other keys', () => {
    expect(hotkeyFor(key('n', { metaKey: true }), false, false)).toBeNull();
    expect(hotkeyFor(key('n', { altKey: true }), false, false)).toBeNull();
    expect(hotkeyFor(key('k'), false, false)).toBeNull();
    expect(hotkeyFor(key('k', { metaKey: true, altKey: true }), false, false)).toBeNull();
  });
});

describe('inboxKeyFor', () => {
  it('moves with j/k and the arrows, confirms with Enter, ignores with I', () => {
    expect(inboxKeyFor(key('j'), false, false)).toBe('next');
    expect(inboxKeyFor(key('ArrowDown'), false, false)).toBe('next');
    expect(inboxKeyFor(key('k'), false, false)).toBe('previous');
    expect(inboxKeyFor(key('ArrowUp'), false, false)).toBe('previous');
    expect(inboxKeyFor(key('Enter'), false, false)).toBe('confirm');
    expect(inboxKeyFor(key('i'), false, false)).toBe('ignore');
    expect(inboxKeyFor(key('I'), false, false)).toBe('ignore');
    expect(inboxKeyFor(key('x'), false, false)).toBeNull();
  });
  it('undoes with ⌘Z or Ctrl+Z, not ⌘⇧Z', () => {
    expect(inboxKeyFor(key('z', { metaKey: true }), false, false)).toBe('undo');
    expect(inboxKeyFor(key('z', { ctrlKey: true }), false, false)).toBe('undo');
    expect(
      inboxKeyFor({ ...key('Z', { metaKey: true }), shiftKey: true }, false, false),
    ).toBeNull();
    expect(inboxKeyFor(key('j', { metaKey: true }), false, false)).toBeNull();
  });
  it('does nothing while typing, with a sheet open, or with Alt', () => {
    expect(inboxKeyFor(key('j'), true, false)).toBeNull();
    expect(inboxKeyFor(key('Enter'), false, true)).toBeNull();
    expect(inboxKeyFor(key('z', { metaKey: true }), true, false)).toBeNull();
    expect(inboxKeyFor(key('i', { altKey: true }), false, false)).toBeNull();
  });
});

describe('ledgerKeyFor', () => {
  it('moves with j/k and the arrows, closes with Esc', () => {
    expect(ledgerKeyFor(key('j'), false, false)).toBe('next');
    expect(ledgerKeyFor(key('ArrowDown'), false, false)).toBe('next');
    expect(ledgerKeyFor(key('k'), false, false)).toBe('previous');
    expect(ledgerKeyFor(key('ArrowUp'), false, false)).toBe('previous');
    expect(ledgerKeyFor(key('Escape'), false, false)).toBe('close');
    expect(ledgerKeyFor(key('x'), false, false)).toBeNull();
  });

  it('closes from a field, but only moves outside one', () => {
    expect(ledgerKeyFor(key('Escape'), true, false)).toBe('close');
    expect(ledgerKeyFor(key('j'), true, false)).toBeNull();
    expect(ledgerKeyFor(key('ArrowDown'), true, false)).toBeNull();
  });

  it('does nothing with a sheet or dialog open, or with a modifier', () => {
    expect(ledgerKeyFor(key('j'), false, true)).toBeNull();
    expect(ledgerKeyFor(key('Escape'), false, true)).toBeNull();
    expect(ledgerKeyFor(key('j', { metaKey: true }), false, false)).toBeNull();
    expect(ledgerKeyFor(key('k', { ctrlKey: true }), false, false)).toBeNull();
    expect(ledgerKeyFor(key('j', { altKey: true }), false, false)).toBeNull();
  });
});
