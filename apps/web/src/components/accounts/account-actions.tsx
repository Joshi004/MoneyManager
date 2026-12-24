import { Menu } from '@base-ui/react/menu';
import { clsx } from 'clsx';
import {
  ArrowLeftRightIcon,
  ArchiveIcon,
  CreditCardIcon,
  EllipsisIcon,
  FileSpreadsheetIcon,
  PencilIcon,
  PencilLineIcon,
  PlusIcon,
} from 'lucide-react';
import type * as React from 'react';
import { Link } from 'react-router';
import { buttonVariants } from '@/components/ui/button';
import { MENU_ITEM, MENU_POPUP } from '@/components/ui/menu';
import type { AccountWithBalance } from '@/data';
import { accountLinks } from '@/lib/accounts';
import { useLayout } from '@/lib/layout';

/** A phone's action: icon over label in one of equal columns, ≥ 44 px (UX_PLAN U10.3). */
const TILE =
  'flex min-h-16 min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl bg-card px-2 py-2 text-footnote font-medium text-primary outline-none transition-[background-color,transform] duration-fast select-none hover:bg-accent/60 active:scale-[0.97] active:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:active:scale-100 [&_svg]:size-5';

/**
 * The account page's actions (SPEC §6.1, v0.40): **Add** (a transaction on the account),
 * **Transfer** (from it) or **Pay bill** on a credit card (a transfer to it), and **Reset
 * balance**, "Update value" on an `other` account (not for an account whose balance is hidden),
 * and **Statement** on a bank account or card (SPEC §6.8). Add and Transfer open the form over the
 * page, prefilled. Equal columns on phones and tablets (four actions make two rows on a phone), a
 * row of buttons on the desktop.
 */
export function AccountActions({
  account,
  onResetBalance,
}: {
  account: Pick<AccountWithBalance, 'id' | 'type' | 'hideBalance'>;
  onResetBalance: () => void;
}) {
  const links = accountLinks(account);
  const isCard = account.type === 'credit_card';
  const items: ActionItem[] = [
    { label: 'Add', icon: <PlusIcon aria-hidden />, to: links.add },
    {
      label: links.transfer.label,
      icon: isCard ? <CreditCardIcon aria-hidden /> : <ArrowLeftRightIcon aria-hidden />,
      to: links.transfer.href,
    },
    ...(account.hideBalance
      ? []
      : [
          {
            label: account.type === 'other' ? 'Update value' : 'Reset balance',
            icon: <PencilLineIcon aria-hidden />,
            onClick: onResetBalance,
          },
        ]),
    ...(account.type === 'bank' || isCard
      ? [
          {
            label: 'Statement',
            icon: <FileSpreadsheetIcon aria-hidden />,
            to: `/statements?accountId=${account.id}`,
          },
        ]
      : []),
  ];
  return <ActionTiles items={items} />;
}

export interface ActionItem {
  label: string;
  icon: React.ReactNode;
  to?: string;
  onClick?: () => void;
}

/** The account page's action tiles or buttons, for every account (an Owed balance has its own). */
export function ActionTiles({ items }: { items: readonly ActionItem[] }) {
  const desktop = useLayout().layout === 'desktop';
  const cls = desktop ? buttonVariants({ variant: 'outline' }) : TILE;
  return (
    <div
      role="group"
      aria-label="Account actions"
      data-testid="account-actions"
      className={clsx(
        desktop
          ? 'flex flex-wrap gap-2'
          : items.length === 4
            ? 'grid grid-cols-2 gap-2 sm:grid-cols-4'
            : items.length === 1
              ? 'grid'
              : 'grid grid-cols-3 gap-2',
      )}
    >
      {items.map((item) =>
        item.to ? (
          <Link key={item.label} to={item.to} className={cls}>
            {item.icon}
            <span className="text-center leading-tight">{item.label}</span>
          </Link>
        ) : (
          <button key={item.label} type="button" onClick={item.onClick} className={cls}>
            {item.icon}
            <span className="text-center leading-tight">{item.label}</span>
          </button>
        ),
      )}
    </div>
  );
}

/**
 * The page's ⋯ "More actions" menu (SPEC §6.1, v0.40): **Edit account**, **Reset balance** on an
 * Owed balance (its other actions fill the page), and **Close account** while it is open (the
 * page asks first).
 */
export function AccountMenu({
  active,
  onEdit,
  onResetBalance,
  onClose,
}: {
  active: boolean;
  onEdit: () => void;
  /** Left out when Reset balance is one of the page's actions. */
  onResetBalance?: (() => void) | undefined;
  onClose: () => void;
}) {
  const items = [
    { label: 'Edit account', icon: <PencilIcon aria-hidden />, run: onEdit, destructive: false },
    ...(onResetBalance
      ? [
          {
            label: 'Reset balance',
            icon: <PencilLineIcon aria-hidden />,
            run: onResetBalance,
            destructive: false,
          },
        ]
      : []),
    ...(active
      ? [
          {
            label: 'Close account',
            icon: <ArchiveIcon aria-hidden />,
            run: onClose,
            destructive: true,
          },
        ]
      : []),
  ];
  return (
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
            {items.map((a) => (
              <Menu.Item
                key={a.label}
                onClick={a.run}
                className={clsx(MENU_ITEM, a.destructive && 'text-destructive')}
              >
                {a.icon}
                {a.label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
