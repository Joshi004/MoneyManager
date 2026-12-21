import { useMediaQuery } from './use-media-query';

/**
 * How a panel (a form or picker over the page) is shown (UX_PLAN U3, DESIGN.md §24):
 * a bottom sheet on phones and on short screens (a phone in landscape), a centred dialog on
 * tablets, and a dialog or a right side panel on the desktop.
 */
export type PanelMode = 'sheet' | 'dialog' | 'side';

export const PANEL_SHEET_MAX_WIDTH = 640;
export const PANEL_SHEET_MAX_HEIGHT = 500;
export const PANEL_SIDE_MIN_WIDTH = 1024;

export function panelModeFor(width: number, height: number): PanelMode {
  if (width < PANEL_SHEET_MAX_WIDTH || height < PANEL_SHEET_MAX_HEIGHT) return 'sheet';
  return width >= PANEL_SIDE_MIN_WIDTH ? 'side' : 'dialog';
}

const SHEET_QUERY = `(max-width: ${PANEL_SHEET_MAX_WIDTH - 0.02}px), (max-height: ${PANEL_SHEET_MAX_HEIGHT - 0.02}px)`;
const SIDE_QUERY = `(min-width: ${PANEL_SIDE_MIN_WIDTH}px)`;

/** The panel mode for the current window, kept current as it resizes. */
export function usePanelMode(): PanelMode {
  const sheet = useMediaQuery(SHEET_QUERY);
  const side = useMediaQuery(SIDE_QUERY);
  return sheet ? 'sheet' : side ? 'side' : 'dialog';
}
