import type { AllocationSlice, PortfolioView } from '@mm/core';
import type { ReactNode } from 'react';
import { ChartCard } from '@/components/charts';
import { Money } from '@/components/money';
import { Disclosure } from '@/components/ui/disclosure';
import { useMoney } from '@/lib/format';
import { TYPE_LABEL, type InvestmentsSegment } from '@/lib/portfolio';
import { percent } from '@/lib/report-view';

const TYPE_COLOR = { equity: 'var(--wealth-stocks)', mf: 'var(--wealth-funds)' } as const;

const typeLabel = (key: string) => TYPE_LABEL[key as keyof typeof TYPE_LABEL] ?? key;

/**
 * Allocation (UX_PLAN U12.5, decision 6): Stocks against Mutual funds as one 100 % bar (on All),
 * stocks by sector and funds by fund category as bar lists, each a share of its type's current
 * value ("Unclassified" when an instrument has none). On the Mac three cards in a row under the
 * table; on the phone the type bar, then the two lists behind "By sector" and "By fund
 * category". Bars carry their % as text; the cards' Table view has the exact figures.
 */
export function Allocation({
  p,
  segment,
  wide,
}: {
  p: PortfolioView;
  segment: InvestmentsSegment;
  wide: boolean;
}) {
  const showType = segment === 'all' && p.byType.filter((s) => s.currentValue > 0).length > 1;
  const showSector = segment !== 'mf' && p.byEquitySector.length > 0;
  const showCategory = segment !== 'equity' && p.byFundCategory.length > 0;
  if (!showType && !showSector && !showCategory) return null;

  const sector = showSector ? (
    <SliceList slices={p.byEquitySector} color={TYPE_COLOR.equity} currency={p.currency} />
  ) : null;
  const category = showCategory ? (
    <SliceList slices={p.byFundCategory} color={TYPE_COLOR.mf} currency={p.currency} />
  ) : null;

  return (
    <section aria-labelledby="allocation-heading" className="mt-6 flex flex-col gap-3">
      <h2
        id="allocation-heading"
        className="px-4 text-footnote font-medium text-muted-foreground uppercase"
      >
        Allocation
      </h2>
      {wide ? (
        <div className="grid grid-cols-3 items-start gap-4">
          {showType ? <TypeCard p={p} /> : null}
          {showSector ? (
            <SliceCard
              title="Stocks by sector"
              subtitle="Share of the stocks’ current value"
              slices={p.byEquitySector}
              currency={p.currency}
              testId="allocation-sector"
            >
              {sector}
            </SliceCard>
          ) : null}
          {showCategory ? (
            <SliceCard
              title="Funds by category"
              subtitle="Share of the funds’ current value"
              slices={p.byFundCategory}
              currency={p.currency}
              testId="allocation-fund-category"
            >
              {category}
            </SliceCard>
          ) : null}
        </div>
      ) : (
        <>
          {showType ? <TypeCard p={p} /> : null}
          {showSector ? (
            <Disclosure
              title="By sector"
              summary={topSlices(p.byEquitySector)}
              data-testid="allocation-sector"
            >
              {sector}
            </Disclosure>
          ) : null}
          {showCategory ? (
            <Disclosure
              title="By fund category"
              summary={topSlices(p.byFundCategory)}
              data-testid="allocation-fund-category"
            >
              {category}
            </Disclosure>
          ) : null}
        </>
      )}
    </section>
  );
}

/** "FMCG 42.0 % · Power 30.1 %": a collapsed list's two largest slices. */
function topSlices(slices: readonly AllocationSlice[]): string {
  return [...slices]
    .sort((a, b) => b.currentValue - a.currentValue)
    .slice(0, 2)
    .map((s) => `${s.key} ${percent(s.currentShareBp)}`)
    .join(' · ');
}

