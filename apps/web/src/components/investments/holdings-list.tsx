import { ChevronDownIcon } from 'lucide-react';
import { Link } from 'react-router';
import { InstitutionLogo } from '@/components/institution-logo';
import { Money } from '@/components/money';
import { GroupedList, GroupHeading, rowItemClass } from '@/components/ui/grouped-list';
import { Badge } from '@/components/ui/misc';
import { useUnits } from '@/lib/format';
import {
  holdingChip,
  priceFlag,
  signedPercent,
  SORT_LABEL,
  type HoldingView,
  type SortKey,
} from '@/lib/portfolio';
import { PnlText, PriceFlagText } from './price-flag';

export interface HoldingsGroup {
  key: string;
  /** Null on a segment: one group, no heading. */
  title: string | null;
  holdings: HoldingView[];
}

/**
 * The phone's holdings (UX_PLAN U12.2): "HOLDINGS" with the sort button, then a grouped list per
 * type (on All, stocks then funds; each sorted). A row: the name and its chip with the value;
 * "qty × avg" and the price's flag with the P&L, signed and with ▲/▼. A fund leads with its fund
 * house's logo, found from its name (SPEC §6.6).
 */
export function HoldingsList({
  groups,
  stale,
  sort,
  onSort,
}: {
  groups: HoldingsGroup[];
  stale: ReadonlyMap<string, string>;
  sort: SortKey;
  onSort: () => void;
}) {
  return (
    <section aria-labelledby="holdings-heading" className="mt-6 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <GroupHeading id="holdings-heading" title="Holdings" />
        <button
          type="button"
          onClick={onSort}
          className="-my-2 inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-lg px-3 text-subhead text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          Sort: {SORT_LABEL[sort]}
          <ChevronDownIcon aria-hidden className="size-4" />
        </button>
      </div>
      {groups.map((g) => (
        <GroupedList
          key={g.key}
          title={g.title ?? undefined}
          aria-label={g.title ? undefined : 'Holdings'}
        >
          {g.holdings.map((h) => (
            <li key={h.instrumentId} className={rowItemClass(false)}>
              <HoldingRow h={h} stale={stale} />
            </li>
          ))}
        </GroupedList>
      ))}
    </section>
  );
}

function HoldingRow({ h, stale }: { h: HoldingView; stale: ReadonlyMap<string, string> }) {
  const units = useUnits();
  const chip = holdingChip(h);
  const flag = priceFlag(h, stale);
  const held = h.position.quantity > 0;
  return (
    <Link
      to={`/investments/${h.instrumentId}`}
      data-testid="holding-row"
      className="flex min-h-16 items-center gap-3 px-4 py-2.5 outline-none hover:bg-accent/60 focus-visible:bg-accent active:bg-accent"
    >
      {h.type === 'mf' ? <InstitutionLogo institution={h.name} size={32} /> : null}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline gap-3">
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="truncate font-medium">{h.name}</span>
            {chip ? (
              <span className="shrink-0 truncate rounded-md border px-1.5 text-caption text-muted-foreground">
                {chip}
              </span>
            ) : null}
            {h.active ? null : <Badge>Inactive</Badge>}
            {h.archived ? <Badge>Archived</Badge> : null}
          </span>
          <Money
            minor={h.valuation.currentValue ?? 0}
            currency={h.currency}
            className="shrink-0 font-medium"
          />
        </span>
        <span className="flex items-baseline gap-3 text-subhead">
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5 text-muted-foreground">
            <span className="truncate tabular-nums">
              {held
                ? `${units.quantity(h.position.quantity)} × ${
                    h.valuation.averagePrice === null
                      ? '–'
                      : units.price(h.valuation.averagePrice, h.currency)
                  }`
                : 'Units pending'}
              {held && h.position.pendingBuys > 0 ? ' + pending' : ''}
            </span>
            {flag ? <PriceFlagText flag={flag} /> : null}
          </span>
          <PnlText
            minor={h.valuation.unrealizedPnl}
            currency={h.currency}
            whole
            percent={signedPercent(h.valuation.growthBp)}
            className="shrink-0"
          />
        </span>
      </span>
    </Link>
  );
}
