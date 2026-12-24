import { CopyIcon } from 'lucide-react';
import { Link } from 'react-router';
import { useMoney } from '@/lib/format';
import { duplicateDetail, duplicateText } from '@/lib/duplicate-text';
import { cn } from '@/lib/utils';
import { LINK_BUTTON } from './styles';
import type { FormModel, TransactionFormData } from './use-transaction-form';

/**
 * May already be recorded (SPEC §6.2, v0.47; UX_PLAN U7b): above Add's save button, the closest
 * transaction in the ledger with this amount on this account within ±2 days, "and N more" when
 * there are several. The match opens that transaction; saving is never blocked.
 */
export function MaybeDuplicate({
  f,
  data,
  onOpen,
}: {
  f: FormModel;
  data: TransactionFormData;
  onOpen: (id: string) => void;
}) {
  const money = useMoney();
  const [first] = f.duplicates;
  if (!first) return null;
  const more = f.duplicates.length - 1;
  return (
    <p
      data-testid="maybe-duplicate"
      role="status"
      className="flex flex-wrap items-center gap-x-1 text-footnote text-muted-foreground"
    >
      <span>May already be recorded:</span>{' '}
      <Link
        to={`/transactions/${first.id}`}
        replace
        className={cn(LINK_BUTTON, 'max-w-full min-w-0')}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          onOpen(first.id);
        }}
      >
        <span className="truncate">{duplicateText(first, data, money)}</span>
      </Link>
      {more > 0 ? <span> (and {more} more)</span> : null}
    </p>
  );
}

/**
 * The same for an Inbox item (SPEC §6.7, v0.62; UX_PLAN U8b), highlighted: the message says the
 * bank has this payment, so a match is usually the same one. Merge is right below, and Confirm asks.
 */
export function InboxDuplicate({ f, data }: { f: FormModel; data: TransactionFormData }) {
  const money = useMoney();
  const [first] = f.duplicates;
  if (!first) return null;
  const more = f.duplicates.length - 1;
  return (
    <p
      data-testid="inbox-maybe-duplicate"
      role="status"
      className="flex gap-2 rounded-xl bg-warning-fill/15 px-3 py-2.5 text-sm"
    >
      <CopyIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
      <span className="min-w-0">
        <span className="font-medium text-warning">May already be recorded</span>
        <span className="block">
          {duplicateDetail(first, data, money)}
          {more > 0 ? ` (and ${more} more)` : ''}
        </span>
      </span>
    </p>
  );
}
