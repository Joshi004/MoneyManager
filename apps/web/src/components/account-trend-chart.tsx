/**
 * An account's balance at each month-end of the last 12 months (UX_PLAN U10.3, SPEC §6.1 v0.40):
 * bars in the account's currency, a credit card's as what it owes ("Outstanding at month-end").
 * A closed month shows its closed figure, an open one the ledger's, the current month today's
 * balance; months before the account opened are gaps. Tapping or clicking a bar, or ←/→ with the
 * chart focused, picks the month shown in the fixed readout under it; the Table view lists all.
 * Loaded as its own chunk (`React.lazy`), so Recharts stays out of the main bundle.
 */
import type { TrendPoint, TrendSource } from '@mm/core';
import { useMemo, useState, type KeyboardEvent } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { ChartCard } from '@/components/charts';
import { owedBalanceText } from '@/lib/accounts';
import { axisProps } from '@/lib/chart-format';
import { useAxisMoney, useMoney } from '@/lib/format';
import { monthShortName, shortMonthLabel } from '@/lib/dates';

const BAR = 'var(--chart-spending)';

const SOURCE_TEXT: Record<TrendSource, string> = {
  closed: 'closed',
  ledger: 'not closed yet',
  today: 'today',
};

function monthText(month: string, style: 'short' | 'long'): string {
  return style === 'short' ? monthShortName(month) : shortMonthLabel(month);
}

export default function AccountTrendChart({
  points,
  currency,
  isCard,
  isOwed = false,
}: {
  points: readonly TrendPoint[];
  /** The account's own currency. */
  currency: string;
  /** A credit card: bars show what it owes, as a positive amount. */
  isCard: boolean;
  /** An Owed balance: the figures read "Owes you ₹500", "You owe ₹50" or "Settled" (v0.63). */
  isOwed?: boolean;
}) {
  const money = useMoney();
  const axisMoney = useAxisMoney();
  const rows = useMemo(
    () =>
      points.map((p) => ({
        ...p,
        label: monthText(p.month, 'short'),
        // −0 would read "-₹0" on a paid-off card.
        value: p.balance === null ? null : isCard ? -p.balance || 0 : p.balance,
      })),
    [points, isCard],
  );
  const flat = rows.every((r) => !r.value);
  const below = !flat && rows.every((r) => !r.value || r.value < 0);
  const figure = (value: number) =>
    isOwed ? owedBalanceText(value, currency, money) : money(value, currency);
  const [picked, setPicked] = useState<number | null>(null);
  const index = picked ?? rows.length - 1;
  const shown = rows[index];
  const title = isCard ? 'Outstanding at month-end' : 'Balance at month-end';

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const delta = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (delta === 0) return;
    e.preventDefault();
    setPicked(Math.min(rows.length - 1, Math.max(0, index + delta)));
  }

  const readout = shown
    ? [
        shown.source === 'today' ? 'Today' : monthText(shown.month, 'long'),
        shown.value === null ? 'not open yet' : figure(shown.value),
        ...(shown.source && shown.source !== 'today' ? [SOURCE_TEXT[shown.source]] : []),
      ].join(' · ')
    : null;

  return (
    <ChartCard
      title={title}
      subtitle={`Last ${rows.length} months, in ${currency}`}
      testId="account-trend"
      table={{
        columns: ['Month', isCard ? 'Outstanding' : 'Balance', 'Source'],
        rows: rows.map((r) => [
          monthText(r.month, 'long'),
          r.value === null ? '—' : figure(r.value),
          r.source ? SOURCE_TEXT[r.source] : 'not open yet',
        ]),
      }}
      panel={
        readout ? (
          <p
            data-testid="trend-readout"
            aria-live="polite"
            className="text-sm font-medium tabular-nums"
          >
            {readout}
          </p>
        ) : null
      }
    >
      <div
        role="group"
        tabIndex={0}
        aria-label={`${title}: use the left and right arrow keys to pick a month`}
        onKeyDown={onKeyDown}
        className="rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <ResponsiveContainer width="100%" height={180}>
          <BarChart
            data={rows}
            onClick={(s) => {
              const i = rows.findIndex((r) => r.label === s?.activeLabel);
              if (i !== -1) setPicked(i);
            }}
          >
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey="label" {...axisProps} minTickGap={4} interval="preserveStartEnd" />
            <YAxis
              {...axisProps}
              axisLine={false}
              width={52}
              // All zero (a paid-off card, an empty account): one ₹0 line, not five.
              {...(flat ? { ticks: [0], domain: [0, 1] } : {})}
              // All below zero: the axis still reaches 0, which the bars hang from.
              {...(below ? { domain: ['auto', 0] } : {})}
              tickFormatter={(v: number) => axisMoney(v, currency)}
            />
            <Bar
              dataKey="value"
              isAnimationActive={false}
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
              className="cursor-pointer"
            >
              {rows.map((r, i) => (
                <Cell key={r.month} fill={BAR} fillOpacity={i === index ? 1 : 0.4} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
