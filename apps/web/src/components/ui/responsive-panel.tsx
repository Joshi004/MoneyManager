/**
 * One panel API for forms and pickers over a page (UX_PLAN U3.4, DESIGN.md §24):
 * - phones (and short screens): a bottom sheet on Base UI's Drawer: a grabber, drag down to
 *   close, a keyboard inset, and optionally medium and large detents;
 * - from 640 px: a centred dialog;
 * - from 1024 px with `desktop="side"`: a right side panel.
 *
 * Every mode: Back closes it (a history entry, unless `history={false}`), and with `dirty` set, any close the user starts
 * (swipe, Esc, the backdrop, Close, Back) asks "Discard changes?" first. Closing it from code,
 * as a form does after saving, never asks.
 */
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { Drawer } from '@base-ui/react/drawer';
import { XIcon } from 'lucide-react';
import * as React from 'react';
import { useCountOpenPanel } from '@/lib/overlay-open';
import { usePanelMode, type PanelMode } from '@/lib/panel-mode';
import { useBackToClose } from '@/lib/use-back-to-close';
import { cn } from '@/lib/utils';
import { Confirm } from './confirm';
import { BACKDROP, CLOSE_BUTTON } from './overlay';

/** `fit`: the sheet is as tall as its content. `medium-large`: half height, drag up to large. */
export type PanelDetents = 'fit' | 'medium-large';

const MEDIUM = 0.5;
const LARGE = 1;
const SNAP_POINTS = [MEDIUM, LARGE];

interface PanelContextValue {
  mode: PanelMode;
  detents: PanelDetents;
  expand: () => void;
  asking: boolean;
  setAsking: (asking: boolean) => void;
  discard: () => void;
}

const PanelContext = React.createContext<PanelContextValue | null>(null);

function usePanel(): PanelContextValue {
  const ctx = React.useContext(PanelContext);
  if (!ctx) throw new Error('Panel parts must be inside <ResponsivePanel>');
  return ctx;
}

interface ChangeDetails {
  reason: string;
  cancel: () => void;
}

export interface ResponsivePanelProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Unsaved changes: a close the user starts asks before discarding them. */
  dirty?: boolean;
  /** Sheet height on phones. Default `fit`. */
  detents?: PanelDetents;
  /** At ≥ 1024 px: a centred dialog (default) or a right side panel. */
  desktop?: 'dialog' | 'side';
  /**
   * Push a history entry so Back closes the panel (default). Off for a panel that is a page of
   * its own (Add and Edit, U7.4): the route is already the history entry.
   */
  history?: boolean;
  /** Called once the panel has closed and its closing animation has ended. */
  onClosed?: () => void;
  children?: React.ReactNode;
}

export function ResponsivePanel({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  dirty = false,
  detents = 'fit',
  desktop = 'dialog',
  history = true,
  onClosed,
  children,
}: ResponsivePanelProps) {
  const panelMode = usePanelMode();
  const mode: PanelMode =
    panelMode === 'sheet'
      ? 'sheet'
      : panelMode === 'side' && desktop === 'side'
        ? 'side'
        : 'dialog';

  const [innerOpen, setInnerOpen] = React.useState(defaultOpen);
  const open = openProp ?? innerOpen;
  const setOpen = (next: boolean) => {
    if (openProp === undefined) setInnerOpen(next);
    onOpenChange?.(next);
  };

  const [asking, setAsking] = React.useState(false);
  const [snapPoint, setSnapPoint] = React.useState<Drawer.Root.SnapPoint | null>(MEDIUM);
  // Each opening starts at the medium detent (state adjusted during render, not in an effect).
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSnapPoint(MEDIUM);
    else setAsking(false);
  }

  const handleOpenChange = (next: boolean, details: ChangeDetails) => {
    if (!next && dirty && details.reason !== 'imperative-action') {
      details.cancel();
      setAsking(true);
      return;
    }
    setOpen(next);
  };

  // The phone's tab bar and add button step aside while a panel is open (UX_PLAN U4.2).
  useCountOpenPanel(open);

  useBackToClose(open && history, () => {
    if (dirty) {
      setAsking(true);
      return false;
    }
    setOpen(false);
  });

  const onOpenChangeComplete = onClosed
    ? (isOpen: boolean) => {
        if (!isOpen) onClosed();
      }
    : undefined;

  const ctx: PanelContextValue = {
    mode,
    detents,
    expand: () => setSnapPoint(LARGE),
    asking,
    setAsking,
    discard: () => {
      setAsking(false);
      setOpen(false);
    },
  };

  return (
    <PanelContext.Provider value={ctx}>
      {mode === 'sheet' ? (
        <Drawer.Root
          open={open}
          onOpenChange={handleOpenChange}
          onOpenChangeComplete={onOpenChangeComplete}
          {...(detents === 'medium-large'
            ? { snapPoints: SNAP_POINTS, snapPoint, onSnapPointChange: setSnapPoint }
            : {})}
        >
          <Drawer.VirtualKeyboardProvider>{children}</Drawer.VirtualKeyboardProvider>
        </Drawer.Root>
      ) : (
        <BaseDialog.Root
          open={open}
          onOpenChange={handleOpenChange}
          onOpenChangeComplete={onOpenChangeComplete}
        >
          {children}
        </BaseDialog.Root>
      )}
    </PanelContext.Provider>
  );
}

