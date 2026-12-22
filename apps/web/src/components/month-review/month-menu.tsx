import { Menu } from '@base-ui/react/menu';
import { EllipsisIcon, LockOpenIcon } from 'lucide-react';
import { useState } from 'react';
import { UnlockMonthDialog } from '@/components/month-lock';
import { MENU_ITEM, MENU_POPUP } from '@/components/ui/menu';

/**
 * A locked month's ⋯ "More actions" menu (UX_PLAN U14.3, decision 13): **Unlock month**, which
 * asks for the reason (the dialog is unchanged). Unlocking is rare and undoes a close, so it
 * isn't a button on the page any more.
 */
export function MonthMenu({ month }: { month: string }) {
  const [unlocking, setUnlocking] = useState(false);
  return (
    <>
      <Menu.Root>
        <Menu.Trigger
          aria-label="More actions"
          className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-primary outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 data-popup-open:bg-accent pointer-fine:size-9 pointer-fine:text-muted-foreground"
        >
          <EllipsisIcon aria-hidden className="size-5" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner side="bottom" align="end" sideOffset={4} className="z-[60]">
            <Menu.Popup className={MENU_POPUP}>
              <Menu.Item onClick={() => setUnlocking(true)} className={MENU_ITEM}>
                <LockOpenIcon aria-hidden />
                Unlock month
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      <UnlockMonthDialog month={month} open={unlocking} onOpenChange={setUnlocking} />
    </>
  );
}
