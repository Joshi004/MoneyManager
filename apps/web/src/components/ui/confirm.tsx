import { AlertDialog as A } from '@base-ui/react/alert-dialog';
import type * as React from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { BACKDROP } from './overlay';

interface ConfirmProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  confirmLabel: string;
  /** The cancel button's label. Default "Cancel". */
  cancelLabel?: string;
  destructive?: boolean;
  pending?: boolean;
  onConfirm: () => void;
}

/**
 * Confirmation before destructive actions (R22). Base UI, like the sheet and dialog, so a
 * confirm opened from inside a sheet nests in it instead of counting as a press outside it.
 */
export function Confirm({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  pending = false,
  onConfirm,
}: ConfirmProps) {
  return (
    <A.Root open={open} onOpenChange={(o) => onOpenChange(o)}>
      <A.Portal>
        {/* Above any sheet or dialog it was opened from, and dimming it too (Base UI skips a
            nested dialog's backdrop unless forced). */}
        <A.Backdrop forceRender className={cn(BACKDROP, 'z-[60]')} />
        <A.Popup className="fixed top-1/2 left-1/2 z-[60] grid w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 gap-4 rounded-2xl bg-popover p-5 text-popover-foreground shadow-popover outline-none transition-[opacity,scale] duration-fast ease-app data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:opacity-0">
          <A.Title className="text-lg font-semibold">{title}</A.Title>
          {description ? (
            <A.Description className="text-sm text-muted-foreground">{description}</A.Description>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <A.Close render={<Button variant="outline" />}>{cancelLabel}</A.Close>
            <Button
              variant={destructive ? 'destructive' : 'default'}
              disabled={pending}
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          </div>
        </A.Popup>
      </A.Portal>
    </A.Root>
  );
}
