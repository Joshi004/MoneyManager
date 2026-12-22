import type { PortfolioPeriods, PortfolioTotals } from '@mm/core';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import { useMoney } from '@/lib/format';
import { PnlText } from './price-flag';

/**
 * Realised P&L (SPEC §6.6, v0.42, D15): the financial year, the calendar year to date and all
 * time, with the charges and dividends received, for the segment shown. A sheet on the phone, a
 * dialog on the Mac.
 */
export function RealisedSheet({
  open,
  onOpenChange,
  totals,
  periods,
  dividends,
  currency,
  scope,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  totals: PortfolioTotals;
  periods: PortfolioPeriods | null;
  /** Dividends received from the segment's holdings. */
  dividends: number;
  currency: string;
  /** "All investments", "Stocks", "Mutual funds". */
  scope: string;
}) {
  const money = useMoney();
  const pnl = (minor: number | null) => <PnlText minor={minor} currency={currency} whole />;
  return (
    <ResponsivePanel open={open} onOpenChange={onOpenChange}>
      <PanelContent>
        <PanelHeader>
          <PanelTitle>Realised P&amp;L</PanelTitle>
          <PanelDescription>
            {scope}: gains and losses on what you sold, at average cost. Charges aren’t in it.
          </PanelDescription>
        </PanelHeader>
        <GroupedList title="Realised P&L" data-testid="realised-periods">
          {periods ? (
            <>
              <Row
                title={`This financial year (${periods.fy.label})`}
                value={pnl(totals.realizedFy)}
              />
              <Row
                title={`This calendar year (${periods.ytd.label})`}
                value={pnl(totals.realizedYtd)}
              />
            </>
          ) : null}
          <Row title="All time" value={pnl(totals.realizedPnl)} />
        </GroupedList>
        <GroupedList title="All time">
          <Row
            title="Charges paid"
            value={
              <span className="tabular-nums">
                {money(totals.charges, currency, { whole: true })}
              </span>
            }
          />
          <Row
            title="Dividends received"
            value={
              <span className="tabular-nums">{money(dividends, currency, { whole: true })}</span>
            }
          />
        </GroupedList>
      </PanelContent>
    </ResponsivePanel>
  );
}
