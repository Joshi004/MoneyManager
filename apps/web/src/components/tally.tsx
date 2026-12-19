import type { CategoryTotal, ImportedFiguresView, MonthTally } from '@mm/core';
import { Card } from '@/components/ui/misc';
import { useMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

function Line({
  label,
  value,
  currency,
  strong = false,
  signed = false,
  hint,
  testId,
}: {
  label: string;
  value: number;
  currency: string;
  strong?: boolean;
  /** Show + for positive values. */
  signed?: boolean;
  hint?: string;
  testId?: string;
}) {
  const money = useMoney();
  return (
    <div
      className={cn('flex items-baseline justify-between gap-3 py-1.5', strong && 'font-semibold')}
      data-testid={testId}
    >
      <span>
        {label}
        {hint ? (
          <span className="block text-xs font-normal text-muted-foreground">{hint}</span>
        ) : null}
      </span>
      <span className="shrink-0 tabular-nums">
        {signed && value > 0 ? '+' : ''}
        {money(value, currency)}
      </span>
    </div>
  );
}

/** The overall tally in the base currency (SPEC §6.4). */
export function TallyCard({ tally }: { tally: MonthTally }) {
  const t = tally.totals;
  const c = tally.baseCurrency;
  const gap = t.unaccountedSpend;
  return (
    <Card className="divide-y px-4 py-2" aria-label="Tally">
      <div>
        <Line label="Opening Total Cash" value={t.openingTotalCash} currency={c} />
        <Line label="Income" value={t.income} currency={c} signed />
        <Line label="Closing Total Cash" value={t.closingTotalCash} currency={c} />
        <Line
          label="Implied outflow"
          value={t.impliedOutflow}
          currency={c}
          strong
          hint="Opening + income − closing"
        />
      </div>
      <div>
        <Line label="Invested" value={-t.netInvested} currency={c} signed />
        <Line
          label="FX effect"
          value={t.fxEffect}
          currency={c}
          signed
          hint={
            t.fxEffect === 0
              ? undefined
              : t.fxEffect > 0
                ? 'Gain from exchange rates'
                : 'Loss from exchange rates'
          }
        />
        <Line label="Implied spend" value={t.impliedSpend} currency={c} strong />
        <Line
          label="Counted expense"
          value={t.countedExpense}
          currency={c}
          hint="Expenses − refunds"
        />
      </div>
      <div
        className={cn('-mx-4 px-4', gap !== 0 && 'bg-destructive/5')}
        data-testid="unaccounted-spend"
      >
        <Line
          label="Unaccounted spend"
          value={gap}
          currency={c}
          strong
          hint={gap === 0 ? 'Everything is accounted for' : 'Implied spend − counted expense'}
        />
      </div>
    </Card>
  );
}

/** The old sheet's figures, so history stays comparable (SPEC §6.4 legacy metrics). */
export function LegacyCard({ tally }: { tally: MonthTally }) {
  const money = useMoney();
  const l = tally.legacy;
  const c = tally.baseCurrency;
  return (
    <Card className="px-4 py-2" aria-label="Sheet figures">
      <Line
        label="Total Cash"
        value={l.totalCash}
        currency={c}
        hint="Credit-card debt included"
        testId="legacy-total-cash"
      />
      <Line
        label="Total Reduction"
        value={l.totalReduction}
        currency={c}
        hint="Previous Total Cash + income − Total Cash"
        testId="total-reduction"
      />
      <Line
        label="Deficit"
        value={l.deficit}
        currency={c}
        hint="Invested + counted expense − Total Reduction"
        testId="deficit"
      />
      <Line
        label="Asset Value"
        value={l.assetValue}
        currency={c}
        hint={
          l.portfolioValue !== undefined && l.otherValue !== undefined
            ? `Holdings ${money(l.portfolioValue, c)} + other assets ${money(l.otherValue, c)}`
            : undefined
        }
        testId="asset-value"
      />
      <Line label="CashAsset Eq" value={l.cashAssetEq} currency={c} />
      <Line label="Fixed income" value={l.fixedIncome} currency={c} />
      <Line label="Other income" value={l.otherIncome} currency={c} />
      <Line
        label="Passive income: realized"
        value={l.realizedPassiveIncome}
        currency={c}
        hint="Interest + dividends"
      />
      <Line
        label="Passive income: market gain"
        value={l.marketGain}
        currency={c}
        hint="Asset Value change − invested"
      />
    </Card>
  );
}

/** Spending (or income) by top-level category, in the base currency. */
export function CategoryList({ items, currency }: { items: CategoryTotal[]; currency: string }) {
  const money = useMoney();
  if (items.length === 0) return <p className="text-sm text-muted-foreground">None</p>;
  return (
    <Card className="divide-y px-4">
      {items.map((c) => (
        <div key={c.categoryId ?? 'none'} className="flex justify-between gap-3 py-2">
          <span>{c.name}</span>
          <span className="tabular-nums">{money(c.amount, currency)}</span>
        </div>
      ))}
    </Card>
  );
}

/** An imported month's figures as the cash sheet had them (SPEC §6.5). */
export function ImportedFiguresCard({
  figures: f,
  currency,
}: {
  figures: ImportedFiguresView;
  currency: string;
}) {
  return (
    <Card className="divide-y px-4 py-1">
      <div>
        <Line
          label="Total Cash"
          value={f.totalCash}
          currency={currency}
          strong
          testId="imported-total-cash"
        />
        <Line label="Fixed income" value={f.fixedIncome} currency={currency} />
        <Line label="Other income" value={f.otherIncome} currency={currency} />
        <Line label="Total Reduction" value={f.totalReduction} currency={currency} />
      </div>
      <div>
        <Line label="Counted expense" value={f.sheetCountedExpense} currency={currency} />
        <Line label="Extracted money" value={f.extracted} currency={currency} />
        {f.countedExpense !== f.sheetCountedExpense + f.extracted ? (
          <Line
            label="Spending with corrections"
            hint="Counted + Extracted + corrections at import"
            value={f.countedExpense}
            currency={currency}
          />
        ) : null}
        <Line label="Invested" value={f.invested} currency={currency} />
        <Line
          label="Deficit"
          hint="Invested + counted expense − Total Reduction"
          value={f.deficit}
          currency={currency}
          signed
          testId="imported-deficit"
        />
        <Line
          label="Unaccounted"
          hint="−Deficit"
          value={f.unaccountedSpend}
          currency={currency}
          strong
          testId="imported-unaccounted"
        />
      </div>
      <div>
        <Line label="Asset value" value={f.assetValue} currency={currency} />
        <Line label="Cash + asset equivalent" value={f.cashAssetEq} currency={currency} />
        <Line label="Passive income: market gain" value={f.marketGain} currency={currency} signed />
      </div>
    </Card>
  );
}
