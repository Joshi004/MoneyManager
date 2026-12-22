import { CreditCardIcon, PlusIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import { useUpdateAccount, type AccountWithBalance } from '@/data';
import { cardLabel, withCardClosed } from '@/lib/accounts';

/**
 * The account's cards on its page (SPEC §6.1, v0.40): "Debit ··8891" on a bank account, "Card
 * ··1234" on a credit card, each Active or Closed with its name. An open card on an open account
 * has **Close card**, which acts at once and offers Undo (a closed card is kept, SPEC v0.26);
 * reopening one, and adding one, is done in Edit.
 */
export function LinkedCards({
  account,
  onEdit,
}: {
  account: Pick<AccountWithBalance, 'id' | 'type' | 'status' | 'cards'>;
  onEdit: () => void;
}) {
  const update = useUpdateAccount();
  const active = account.status === 'active';

  async function closeCard(index: number) {
    const before = account.cards;
    const label = cardLabel(account.type, before[index]!.last4);
    try {
      await update.mutateAsync({ id: account.id, cards: withCardClosed(before, index, true) });
      // `mutateAsync`, not per-call callbacks: Undo must work after the page re-renders.
      toast.success(`${label} closed`, {
        action: {
          label: 'Undo',
          onClick: () => {
            update
              .mutateAsync({ id: account.id, cards: withCardClosed(before, index, false) })
              .then(() => toast.success(`${label} reopened`))
              .catch((err: unknown) =>
                toast.error(err instanceof Error ? err.message : 'Could not reopen the card'),
              );
          },
        },
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not close the card');
    }
  }

  return (
    <GroupedList title="Cards" data-testid="linked-cards">
      {account.cards.map((c, i) => {
        const label = cardLabel(account.type, c.last4);
        return (
          <Row
            key={`${c.last4}-${i}`}
            icon={
              <span className="flex size-8 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                <CreditCardIcon aria-hidden className="size-4" />
              </span>
            }
            title={<span className="tabular-nums">{label}</span>}
            detail={[c.closed ? 'Closed' : 'Active', c.name].filter(Boolean).join(' · ')}
            value={
              active && !c.closed ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="-mr-2 text-primary"
                  aria-label={`Close card ··${c.last4}`}
                  disabled={update.isPending}
                  onClick={() => void closeCard(i)}
                >
                  Close card
                </Button>
              ) : undefined
            }
          />
        );
      })}
      {active ? (
        <Row
          icon={<PlusIcon aria-hidden className="size-5 text-primary" />}
          title={<span className="text-primary">Add card</span>}
          chevron={false}
          onClick={onEdit}
        />
      ) : null}
    </GroupedList>
  );
}
