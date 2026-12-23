import { Menu } from '@base-ui/react/menu';
import { IGNORE_REASONS, type IgnoreReason } from '@mm/core';
import { ChevronDownIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { IGNORE_REASON_LABEL } from '@/lib/inbox-ui';
import { cn } from '@/lib/utils';

const LONG_PRESS_MS = 500;

/**
 * Ignore, and beside it the reasons (UX_PLAN U8.4): Not a transaction · Duplicate · Not mine ·
 * Other, recorded as the decision's `ignore_reason` (U2). A long press on Ignore opens the
 * reasons too, on touch screens.
 */
export function IgnoreButton({
  onIgnore,
  disabled,
  primary = false,
  size = 'sm',
}: {
  onIgnore: (reason: IgnoreReason | null) => void;
  disabled?: boolean;
  /** The suggested action ("Probably nothing to record"): filled instead of outlined. */
  primary?: boolean;
  size?: 'sm' | 'default';
}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const longPressed = useRef(false);
  const cancel = () => clearTimeout(timer.current);

  return (
    <div className="flex">
      <Button
        type="button"
        size={size}
        variant={primary ? 'default' : 'outline'}
        disabled={disabled}
        className={cn('rounded-r-none', !primary && 'border-r-0')}
        onPointerDown={(e) => {
          longPressed.current = false;
          if (e.pointerType !== 'touch') return;
          timer.current = setTimeout(() => {
            longPressed.current = true;
            setOpen(true);
          }, LONG_PRESS_MS);
        }}
        onPointerUp={cancel}
        onPointerLeave={cancel}
        onPointerCancel={cancel}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => {
          if (longPressed.current) {
            longPressed.current = false;
            return;
          }
          onIgnore(null);
        }}
      >
        Ignore
      </Button>
      <Menu.Root open={open} onOpenChange={setOpen}>
        <Menu.Trigger
          aria-label="Ignore with a reason"
          disabled={disabled}
          render={
            <Button
              type="button"
              size={size}
              variant={primary ? 'default' : 'outline'}
              className={cn(
                // 44 px wide with touch (R21), beside Ignore.
                'rounded-l-none px-2 pointer-coarse:min-w-11',
                primary && 'border-l border-primary-foreground/25',
              )}
            />
          }
        >
          <ChevronDownIcon aria-hidden />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner side="bottom" align="end" sideOffset={4} className="z-[60]">
            <Menu.Popup className="min-w-48 rounded-xl bg-popover p-1 text-popover-foreground shadow-popover outline-none transition-[opacity,scale] duration-fast data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:opacity-0">
              <Menu.Group>
                <Menu.GroupLabel className="px-3 pt-2 pb-1 text-footnote text-muted-foreground">
                  Ignore because…
                </Menu.GroupLabel>
                {IGNORE_REASONS.map((r) => (
                  <Menu.Item
                    key={r}
                    onClick={() => onIgnore(r)}
                    className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 text-body outline-none select-none data-highlighted:bg-accent pointer-fine:min-h-8"
                  >
                    {IGNORE_REASON_LABEL[r]}
                  </Menu.Item>
                ))}
              </Menu.Group>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  );
}
