import { clsx } from 'clsx';
import { ChevronRightIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Card } from '@/components/ui/misc';
import { useMoney } from '@/lib/format';
import { BRIDGE_TABLE_PARTS, partCell, shortMonth, type MonthRow } from '@/lib/net-worth';

/**
 * The Mac's Month by month table (SPEC §6.6, v0.41; UX_PLAN U11, decision 14): the history
 * range's months, newest first, each from its opening month-end through the parts of its bridge
 * to its closing figure; "n/a" for a part a month has no figure for, "Not closed" with its close
 * for an ended month without one. A month opens its waterfall in the side panel (`?month=`).
 */
export function MonthTable({
  rows,
  base,
  onMonth,
}: {
  rows: readonly MonthRow[];
  base: string;
  onMonth: (month: string) => void;
}) {
  const money = useMoney();
  const whole = (minor: number) => money(minor, base, { whole: true });
  const cell = 'px-3 py-2 text-right whitespace-nowrap';
  const columns = ['Opening', ...BRIDGE_TABLE_PARTS.map((p) => p.label), 'Closing'];

  return (
    <Card className="flex flex-col gap-3 p-4 pointer-fine:p-3" aria-labelledby="nw-month-table">
      <h2 id="nw-month-table" className="text-headline font-semibold">
        Month by month
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full text-subhead tabular-nums" data-testid="nw-month-table">
          <thead className="text-footnote text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-1.5 text-left font-medium">
                Month
              </th>
              {columns.map((c) => (
                <th key={c} scope="col" className="px-3 py-1.5 text-right font-medium">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.month}
                data-testid={`nw-month-${r.month}`}
                className="border-t hover:bg-accent/40"
              >
                <th scope="row" className="px-3 py-1 text-left font-normal">
                  <button
                    type="button"
                    onClick={() => onMonth(r.month)}
                    className="-mx-1 min-h-9 cursor-pointer rounded px-1 text-left font-medium whitespace-nowrap text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  >
                    {shortMonth(r.month)}
                    {r.status === 'current' ? ' so far' : ''}
                  </button>
                </th>
                {r.status === 'notClosed' ? (
                  <td colSpan={columns.length} className="px-3 py-1 text-right">
                    <span className="text-muted-foreground">Not closed · </span>
                    <Link
                      to={`/months/${r.month}/close`}
                      className="inline-flex items-center font-medium text-primary underline-offset-2 hover:underline"
                    >
                      Close {shortMonth(r.month).slice(0, 3)}
                      <ChevronRightIcon aria-hidden className="size-4" />
                    </Link>
                  </td>
                ) : (
                  <>
                    <td className={clsx(cell, 'text-muted-foreground')}>
                      {r.bridge?.opening == null ? '—' : whole(r.bridge.opening)}
                    </td>
                    {BRIDGE_TABLE_PARTS.map(({ part }) => {
                      const text = partCell(r.bridge, part, whole);
                      return (
                        <td
                          key={part}
                          className={clsx(
                            cell,
                            text.startsWith('+') && 'text-income-strong',
                            (text === 'n/a' || text === '—' || text === whole(0)) &&
                              'text-muted-foreground',
                          )}
                        >
                          {text}
                        </td>
                      );
                    })}
                    <td className={clsx(cell, 'font-semibold')}>
                      {r.closing === null ? '—' : whole(r.closing)}
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
