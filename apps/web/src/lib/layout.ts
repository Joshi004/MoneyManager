import { PANEL_SHEET_MAX_HEIGHT, PANEL_SHEET_MAX_WIDTH, PANEL_SIDE_MIN_WIDTH } from './panel-mode';
import { useMediaQuery } from './use-media-query';

/**
 * The three layouts of UX_PLAN §5.1, over one set of routes: a tab bar on phones (and on short
 * screens, a phone held sideways), an icon rail on tablets and narrow windows, a grouped
 * sidebar on the desktop. The same widths as the panels (`lib/panel-mode.ts`), so a page's
 * navigation and its sheets or dialogs always switch together.
 */
export type Layout = 'phone' | 'tablet' | 'desktop';

export function layoutFor(width: number, height: number): Layout {
  if (width < PANEL_SHEET_MAX_WIDTH || height < PANEL_SHEET_MAX_HEIGHT) return 'phone';
  return width >= PANEL_SIDE_MIN_WIDTH ? 'desktop' : 'tablet';
}

/** The layout of the window right now, outside React (the router's view-transition rule). */
export function currentLayout(): Layout {
  return typeof window === 'undefined' ? 'phone' : layoutFor(window.innerWidth, window.innerHeight);
}

const PHONE_QUERY = `(max-width: ${PANEL_SHEET_MAX_WIDTH - 0.02}px), (max-height: ${PANEL_SHEET_MAX_HEIGHT - 0.02}px)`;
const DESKTOP_QUERY = `(min-width: ${PANEL_SIDE_MIN_WIDTH}px)`;

/**
 * The current layout, and whether the main pointer is touch. Decides only structural swaps
 * (tab bar, rail or sidebar); everything else is CSS (`pointer-coarse:`, container queries).
 */
export function useLayout(): { layout: Layout; coarse: boolean } {
  const phone = useMediaQuery(PHONE_QUERY);
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const coarse = useMediaQuery('(pointer: coarse)');
  return { layout: phone ? 'phone' : desktop ? 'desktop' : 'tablet', coarse };
}
