import { useEffect, useEffectEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { FOCUS_SEARCH_EVENT, hotkeyFor, isTypingTarget } from './hotkeys';
import { useAnyPanelOpen } from './overlay-open';

/**
 * Listens for N, ⌘K, ? and / anywhere in the app (UX_PLAN U4.6, U9.5). ⌘K toggles the palette,
 * but doesn't open it over another sheet or dialog. `/` focuses the Transactions list's search
 * on that page, and opens the palette (which searches transactions too) elsewhere.
 */
export function useGlobalKeys({
  paletteOpen,
  setPalette,
  openKeys,
}: {
  paletteOpen: boolean;
  setPalette: (open: boolean) => void;
  openKeys: () => void;
}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const panelOpen = useAnyPanelOpen();
  // Reads the latest state without re-subscribing on every render.
  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.repeat || e.isComposing) return;
    const key = hotkeyFor(e, isTypingTarget(e.target), panelOpen);
    if (!key) return;
    if (key === 'palette') {
      if (panelOpen && !paletteOpen) return;
      e.preventDefault();
      setPalette(!paletteOpen);
    } else if (key === 'search') {
      e.preventDefault();
      if (pathname === '/transactions') window.dispatchEvent(new Event(FOCUS_SEARCH_EVENT));
      else setPalette(true);
    } else if (key === 'add') {
      e.preventDefault();
      void navigate('/add');
    } else {
      e.preventDefault();
      openKeys();
    }
  });

  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyDown(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
}
