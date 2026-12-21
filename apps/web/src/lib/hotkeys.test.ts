import { describe, expect, it } from 'vitest';
import { hotkeyFor, isTypingTarget } from './hotkeys';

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
    expect(hotkeyFor(key('k', { metaKey: true }), false, false)).toBe('palette');
    expect(hotkeyFor(key('K', { ctrlKey: true }), false, false)).toBe('palette');
  });
  it('lets ⌘K through while typing or with a panel open, the others not', () => {
    expect(hotkeyFor(key('k', { metaKey: true }), true, true)).toBe('palette');
    expect(hotkeyFor(key('n'), true, false)).toBeNull();
    expect(hotkeyFor(key('n'), false, true)).toBeNull();
    expect(hotkeyFor(key('?'), true, false)).toBeNull();
  });
  it('ignores N with a modifier (⌘N is the browser’s) and other keys', () => {
    expect(hotkeyFor(key('n', { metaKey: true }), false, false)).toBeNull();
    expect(hotkeyFor(key('n', { altKey: true }), false, false)).toBeNull();
    expect(hotkeyFor(key('k'), false, false)).toBeNull();
    expect(hotkeyFor(key('k', { metaKey: true, altKey: true }), false, false)).toBeNull();
  });
});
