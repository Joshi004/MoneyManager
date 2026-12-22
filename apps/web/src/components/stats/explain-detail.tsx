import { bridgeSentence, type BridgePart, type ReportMonth } from '@mm/core';
import { Link } from 'react-router';
import { BridgePartDetail } from '@/components/net-worth/part-detail';
import { NetWorthBridgeView } from '@/components/net-worth/bridge-card';
import { ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import { useMonths } from '@/data';
import { useCompactMoney } from '@/lib/format';
import { keepSignWithAmount, monthEndLabel } from '@/lib/net-worth';
import { shortMonth } from '@/lib/report-view';
import { openingMonthOf } from '@/lib/stats-view';

const NOTE = 'text-subhead text-muted-foreground';

/**
 * A month's net worth in its sheet (UX_PLAN U13.5): the sentence of its change and **Explain
 * change** (its waterfall, a step deeper). Without a month-end figure: "Not closed yet", with the
 * month's close (an ended month) or Net worth for today's figure (the current one); without the
 * month-end before it, which month has none.
 */
export function MonthNetWorth({
  month: m,
  currency,
  current,
  onExplain,
}: {
  month: ReportMonth;
  currency: string;
  current: string;
  onExplain: () => void;
}) {
  const compact = useCompactMoney();
  const b = m.bridge;
  const opening = openingMonthOf(m);
  let body;
  if (b && b.opening !== null && b.closing !== null) {
    const sentence = bridgeSentence(b, {
      money: (minor) => compact(minor, currency),
      openingLabel: monthEndLabel(opening),
    });
    body = (
      <>
        {sentence ? (
          <p className="px-1 text-subhead" data-testid="month-nw-sentence">
            {keepSignWithAmount(sentence)}
          </p>
        ) : null}
        <GroupedList>
          <Row title="Explain change" onClick={onExplain} />
        </GroupedList>
      </>
    );
  } else if (m.cashAssetEq !== null) {
    body = (
      <p className={`px-1 ${NOTE}`}>
        {shortMonth(opening)} has no month-end figure, so the change can’t be split.
      </p>
    );
  } else {
    const ended = m.month < current;
    body = (
      <>
        <p className={`px-1 ${NOTE}`}>
          Not closed yet
          {ended ? '.' : ': today’s figure and what changed it are on Net worth.'}
        </p>
        <GroupedList>
          <Row
            title={ended ? `Close ${shortMonth(m.month).split(' ')[0]}` : 'Open Net worth'}
            to={ended ? `/months/${m.month}/close` : '/net-worth'}
          />
        </GroupedList>
      </>
    );
  }
  return (
    <section className="flex flex-col gap-1.5" data-testid="month-net-worth">
      <h3 className="px-1 text-subhead font-semibold text-muted-foreground">Net worth</h3>
      {body}
    </section>
  );
}

/**
 * Explain change (UX_PLAN U13.5, decision 10): U11's waterfall for the month's bridge from the
 * stored figures, in the report's currency. A bar opens its part (in the base currency only,
 * decision 8); **Open in Net worth** opens the same month there.
 */
export function ExplainDetail({
  month: m,
  currency,
  base,
  onPart,
}: {
  month: ReportMonth;
  currency: string;
  base: string;
  onPart: (part: BridgePart) => void;
}) {
  const b = m.bridge;
  const opening = openingMonthOf(m);
  return (
    <div className="flex flex-col gap-4" data-testid="stats-explain">
      {b ? (
        <NetWorthBridgeView
          bridge={b}
          base={currency}
          openingMonth={opening}
          closingLabel={monthEndLabel(m.month)}
          closeMonth={opening}
          onPart={currency === base ? onPart : undefined}
        />
      ) : (
        <p className={NOTE}>
          {shortMonth(m.month)} isn’t closed yet: why its net worth changed comes when you close it.
        </p>
      )}
      {b && currency !== base ? (
        <p className={NOTE}>Each part’s detail is in {base}: switch the currency to open it.</p>
      ) : null}
      <Button asChild variant="outline" className="self-start">
        <Link to={`/net-worth?month=${m.month}`}>Open in Net worth</Link>
      </Button>
    </div>
  );
}

/** One part of a month's change (U11's drill), from its bridge in the base currency. */
export function PartDetail({
  part,
  month: m,
  base,
}: {
  part: BridgePart;
  month: ReportMonth;
  base: string;
}) {
  const items = useMonths();
  if (!m.bridge) return null;
  if (items.isPending) return <LoadingList rows={3} />;
  if (items.isLoadingError)
    return <ErrorState error={items.error} onRetry={() => items.refetch()} />;
  return (
    <BridgePartDetail
      part={part}
      month={m.month}
      bridge={m.bridge}
      base={base}
      items={items.data}
    />
  );
}
