import { ChevronDownIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { rowItemClass } from '@/components/ui/grouped-list';
import type { AccountWithBalance } from '@/data';
import { splitSettled } from '@/lib/owed';
import { cn } from '@/lib/utils';

/**
 * The Owed group's rows (SPEC §6.2 *Owed*): the open balances, then "2 settled", which shows those
 * at 0 in place. It opens by itself when the account shown beside the list is (or becomes) one of
 * them, so the Mac's selection is always visible.
 */
export function OwedRows({
  accounts,
  selectedId,
  row,
}: {
  accounts: AccountWithBalance[];
  selectedId: string | null;
  row: (account: AccountWithBalance) => ReactNode;
}) {
  const { open, settled } = splitSettled(accounts);
  const [expanded, setExpanded] = useState(false);
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const selected = settled.some((a) => a.id === selectedId) ? selectedId : null;
  if (selected !== openedFor) {
    setOpenedFor(selected);
    if (selected !== null) setExpanded(true);
  }
  return (
    <>
      {open.map(row)}
      {settled.length > 0 ? (
        <li className={rowItemClass(false)}>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="flex min-h-11 w-full cursor-pointer items-center gap-2 px-4 py-2.5 text-left text-subhead text-muted-foreground outline-none hover:bg-accent/60 focus-visible:bg-accent pointer-fine:min-h-9 pointer-fine:px-3 pointer-fine:py-1.5"
          >
            <span className="flex-1">{settled.length} settled</span>
            <ChevronDownIcon
              aria-hidden
              className={cn('size-4 transition-transform duration-fast', expanded && 'rotate-180')}
            />
          </button>
        </li>
      ) : null}
      {expanded ? settled.map(row) : null}
    </>
  );
}
