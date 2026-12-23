import {
  addMonths,
  bridgeBreakdown,
  bridgePartValue,
  type BridgePart,
  type CategoryTotal,
  type MonthListItem,
  type NetWorthBridge,
} from '@mm/core';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { CategoryIcon } from '@/components/category-icon';
import { InstitutionLogo } from '@/components/institution-logo';
import { Money } from '@/components/money';
import { ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import { useAccounts, useCategories, useMonth } from '@/data';
import { monthLabel } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import {
  PART_LABEL,
  dayMonth,
  monthRange,
  monthTransactionsLink,
  openedInMonth,
  signedAmount,
} from '@/lib/net-worth';
import { transactionsLink } from '@/lib/report-view';

/**
 * What one part of a month's bridge is made of (SPEC §6.9 "Drill per part", v0.41; UX_PLAN
 * U11.4): Saved → income and spending with their top categories and the month's transactions;
 * Market → investments and other assets; Currency → each foreign account and the conversions;
 * Unaccounted → each account's gap and the month; Other changes → the accounts opened in the
 * month and the draft difference. Links replace the sheet's entry, so Back from the next page
 * comes back to Net worth without the sheet.
 */
export function BridgePartDetail({
  part,
  month,
  bridge,
  base,
  items,
}: {
  part: BridgePart;
  month: string;
  bridge: NetWorthBridge;
  base: string;
  /** The months list (for an imported month's combined range). */
  items: readonly MonthListItem[];
}) {
  const detail = useMonth(month);
  const accounts = useAccounts();
  const allCategories = useCategories();
  const money = useMoney();
  const navigate = useNavigate();
  const go = (to: string) => void navigate(to, { replace: true });
  const whole = (minor: number) => money(minor, base, { whole: true });
  const signed = (minor: number) => signedAmount(minor, whole);
  const value = bridgePartValue(bridge, part);
  const previous = addMonths(month, -1);
  const needsOpening = bridge.opening === null && (part === 'market' || part === 'other');

  const amount = (minor: number) => (
    <span
      className={cn(
        'font-medium whitespace-nowrap tabular-nums',
        minor > 0 && 'text-income-strong',
      )}
    >
      {signed(minor)}
    </span>
  );
  const note = (text: string) => <p className="px-1 text-subhead text-muted-foreground">{text}</p>;

  const head = (
    <p
      className={cn(
        'px-1 text-title font-semibold whitespace-nowrap tabular-nums',
        value !== null && value > 0 && 'text-income-strong',
      )}
      data-testid="nw-part-value"
    >
      {value === null || needsOpening ? 'Not available' : signed(value)}
    </p>
  );

  if (needsOpening) {
    return (
      <div className="flex flex-col gap-4" data-testid="nw-part">
        {head}
        {note(
          `${monthLabel(previous)} isn’t closed yet: ${PART_LABEL[part].toLowerCase()} is known once it is.`,
        )}
        <Button
          variant="outline"
          className="self-start"
          onClick={() => go(`/months/${previous}/close`)}
        >
          Close {monthLabel(previous).split(' ')[0]}
        </Button>
      </div>
    );
  }

  if (detail.isPending || accounts.isPending) return <LoadingList rows={3} />;
  if (detail.isLoadingError)
    return <ErrorState error={detail.error} onRetry={() => detail.refetch()} />;

  const b = bridgeBreakdown(detail.data, bridge);
  const range = monthRange(items, month);

  // Every category and account shows its icon or logo (U16).
  const logo = (accountId: string, name: string) => {
    const a = accounts.data?.find((x) => x.id === accountId);
    return (
      <InstitutionLogo
        account={{ type: a?.type ?? 'other', institution: a?.institution ?? null, name }}
        size={32}
      />
    );
  };
  const categories = (title: string, kind: 'income' | 'spending', list: CategoryTotal[]) =>
    list.length > 0 ? (
      <GroupedList title={title}>
        {list.map((c) => (
          <Row
            key={c.categoryId ?? 'none'}
            icon={
              <CategoryIcon
                category={allCategories.data?.find((x) => x.id === c.categoryId)}
                all={allCategories.data}
                size={32}
              />
            }
            title={c.name}
            value={<span className="tabular-nums">{whole(c.amount)}</span>}
            onClick={
              c.categoryId
                ? () => go(transactionsLink(range, {}, { kind, categoryId: c.categoryId }))
                : undefined
            }
          />
        ))}
      </GroupedList>
    ) : null;

  let body: ReactNode;
  switch (part) {
    case 'saved':
      body = (
        <>
          <GroupedList>
            <Row
              title="Income"
              value={
                b.saved.income === null ? (
                  'not available'
                ) : (
                  <Money minor={b.saved.income} currency={base} format="whole" kind="income" />
                )
              }
            />
            <Row
              title="Spending"
              value={
                b.saved.spending === null ? (
                  'not available'
                ) : (
                  <Money minor={b.saved.spending} currency={base} format="whole" />
                )
              }
            />
          </GroupedList>
          {categories('Top income', 'income', b.saved.incomeByCategory)}
          {categories('Top spending', 'spending', b.saved.spendingByCategory)}
          <Button variant="outline" onClick={() => go(monthTransactionsLink(items, month))}>
            View transactions
          </Button>
        </>
      );
      break;
    case 'market':
      body = (
        <>
          {bridge.imported ? (
            note('From the sheet’s passive income.')
          ) : b.market ? (
            <>
              <GroupedList>
                <Row title="Investments" value={amount(b.market.investments)} />
                <Row title="Other assets" value={amount(b.market.otherAssets)} />
              </GroupedList>
              {b.market.others.length > 0 ? (
                <GroupedList title="Other assets">
                  {b.market.others.map((o) => (
                    <Row
                      key={o.accountId}
                      title={o.name}
                      detail={`${whole(o.opening)} → ${whole(o.closing)}`}
                      value={amount(o.closing - o.opening)}
                    />
                  ))}
                </GroupedList>
              ) : null}
            </>
          ) : (
            note('The split between investments and other assets isn’t available for this month.')
          )}
          <Button variant="outline" onClick={() => go('/investments')}>
            Open Investments
          </Button>
        </>
      );
      break;
    case 'currency':
      body =
        bridge.imported || !b.currency ? (
          note(
            'Not available for imported months: the sheet’s figures hold currency moves inside Unaccounted.',
          )
        ) : b.currency.accounts.length === 0 && b.currency.conversions === 0 ? (
          note('No currency effect this month.')
        ) : (
          <GroupedList>
            {b.currency.accounts.map((a) => (
              <Row
                key={a.accountId}
                icon={logo(a.accountId, a.name)}
                title={a.name}
                detail={a.currency}
                value={amount(a.amount)}
              />
            ))}
            {b.currency.conversions !== 0 ? (
              <Row
                title="Conversions between your accounts"
                value={amount(b.currency.conversions)}
              />
            ) : null}
          </GroupedList>
        );
      break;
    case 'unaccounted':
      body = (
        <>
          {bridge.imported || !b.unaccounted ? (
            note('From the sheet’s figures (they include currency moves).')
          ) : b.unaccounted.accounts.length === 0 ? (
            note(
              bridge.soFar
                ? 'No gaps yet: they’re found when you close the month.'
                : 'No unaccounted money this month.',
            )
          ) : (
            <GroupedList>
              {b.unaccounted.accounts.map((a) => (
                <Row
                  key={a.accountId}
                  icon={logo(a.accountId, a.name)}
                  title={a.name}
                  value={amount(a.amount)}
                />
              ))}
            </GroupedList>
          )}
          <Button variant="outline" onClick={() => go(`/months/${month}`)}>
            Open {monthLabel(month).split(' ')[0]}
          </Button>
        </>
      );
      break;
    case 'start':
      body = (
        <>
          {note(
            `The cash sheet’s balances weren’t all right. ${monthLabel(month)} opens from the corrected ones: not income, spending or a gain.`,
          )}
          <GroupedList>
            {b.start.map((a) => (
              <Row
                key={a.accountId}
                icon={logo(a.accountId, a.name)}
                title={a.name}
                detail={
                  a.sheet === null
                    ? 'Not on the cash sheet'
                    : `${whole(a.sheet)} → ${whole(a.opening)}`
                }
                value={amount(a.opening - (a.sheet ?? 0))}
              />
            ))}
          </GroupedList>
        </>
      );
      break;
    case 'other': {
      // One listed under Starting balances corrected isn't here too.
      const opened = openedInMonth(accounts.data ?? [], month).filter(
        (a) => !b.start.some((s) => s.accountId === a.id),
      );
      const draft = b.other?.draftDifference ?? 0;
      body =
        opened.length === 0 && draft === 0 ? (
          note('Nothing else changed.')
        ) : (
          <>
            {opened.length > 0 ? (
              <GroupedList title="Opened this month">
                {opened.map((a) => (
                  <Row
                    key={a.id}
                    icon={<InstitutionLogo account={a} size={32} />}
                    title={a.name}
                    detail={`Opened ${dayMonth(a.openingDate)}`}
                    value={
                      <Money
                        minor={a.openingBalance}
                        currency={a.currency}
                        format="whole"
                        className="font-medium"
                      />
                    }
                  />
                ))}
              </GroupedList>
            ) : null}
            {draft !== 0 ? (
              <GroupedList>
                <Row
                  title="Rates, prices or balances not in the month’s draft"
                  value={amount(draft)}
                />
              </GroupedList>
            ) : null}
          </>
        );
      break;
    }
  }

  return (
    <div className="flex flex-col gap-4" data-testid="nw-part">
      {head}
      {body}
    </div>
  );
}
