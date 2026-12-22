import { clsx } from 'clsx';
import type { KiteCheckRow } from '@mm/core';
import { AlertTriangleIcon, CheckIcon, InfoIcon, WrenchIcon } from 'lucide-react';
import type * as React from 'react';
import { Link } from 'react-router';
import { rowItemClass } from '@/components/ui/grouped-list';
import { useMoney, useUnits } from '@/lib/format';
import { KITE_STATUS_LABEL } from '@/lib/portfolio';

const STATUS_STYLE: Record<
  KiteCheckRow['status'],
  { icon: React.ComponentType<{ className?: string }>; className: string }
> = {
  differs: { icon: AlertTriangleIcon, className: 'bg-warning/15 text-warning' },
  agent: { icon: WrenchIcon, className: 'bg-muted text-foreground' },
  match: { icon: CheckIcon, className: 'bg-income/15 text-income-strong' },
  explained: { icon: InfoIcon, className: 'bg-muted text-muted-foreground' },
};

/** A Kite check row's status: an icon and a word, never colour alone. */
export function KiteStatusChip({ status }: { status: KiteCheckRow['status'] }) {
  const { icon: Icon, className } = STATUS_STYLE[status];
  return (
    <span
      className={clsx(
        'inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-footnote font-medium whitespace-nowrap',
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {KITE_STATUS_LABEL[status]}
    </span>
  );
}

/**
 * One stock of the Kite check (UX_PLAN U12.6): its name (a link to the holding when the app has
 * it) and symbol, the status chip, Kite's and the app's shares and cost in two aligned rows, then
 * the condition or the row's action.
 */
export function KiteRow({ row, children }: { row: KiteCheckRow; children?: React.ReactNode }) {
  const money = useMoney();
  const units = useUnits();
  const side = (label: string, v: KiteCheckRow['kite']) => (
    <>
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right tabular-nums">{v ? units.quantity(v.quantity) : '—'}</span>
      <span className="text-right tabular-nums">{v ? money(v.cost, 'INR') : '—'}</span>
    </>
  );
  return (
    <li
      className={clsx(rowItemClass(false), 'flex flex-col gap-2 px-4 py-3 pointer-fine:px-3')}
      data-testid="kite-row"
      data-status={row.status}
    >
      <div className="flex items-center gap-2">
        <span className="flex min-w-0 flex-1 items-baseline gap-2">
          {row.instrumentId ? (
            <Link
              to={`/investments/${row.instrumentId}`}
              className="truncate font-medium hover:underline"
            >
              {row.name ?? row.symbol}
            </Link>
          ) : (
            <span className="truncate font-medium">{row.symbol}</span>
          )}
          {row.instrumentId ? (
            <span className="shrink-0 text-footnote text-muted-foreground">{row.symbol}</span>
          ) : null}
        </span>
        <KiteStatusChip status={row.status} />
      </div>
      <div className="grid grid-cols-[auto_1fr_1fr] gap-x-4 gap-y-0.5 text-subhead">
        <span aria-hidden />
        <span className="text-right text-footnote text-muted-foreground">Shares</span>
        <span className="text-right text-footnote text-muted-foreground">Cost</span>
        {side('Kite', row.kite)}
        {side('App', row.app)}
      </div>
      {children}
    </li>
  );
}

/** A list of Kite rows on one card, with inset separators. */
export function KiteRows({ children }: { children: React.ReactNode }) {
  return (
    <ul
      role="list"
      className="overflow-hidden rounded-2xl bg-card text-card-foreground pointer-fine:rounded-xl pointer-fine:border"
    >
      {children}
    </ul>
  );
}
