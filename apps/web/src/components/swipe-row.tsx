import { Menu } from '@base-ui/react/menu';
import { EllipsisIcon } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

export interface SwipeAction {
  label: string;
  icon?: React.ReactNode;
  onAction: () => void;
  destructive?: boolean;
}

/**
 * A row whose actions a swipe to the left reveals (UX_PLAN U3.3), with CSS scroll-snap: no
 * gesture code. The same actions are always in the "⋯" menu, so one tap or the keyboard reaches
 * them (WCAG 2.5.1); the revealed buttons are a touch shortcut, hidden from assistive tech.
 * With a fine pointer the row doesn't scroll and the menu shows on hover or focus.
 */
export function SwipeRow({
  actions,
  label,
  fullSwipe = false,
  menu = true,
  className,
  children,
}: {
  actions: SwipeAction[];
  /** What the row is, for the menu button's name ("Actions for Fresh Mart"). */
  label: string;
  /**
   * A long swipe runs the first action (UX_PLAN U8.4: swipe an Inbox item away to ignore it):
   * past the buttons there is room to keep swiping, and the row snapping to its end runs it.
   */
  fullSwipe?: boolean;
  /**
   * The "⋯" menu with the same actions. Leave it out only when the row shows those actions as
   * buttons of its own (the Inbox card's Ignore), so they stay one tap away without a swipe.
   */
  menu?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const track = React.useRef<HTMLDivElement>(null);
  const run = (a: SwipeAction) => {
    track.current?.scrollTo({ left: 0, behavior: 'smooth' });
    a.onAction();
  };

  // A full swipe: the track came to rest at its very end (scrollend where the browser has it,
  // else once scrolling has paused).
  const first = actions[0];
  const onFull = React.useRef<() => void>(() => {});
  React.useEffect(() => {
    onFull.current = () => {
      const el = track.current;
      if (!el || !first) return;
      if (el.scrollLeft >= el.scrollWidth - el.clientWidth - 2) {
        el.scrollTo({ left: 0 });
        first.onAction();
      }
    };
  });
  React.useEffect(() => {
    const el = track.current;
    if (!fullSwipe || !el) return;
    if ('onscrollend' in window) {
      const end = () => onFull.current();
      el.addEventListener('scrollend', end);
      return () => el.removeEventListener('scrollend', end);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => onFull.current(), 150);
    };
    el.addEventListener('scroll', scroll, { passive: true });
    return () => {
      clearTimeout(timer);
      el.removeEventListener('scroll', scroll);
    };
  }, [fullSwipe]);

  return (
    <div className={cn('group/swipe relative flex items-center', className)}>
      <div
        ref={track}
        className="flex min-w-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] pointer-fine:overflow-x-hidden [&::-webkit-scrollbar]:hidden"
      >
        <div className="w-full shrink-0 snap-start">{children}</div>
        <div aria-hidden className="flex shrink-0 snap-end">
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              tabIndex={-1}
              onClick={() => run(a)}
              className={cn(
                'flex w-20 cursor-pointer flex-col items-center justify-center gap-1 text-caption font-medium [&_svg]:size-5',
                a.destructive
                  ? 'bg-destructive text-destructive-foreground'
                  : 'bg-primary text-primary-foreground',
              )}
            >
              {a.icon}
              {a.label}
            </button>
          ))}
        </div>
        {fullSwipe && first ? (
          // Room to keep swiping, in the first action's colour; its end is a snap point.
          <span
            aria-hidden
            data-testid="swipe-full"
            className={cn(
              'w-[85%] shrink-0 snap-end',
              first.destructive ? 'bg-destructive' : 'bg-primary',
            )}
          />
        ) : null}
      </div>
      {menu ? (
        <Menu.Root>
          <Menu.Trigger
            aria-label={`Actions for ${label}`}
            className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 data-popup-open:bg-accent pointer-fine:size-8 pointer-fine:opacity-0 pointer-fine:group-hover/swipe:opacity-100 pointer-fine:focus-visible:opacity-100 pointer-fine:data-popup-open:opacity-100"
          >
            <EllipsisIcon aria-hidden className="size-5" />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner side="bottom" align="end" sideOffset={4} className="z-50">
              <Menu.Popup className="min-w-44 rounded-xl bg-popover p-1 text-popover-foreground shadow-popover outline-none transition-[opacity,scale] duration-fast data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:opacity-0">
                {actions.map((a) => (
                  <Menu.Item
                    key={a.label}
                    onClick={() => run(a)}
                    className={cn(
                      'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-body outline-none select-none data-highlighted:bg-accent pointer-fine:min-h-8 [&_svg]:size-4',
                      a.destructive && 'text-destructive',
                    )}
                  >
                    {a.icon}
                    {a.label}
                  </Menu.Item>
                ))}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      ) : null}
    </div>
  );
}
