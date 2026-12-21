/**
 * Shared classes for Base UI overlays (sheet, dialog, side panel, confirm).
 *
 * The backdrop is `absolute` on iOS Safari (detected by `-webkit-touch-callout`): from iOS 26
 * content shows beneath the browser chrome and only an absolute backdrop, with `body`
 * `position: relative` (index.css), covers the whole visual viewport (Base UI quick start).
 */
export const BACKDROP =
  'fixed inset-0 z-50 bg-black/40 transition-opacity duration-sheet ease-app data-starting-style:opacity-0 data-ending-style:opacity-0 supports-[-webkit-touch-callout:none]:absolute supports-[-webkit-touch-callout:none]:min-h-dvh';

/** The round 44 px close button in a panel's top-right corner. */
export const CLOSE_BUTTON =
  'absolute top-3 right-3 inline-flex size-11 cursor-pointer items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-fine:size-9';