function tableOf(
  slices: readonly AllocationSlice[],
  labelOf: (k: string) => string,
  money: ReturnType<typeof useMoney>,
  currency: string,
) {
  return {
    columns: ['', 'Current value', 'Share', 'Invested', 'Share'],
    rows: slices.map((s) => [
      labelOf(s.key),
      money(s.currentValue, currency),
      percent(s.currentShareBp),
      money(s.invested, currency),
      percent(s.investedShareBp),
    ]),
  };
}

/** Stocks against Mutual funds: one 100 % bar in the wealth colours, a row each. */
function TypeCard({ p }: { p: PortfolioView }) {
  const money = useMoney();
  // Stocks first, as everywhere on the page.
  const slices = (['equity', 'mf'] as const)
    .map((key) => p.byType.find((s) => s.key === key))
    .filter((s): s is AllocationSlice => s !== undefined && s.currentValue > 0);
  const label = slices.map((s) => `${typeLabel(s.key)} ${percent(s.currentShareBp)}`).join(', ');
  return (
    <ChartCard
      title="Stocks and mutual funds"
      subtitle="Share of the current value"
      testId="allocation-type"
      table={tableOf(p.byType, typeLabel, money, p.currency)}
    >
      <div
        role="img"
        aria-label={label}
        className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full"
      >
        {slices.map((s) => (
          <span
            key={s.key}
            className="h-full min-w-1"
            style={{
              width: `${(s.currentShareBp ?? 0) / 100}%`,
              background: TYPE_COLOR[s.key as keyof typeof TYPE_COLOR],
            }}
          />
        ))}
      </div>
      <ul className="mt-3 flex flex-col gap-1.5 text-sm">
        {slices.map((s) => (
          <li key={s.key} className="flex items-center gap-2">
            <span
              aria-hidden
              className="size-2.5 shrink-0 rounded-sm"
              style={{ background: TYPE_COLOR[s.key as keyof typeof TYPE_COLOR] }}
            />
            <span className="min-w-0 flex-1 truncate">{typeLabel(s.key)}</span>
            <Money minor={s.currentValue} currency={p.currency} format="whole" />
            <span className="w-14 text-right tabular-nums">{percent(s.currentShareBp)}</span>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}

function SliceCard({
  title,
  subtitle,
  slices,
  currency,
  testId,
  children,
}: {
  title: string;
  subtitle: string;
  slices: readonly AllocationSlice[];
  currency: string;
  testId: string;
  children: ReactNode;
}) {
  const money = useMoney();
  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      testId={testId}
      table={tableOf(slices, (k) => k, money, currency)}
    >
      {children}
    </ChartCard>
  );
}

/** Sorted horizontal bars in one hue, the share and value written beside each. */
function SliceList({
  slices,
  color,
  currency,
}: {
  slices: readonly AllocationSlice[];
  color: string;
  currency: string;
}) {
  const money = useMoney();
  const sorted = [...slices].sort((a, b) => b.currentValue - a.currentValue);
  const max = Math.max(1, ...sorted.map((s) => s.currentShareBp ?? 0));
  return (
    <ul className="flex flex-col gap-2">
      {sorted.map((s) => (
        <li
          key={s.key}
          className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-sm"
          title={`${s.key}: ${money(s.currentValue, currency)} (${percent(s.currentShareBp)}); invested ${money(s.invested, currency)}`}
        >
          <span className="truncate">{s.key}</span>
          <span className="text-right whitespace-nowrap tabular-nums">
            <Money
              minor={s.currentValue}
              currency={currency}
              format="whole"
              className="text-muted-foreground"
            />
            <span className="ml-2 inline-block w-14">{percent(s.currentShareBp)}</span>
          </span>
          <span aria-hidden className="col-span-2 h-2 rounded-full bg-muted">
            <span
              className="block h-2 rounded-full"
              style={{
                width: `${((s.currentShareBp ?? 0) / max) * 100}%`,
                minWidth: 4,
                background: color,
              }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}
