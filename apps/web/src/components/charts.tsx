/**
 * Chart primitives for the Reports screen (Phase 6), written by hand like the other shadcn-style
 * components, on Recharts. Every chart has a Table view with its exact figures (accessibility,
 * and the relief for the lighter series colours), a legend for two or more series, recessive
 * grid and axes, thin marks and a hover tooltip.
 */
import { BarChart3Icon, TableIcon } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';
import { cn } from '@/lib/utils';

export interface TableView {
  columns: string[];
  /** The first cell of each row is its label (a month, a quarter, a name). */
  rows: ReactNode[][];
}

export function ChartCard({
  title,
  subtitle,
  legend,
  table,
  children,
  panel,
  controls,
  level = 3,
  testId,
}: {
  title: string;
  subtitle?: ReactNode;
  /** Shown under the title in both views, e.g. a range control that also filters the table. */
  controls?: ReactNode;
  /** The title's heading level: 3 under a page's section, 2 for a card of its own. */
  level?: 2 | 3;
  legend?: { name: string; color: string; dashed?: boolean }[];
  table: TableView;
  children: ReactNode;
  /** Shown under the chart: the selected month's or quarter's figures and links. */
  panel?: ReactNode;
  testId?: string;
}) {
  const [showTable, setShowTable] = useState(false);
  const id = useId();
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <Card className="p-4" data-testid={testId} aria-labelledby={id}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Heading id={id} className="font-medium">
            {title}
          </Heading>
          {subtitle ? <p className="text-sm text-muted-foreground">{subtitle}</p> : null}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="-mr-2 h-11"
          aria-pressed={showTable}
          onClick={() => setShowTable((v) => !v)}
        >
          {showTable ? <BarChart3Icon /> : <TableIcon />}
          {showTable ? 'Chart' : 'Table'}
        </Button>
      </div>
      {controls ? <div className="mt-3">{controls}</div> : null}
      {legend && legend.length > 1 && !showTable ? <Legend items={legend} /> : null}
      <div className="mt-3">{showTable ? <DataTable table={table} /> : children}</div>
      {panel && !showTable ? <div className="mt-3">{panel}</div> : null}
    </Card>
  );
}

export function Legend({ items }: { items: { name: string; color: string; dashed?: boolean }[] }) {
  return (
    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((i) => (
        <li key={i.name} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={cn(
              'inline-block h-2.5 w-2.5 rounded-sm',
              i.dashed && 'h-0.5 w-3 rounded-none',
            )}
            style={{ background: i.color }}
          />
          {i.name}
        </li>
      ))}
    </ul>
  );
}

export function DataTable({ table }: { table: TableView }) {
  return (
    <div className="max-h-96 overflow-auto rounded-md border">
      <table className="w-full text-sm tabular-nums" data-testid="chart-table">
        <thead className="sticky top-0 bg-card text-muted-foreground">
          <tr>
            {table.columns.map((c, i) => (
              <th
                key={c}
                scope="col"
                className={cn('px-2 py-1.5 font-medium', i === 0 ? 'text-left' : 'text-right')}
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, r) => (
            <tr key={r} className="border-t">
              {row.map((cell, i) =>
                i === 0 ? (
                  <th key={i} scope="row" className="px-2 py-1.5 text-left font-normal">
                    {cell}
                  </th>
                ) : (
                  <td key={i} className="px-2 py-1.5 text-right whitespace-nowrap">
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface TooltipRow {
  name: string;
  color: string;
  value: string;
}

/** The hover tooltip: a title (the month or quarter, with its notes) and one row per series. */
export function TooltipBox({
  title,
  note,
  rows,
}: {
  title: string;
  note?: string | undefined;
  rows: TooltipRow[];
}) {
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <p className="font-medium">{title}</p>
      {note ? <p className="text-muted-foreground">{note}</p> : null}
      <ul className="mt-1 space-y-0.5">
        {rows.map((r) => (
          <li key={r.name} className="flex items-center gap-2">
            <span aria-hidden className="size-2 rounded-sm" style={{ background: r.color }} />
            <span className="flex-1 text-muted-foreground">{r.name}</span>
            <span className="font-medium tabular-nums">{r.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