/** Opens the panel. `asChild` renders the child element (usually a Button) as the trigger. */
export function PanelTrigger({
  asChild = false,
  children,
  ...props
}: React.ComponentProps<'button'> & { asChild?: boolean }) {
  const { mode } = usePanel();
  const Trigger = mode === 'sheet' ? Drawer.Trigger : BaseDialog.Trigger;
  if (asChild && React.isValidElement(children)) {
    return <Trigger {...props} render={children as React.ReactElement<Record<string, unknown>>} />;
  }
  return <Trigger {...props}>{children}</Trigger>;
}

const INPUT_SELECTOR = 'input, textarea, select, [contenteditable="true"]';

const SHEET_POPUP = cn(
  // The 3 rem "bleed" below the screen edge keeps the sheet's background behind an upward drag.
  'relative flex w-full flex-col gap-4 overflow-y-auto overscroll-contain rounded-t-[1.25rem] bg-popover px-5 pt-7 text-popover-foreground shadow-panel outline-none touch-auto -mb-12',
  'pb-[calc(1.25rem+env(safe-area-inset-bottom,0px)+3rem+var(--drawer-keyboard-inset,0px))]',
  'transition-transform duration-sheet ease-app data-swiping:select-none data-swiping:duration-0',
  'data-starting-style:[transform:translateY(calc(100%-3rem+2px))] data-ending-style:[transform:translateY(calc(100%-3rem+2px))]',
  'data-ending-style:duration-[calc(var(--drawer-swipe-strength,1)*var(--motion-sheet))]',
);

/** The panel's surface: header, fields and actions go inside, in a column. */
export function PanelContent({
  className,
  children,
  initialFocus,
  finalFocus,
}: React.ComponentProps<'div'> & {
  /** The element focused on opening (default: the first one that takes focus). */
  initialFocus?: React.RefObject<HTMLElement | null>;
  /** False: whoever opened it moves the focus itself (default: back to what had it before). */
  finalFocus?: boolean;
}) {
  const { mode, detents, expand, asking, setAsking, discard } = usePanel();

  const closeButton = (
    <BaseDialog.Close className={CLOSE_BUTTON} aria-label="Close">
      <XIcon className="size-5" />
    </BaseDialog.Close>
  );
  const discardConfirm = (
    <Confirm
      open={asking}
      onOpenChange={setAsking}
      title="Discard changes?"
      description="What you've entered here will be lost."
      confirmLabel="Discard"
      cancelLabel="Keep editing"
      destructive
      onConfirm={discard}
    />
  );

  if (mode === 'sheet') {
    const snapping = detents === 'medium-large';
    return (
      <Drawer.Portal>
        <Drawer.Backdrop
          className={cn(
            BACKDROP,
            'opacity-[calc(1-var(--drawer-swipe-progress,0))] data-swiping:duration-0',
          )}
        />
        <Drawer.Viewport className="fixed inset-0 z-50 flex items-end justify-center">
          <Drawer.Popup
            data-panel="sheet"
            {...(initialFocus ? { initialFocus } : {})}
            {...(finalFocus === undefined ? {} : { finalFocus })}
            className={cn(
              SHEET_POPUP,
              snapping
                ? 'h-[calc(92dvh+3rem)] [transform:translateY(calc(var(--drawer-snap-point-offset,0px)+var(--drawer-swipe-movement-y,0px)))]'
                : 'max-h-[calc(92dvh+3rem)] [transform:translateY(var(--drawer-swipe-movement-y,0px))]',
              className,
            )}
            // A field focused at the medium detent moves the sheet to large, above the keyboard.
            onFocus={
              snapping
                ? (e) => {
                    if ((e.target as HTMLElement).matches(INPUT_SELECTOR)) expand();
                  }
                : undefined
            }
          >
            <div
              aria-hidden
              data-grabber
              className="absolute top-2 left-1/2 h-1.5 w-10 -translate-x-1/2 rounded-full bg-muted-foreground/35"
            />
            {children}
            {closeButton}
            {discardConfirm}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    );
  }

  return (
    <BaseDialog.Portal>
      <BaseDialog.Backdrop className={BACKDROP} />
      <BaseDialog.Popup
        data-panel={mode}
        {...(initialFocus ? { initialFocus } : {})}
        {...(finalFocus === undefined ? {} : { finalFocus })}
        className={cn(
          'fixed z-50 flex flex-col gap-4 overflow-y-auto overscroll-contain bg-popover text-popover-foreground outline-none',
          mode === 'side'
            ? 'inset-y-0 right-0 h-dvh w-[440px] max-w-full border-l p-6 shadow-panel transition-transform duration-sheet ease-app data-starting-style:translate-x-full data-ending-style:translate-x-full'
            : 'top-1/2 left-1/2 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-2xl p-5 shadow-popover transition-[opacity,scale] duration-fast ease-app data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0',
          className,
        )}
      >
        {children}
        {closeButton}
        {discardConfirm}
      </BaseDialog.Popup>
    </BaseDialog.Portal>
  );
}

export function PanelHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-col gap-1 pr-10', className)} {...props} />;
}

export function PanelTitle({ className, ...props }: React.ComponentProps<'h2'>) {
  return <BaseDialog.Title className={cn('text-lg font-semibold', className)} {...props} />;
}

export function PanelDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return (
    <BaseDialog.Description className={cn('text-sm text-muted-foreground', className)} {...props} />
  );
}
