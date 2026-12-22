import type { BridgePart, NetWorthBridge } from '@mm/core';
import { clsx } from 'clsx';
import { useMoney } from '@/lib/format';
import { scalePercent, signedAmount, waterfallRows, type WaterfallRow } from '@/lib/net-worth';

/** One row's three cells on the waterfall's shared columns (label · bar · value). */
const ROW =
  'col-span-3 grid min-h-11 grid-cols-subgrid items-center rounded-lg px-2 text-left pointer-fine:min-h-9';

/** Where a span of the scale sits: left edge and width, in percent. */
function place(a: number, b: number, scale: { min: number; max: number }) {
  const left = scalePercent(Math.min(a, b), scale);
  const right = scalePercent(Math.max(a, b), scale);
  return { left: `${left}%`, width: `${Math.max(right - left, 0)}%` };
}

/**
 * The bridge as floating bars (SPEC §6.9, v0.41; UX_PLAN U11.4, decision 8): plain markup, one row
 * per step on one scale measured from the opening. The opening and the closing are text anchors
 * with their full figures (the closing's bar is the net change, in the accent colour); each known
 * part is a button named by its visible text ("Saved +₹62,000") that opens its drill; a part
 * without a figure reads "not available"; Other changes shows only when it isn't zero. Rises in
 * the income colour, falls in red, every value signed so colour is never alone.
 */
export function Waterfall({
  bridge,
  base,
  openingLabel,
  closingLabel,
  onPart,
}: {
  bridge: NetWorthBridge;
  base: string;
  /** "30 Nov". */
  openingLabel: string;
  /** "Today", or the month's last day. */
  closingLabel: string;
  onPart?: (part: BridgePart) => void;
}) {
  const money = useMoney();
  const w = waterfallRows(bridge);
  if (!w || bridge.opening === null || bridge.closing === null) return null;
  const whole = (minor: number) => money(minor, base, { whole: true });
  const zeroLine = scalePercent(0, w.scale);

  const track = (row: WaterfallRow) => (
    <span aria-hidden className="relative h-full min-h-6 w-full">
      {/* The connector from the step before. */}
      <span
        className="absolute inset-y-0 border-l border-dashed border-muted-foreground/40"
        style={{ left: `${scalePercent(row.start, w.scale)}%` }}
      />
      {row.kind === 'zero' ? (
        <span
          className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 rounded-full bg-muted-foreground/60"
          style={{ left: `${scalePercent(row.start, w.scale)}%` }}
        />
      ) : row.kind !== 'na' ? (
        <span
          className={clsx(
            'absolute top-1/2 h-3.5 min-w-0.5 -translate-y-1/2 rounded-sm',
            row.kind === 'up' ? 'bg-income' : 'bg-over',
          )}
          style={place(row.start, row.end, w.scale)}
        />
      ) : null}
    </span>
  );

  const value = (row: WaterfallRow) => (
    <span
      className={clsx(
        'text-right whitespace-nowrap tabular-nums',
        row.kind === 'up'
          ? 'font-medium text-income-strong'
          : row.kind === 'na' || row.kind === 'zero'
            ? 'text-muted-foreground'
            : 'font-medium',
      )}
    >
      {row.value === null ? 'not available' : signedAmount(row.value, whole)}
    </span>
  );

  return (
    <div
      data-testid="nw-bridge"
      className="grid grid-cols-[auto_minmax(3rem,1fr)_auto] gap-x-3 text-subhead"
    >
      <div className={ROW} data-testid="nw-bridge-opening">
        <span className="text-muted-foreground">{openingLabel}</span>
        <span aria-hidden className="relative h-full min-h-6 w-full">
          <span
            className="absolute inset-y-1 w-0.5 rounded-full bg-foreground/50"
            style={{ left: `${zeroLine}%` }}
          />
        </span>
        <span className="text-right font-medium whitespace-nowrap tabular-nums">
          {whole(bridge.opening)}
        </span>
      </div>

      {w.rows.map((row) =>
        row.kind === 'na' || !onPart ? (
          <div key={row.key} className={ROW} data-testid={`nw-bridge-${row.key}`}>
            <span>{row.label}</span>
            {track(row)}
            {value(row)}
          </div>
        ) : (
          <button
            key={row.key}
            type="button"
            data-testid={`nw-bridge-${row.key}`}
            onClick={() => onPart(row.key)}
            className={clsx(
              ROW,
              'cursor-pointer outline-none hover:bg-accent/60 focus-visible:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 active:bg-accent',
            )}
          >
            <span>
              {row.label}
              <span className="sr-only"> </span>
            </span>
            {track(row)}
            {value(row)}
          </button>
        ),
      )}

      <div className={clsx(ROW, 'mt-0.5 border-t pt-0.5')} data-testid="nw-bridge-closing">
        <span className="font-medium">{closingLabel}</span>
        <span aria-hidden className="relative h-full min-h-6 w-full">
          <span
            className="absolute inset-y-1 w-0.5 rounded-full bg-foreground/50"
            style={{ left: `${zeroLine}%` }}
          />
          {w.change !== 0 ? (
            <span
              className="absolute top-1/2 h-3.5 min-w-0.5 -translate-y-1/2 rounded-sm bg-primary"
              style={place(0, w.change, w.scale)}
            />
          ) : null}
        </span>
        <span className="text-right font-semibold whitespace-nowrap tabular-nums">
          {whole(bridge.closing)}
        </span>
      </div>
    </div>
  );
}
