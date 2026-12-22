import { Money } from '@/components/money';
import type { AccountWithBalance } from '@/data';
import { groupTotal, type AccountGroup } from '@/lib/accounts';

/** A group's subtotal, read like its accounts: the card group as "Outstanding ₹…". */
export function GroupSubtotal({
  group,
  base,
}: {
  group: AccountGroup<AccountWithBalance>;
  base: string;
}) {
  const total = groupTotal(group);
  if (!total) return null;
  const foreign = group.accounts.some((a) => a.currency !== base && !a.hideBalance);
  return (
    <span data-testid="group-total" className="text-footnote text-muted-foreground tabular-nums">
      {total.label ? `${total.label} ` : ''}
      {foreign ? '≈ ' : ''}
      <Money minor={total.minor} currency={base} />
    </span>
  );
}
