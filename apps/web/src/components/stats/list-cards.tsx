import type { ReportResponse } from '@mm/core';
import { Money } from '@/components/money';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import { transactionsLink, type ReportFilters } from '@/lib/report-view';

/**
 * Top merchants (UX_PLAN U13.4): the period's merchants by spending, each to its transactions.
 * (Session C turns a row into the merchant's sheet.)
 */
export function MerchantsCard({
  report,
  range,
  filters,
}: {
  report: ReportResponse;
  range: { from: string; to: string };
  filters: ReportFilters;
}) {
  if (report.merchants.length === 0) return null;
  const c = report.currency;
  const none = report.noMerchant;
  return (
    <GroupedList
      title="Top merchants"
      data-testid="merchant-list"
      footer={
        none.count > 0 ? (
          <>
            <Money minor={none.amount} currency={c} format="whole" /> in {none.count} transaction
            {none.count === 1 ? '' : 's'} without a merchant isn’t listed.
          </>
        ) : undefined
      }
    >
      {report.merchants.map((m) => (
        <Row
          key={m.key}
          to={transactionsLink(range, filters, { merchant: m.name })}
          title={m.name}
          detail={`${m.count} transaction${m.count === 1 ? '' : 's'}`}
          value={<Money minor={m.amount} currency={c} format="whole" />}
        />
      ))}
    </GroupedList>
  );
}

/** Labels (UX_PLAN U13.4, decision 13): each label's spending, straight to its transactions. */
export function LabelsCard({
  report,
  range,
  filters,
}: {
  report: ReportResponse;
  range: { from: string; to: string };
  filters: ReportFilters;
}) {
  if (report.labels.length === 0) return null;
  return (
    <GroupedList title="Labels" data-testid="label-list">
      {report.labels.map((l) => (
        <Row
          key={l.labelId}
          to={transactionsLink(range, filters, { label: l.labelId })}
          title={l.name}
          value={<Money minor={l.amount} currency={report.currency} format="whole" />}
        />
      ))}
    </GroupedList>
  );
}
