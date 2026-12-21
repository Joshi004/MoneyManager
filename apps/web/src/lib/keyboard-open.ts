import { useSyncExternalStore } from 'react';

/**
 * Whether the on-screen keyboard is open (UX_PLAN U4.2), so the tab bar doesn't ride up on top
 * of it. Safari has no VirtualKeyboard API: the visual viewport shrinking well below the
 * window is the signal. A desktop window never shrinks this way, so this stays false there.
 */
const KEYBOARD_MIN_PX = 150;

export function isKeyboardOpen(viewportHeight: number, windowHeight: number): boolean {
  return windowHeight - viewportHeight > KEYBOARD_MIN_PX;
}

function subscribe(listener: () => void) {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  vv.addEventListener('resize', listener);
  vv.addEventListener('scroll', listener);
  return () => {
    vv.removeEventListener('resize', listener);
    vv.removeEventListener('scroll', listener);
  };
}

function snapshot(): boolean {
  const vv = window.visualViewport;
  return vv ? isKeyboardOpen(vv.height, window.innerHeight) : false;
}

export function useKeyboardOpen(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
