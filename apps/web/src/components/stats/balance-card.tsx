import { balanceTrend, monthsBetween, type ReportBalance, type TrendSource } from '@mm/core';
import { Link } from 'react-router';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartCard, TooltipBox } from '@/components/charts';
import { axisProps } from '@/lib/chart-format';
import { useMoney } from '@/lib/format';
import { shortMonth } from '@/lib/report-view';
import { useMoneyAxis } from '@/lib/stats-view';

const SOURCE: Record<TrendSource, string> = {
  closed: 'closed',
  ledger: 'not closed yet',
  today: 'today',
};

/**
 * An account's balance over the period (with an account filter; UX_PLAN U13.4): each month-end's
 * closed figure, else the ledger's, the current month today's (U10's `balanceTrend`), in the
 * account's currency, with a link to the account's page.
 */
export function BalanceCard({
  balance,
  from,
  to,
  current,
}: {
  balance: ReportBalance;
  from: string;
  to: string;
  current: string;
}) {
  const money = useMoney();
  const yAxis = useMoneyAxis();
  const points = balanceTrend(balance, monthsBetween(from, to), current);
  const rows = points.map((p) => ({
    label: p.source === 'today' ? 'Today' : shortMonth(p.month),
    balance: p.balance,
    source: p.source,
  }));
  const c = balance.currency;
  return (
    <ChartCard
      title={`${balance.name}: balance`}
      subtitle={`Month-end balances in ${c}: closed months’ figures, else the ledger’s`}
      testId="chart-balance"
      table={{
        columns: ['', 'Balance', 'Source'],
        rows: rows.map((r) => [
          r.label,
          r.balance === null ? '–' : money(r.balance, c),
          r.source ? SOURCE[r.source] : 'not open yet',
        ]),
      }}
      panel={
        <Link
          to={`/accounts/${balance.accountId}`}
          className="inline-flex min-h-11 items-center text-subhead text-primary hover:underline pointer-fine:min-h-8"
        >
          Open account
        </Link>
      }
    >
      <ResponsiveContainer width="100%" height={200}>
        <LineChart data={rows}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" {...axisProps} minTickGap={16} />
          <YAxis {...yAxis(c)} />
          <Tooltip
            content={({ active, payload, label }) =>
              active && payload?.length && payload[0]!.value != null ? (
                <TooltipBox
                  title={String(label)}
                  rows={[
                    {
                      name: 'Balance',
                      color: 'var(--chart-1)',
                      value: money(Number(payload[0]!.value), c),
                    },
                  ]}
                />
              ) : null
            }
          />
          <Line
            dataKey="balance"
            stroke="var(--chart-1)"
            strokeWidth={2}
            dot={rows.length < 30 ? { r: 3 } : false}
            activeDot={{ r: 4 }}
            connectNulls={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
