import {
  UNCATEGORIZED_ID,
  formatQuantity,
  isTradeType,
  type Category,
  type Transaction,
} from '@mm/core';
import { ArrowLeftRightIcon, CoinsIcon, LockIcon, TrendingUpIcon } from 'lucide-react';
import { Link } from 'react-router';
import { CategoryIcon } from '@/components/category-icon';
import { useInstruments, useLockedMonths, type AccountWithBalance } from '@/data';
import { categoryPath } from '@/lib/categories';
import { eventTime } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { transferLabel } from '@/lib/labels';
import { cn } from '@/lib/utils';

/**
 * Rows that move money between your own accounts or holdings keep a type icon; the others lead
 * with their category's icon (UX_PLAN.md U3.7).
 */
const TYPE_ICON = {
  transfer: ArrowLeftRightIcon,
  investment: TrendingUpIcon,
  redemption: CoinsIcon,
} as const;

export function TransactionRow({
  txn,
  accounts,
  categories,
}: {
  txn: Transaction;
  accounts: readonly AccountWithBalance[];
  categories: readonly Category[];
}) {
  const money = useMoney();
  const locked = useLockedMonths()(txn.date);
  const account = accounts.find((a) => a.id === txn.accountId);
  const counter = accounts.find((a) => a.id === txn.counterAccountId);
  const TypeIcon =
    txn.type === 'transfer' || txn.type === 'investment' || txn.type === 'redemption'
      ? TYPE_ICON[txn.type]
      : null;
  const category = categories.find((c) => c.id === (txn.categoryId ?? UNCATEGORIZED_ID));
  const isTransfer = txn.type === 'transfer';
  const isTrade = isTradeType(txn.type);
  // Investments, redemptions and dividends name their instrument (SPEC §6.6).
  const instruments = useInstruments({ enabled: txn.instrumentId !== null });
  const instrument = instruments.data?.find((i) => i.id === txn.instrumentId);
  const folio = instrument?.folios.find((f) => f.id === txn.folioId);

  const title = isTransfer
    ? transferLabel(account?.type, counter?.type)
    : isTrade
      ? (instrument?.name ?? (txn.type === 'investment' ? 'Investment' : 'Redemption'))
      : txn.merchant || categoryPath(categories, txn.categoryId) || 'Uncategorized';
  const subtitle = isTransfer
    ? `${account?.name ?? '?'} → ${counter?.name ?? '?'}`
    : isTrade
      ? [txn.type === 'investment' ? 'Buy' : 'Sell', folio?.platform, account?.name]
          .filter(Boolean)
          .join(' · ')
      : [
          txn.merchant ? categoryPath(categories, txn.categoryId) : null,
          instrument?.name,
          account?.name,
          txn.type === 'refund' ? 'Refund' : null,
        ]
          .filter(Boolean)
          .join(' · ');

  // R22: income green, expenses default text, transfers muted; refunds read as money back.
  // Investments and redemptions move money between your own holdings: muted, like transfers.
  const muted = isTransfer || isTrade;
  const positive = txn.type === 'income' || txn.type === 'refund';
  const amount = money(txn.amount, txn.currency);
  // Second line under the amount: what the merchant charged (a foreign spend), or what arrived
  // (a cross-currency transfer).
  const secondary =
    txn.originalAmount !== null && txn.originalCurrency
      ? `${txn.originalCurrency} ${money(txn.originalAmount, txn.originalCurrency, { symbol: false, alwaysShowDecimals: true })}${txn.amountIsEstimate ? ' · est.' : ''}`
      : isTransfer && counter && counter.currency !== txn.currency && txn.counterAmount !== null
        ? `→ ${money(txn.counterAmount, counter.currency)}`
        : isTrade
          ? txn.quantity === null
            ? 'units pending'
            : `${formatQuantity(txn.quantity)} ${instrument?.type === 'equity' ? 'shares' : 'units'}`
          : null;

  return (
    <Link
      to={`/transactions/${txn.id}`}
      className="flex min-h-14 items-center gap-3 rounded-lg px-2 py-2 hover:bg-accent/60"
    >
      {TypeIcon ? (
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
          <TypeIcon className="size-5" />
        </span>
      ) : (
        <CategoryIcon category={category} all={categories} />
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 truncate font-medium">
          <span className="truncate">{title}</span>
          {locked ? (
            <LockIcon
              className="size-3.5 shrink-0 text-muted-foreground"
              aria-label="In a locked month"
              data-testid="txn-locked"
            />
          ) : null}
        </span>
        <span className="block truncate text-sm text-muted-foreground">
          {txn.occurredAt ? (
            <span data-testid="txn-time">{eventTime(txn.occurredAt, txn.utcOffset)} · </span>
          ) : null}
          {subtitle}
          {txn.note ? ` · ${txn.note}` : ''}
        </span>
        {txn.labels.length > 0 || txn.source === 'import' ? (
          <span className="mt-0.5 flex flex-wrap gap-1">
            {txn.source === 'import' ? (
              <span
                className="rounded bg-secondary px-1.5 text-xs text-muted-foreground"
                data-testid="txn-imported"
              >
                Imported
              </span>
            ) : null}
            {txn.labels.map((l) => (
              <span
                key={l.id}
                className="rounded-full border px-2 text-xs text-muted-foreground"
                data-testid="txn-label"
              >
                {l.name}
              </span>
            ))}
          </span>
        ) : null}
      </span>
      <span className="shrink-0 text-right tabular-nums">
        <span
          className={cn(
            'block font-medium',
            positive && 'text-income-strong',
            muted && 'text-muted-foreground',
          )}
        >
          {positive ? '+' : muted ? '' : '−'}
          {amount}
        </span>
        {secondary ? (
          <span className="block text-xs text-muted-foreground" data-testid="txn-secondary">
            {secondary}
          </span>
        ) : null}
      </span>
    </Link>
  );
}
