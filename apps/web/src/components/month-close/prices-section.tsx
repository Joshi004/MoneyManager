import {
  formatPrice,
  lastDayOfMonth,
  marketGainWithPrices,
  monthHoldingValue,
  parsePrice,
  type LiveMonthDetail,
  type MonthHolding,
} from '@mm/core';
import { RefreshCwIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { FieldError } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Disclosure } from '@/components/ui/disclosure';
import { Input } from '@/components/ui/input';
import { useFetchMonthPrices, useSaveMonthPrices } from '@/data';
import { shortDate } from '@/lib/dates';
import { useMoney, useUnits } from '@/lib/format';
import { useRowSave } from '@/lib/use-row-save';
import { cn } from '@/lib/utils';
import { CloseSectionShell } from './section-shell';

const PRICE_SOURCE_LABEL = {
  fetched: 'fetched',
  latest: 'latest price: none found for the month end',
  owner: 'entered by you',
  current: 'current price',
  month_end: 'an earlier month-end price: no current price',
  cost: 'at cost: no price',
} as const;

/**
 * Prices (UX_PLAN U14.2, SPEC §6.4 v0.21): what was held at the month's end, each at its price on
 * the last trading day. Missing ones are fetched once when the page opens; those still missing
 * come first with a field, the rest fold into "12 prices fetched", each with Change. The month's
 * market gain follows the prices being typed. Saved per price on Enter or leaving the field.
 */
export function PricesSection({ detail }: { detail: LiveMonthDetail }) {
  const money = useMoney();
  const base = detail.tally.baseCurrency;
  const fetchPrices = useFetchMonthPrices(detail.month);
  // Typed prices per instrument, kept here so the market gain can follow them.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const missing = detail.holdings.filter((h) => h.price === null && h.quantity > 0);
  const priced = detail.holdings.filter((h) => !(h.price === null && h.quantity > 0));
  const tried = useRef(false);

  async function run() {
    try {
      const result = await fetchPrices.mutateAsync();
      if (result.failed.length > 0) {
        toast.warning(`No price found for ${result.failed.join(', ')}: enter it below.`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not fetch prices');
    }
  }

  // Fetch what's missing once, when the page opens.
  useEffect(() => {
    if (missing.length > 0 && !tried.current) {
      tried.current = true;
      void run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missing.length > 0]);

  const typed: Record<string, number> = {};
  for (const [id, text] of Object.entries(drafts)) {
    const p = parsePrice(text);
    if (p.ok) typed[id] = p.price;
  }
  const gain = marketGainWithPrices(detail.tally, detail.holdings, typed, base);
  const setDraft = (id: string, text: string | null) =>
    setDrafts((all) => {
      const next = { ...all };
      if (text === null) delete next[id];
      else next[id] = text;
      return next;
    });
  const allFetched = priced.every((h) => h.source === 'fetched');

  const row = (h: MonthHolding) => (
    <PriceRow
      key={h.instrumentId}
      month={detail.month}
      holding={h}
      base={base}
      draft={drafts[h.instrumentId]}
      onDraft={(text) => setDraft(h.instrumentId, text)}
      fetching={fetchPrices.isPending}
    />
  );

  return (
    <CloseSectionShell
      section="prices"
      title="Prices"
      description={`Prices on the last trading day up to ${shortDate(lastDayOfMonth(detail.month))}, for Asset Value.`}
      action={
        <Button
          variant="ghost"
          size="sm"
          disabled={fetchPrices.isPending || missing.length === 0}
          onClick={() => void run()}
        >
          <RefreshCwIcon className={cn('size-4', fetchPrices.isPending && 'animate-spin')} />
          {fetchPrices.isPending ? 'Fetching…' : 'Fetch again'}
        </Button>
      }
    >
      <p className="px-1 text-subhead" data-testid="market-gain-so-far">
        Market gain so far{' '}
        <span className="font-semibold tabular-nums">{money(gain, base, { signed: true })}</span>
        {missing.length > 0 ? (
          <span className="text-muted-foreground">
            {' '}
            · {missing.length} {missing.length === 1 ? 'price' : 'prices'} missing
          </span>
        ) : null}
      </p>
      {missing.length > 0 ? (
        <ul
          role="list"
          className="divide-y overflow-hidden rounded-2xl bg-card pointer-fine:border"
        >
          {missing.map(row)}
        </ul>
      ) : null}
      {priced.length > 0 ? (
        <Disclosure
          className="pointer-fine:border"
          title={`${priced.length} ${priced.length === 1 ? 'price' : 'prices'}${allFetched ? ' fetched' : ''}`}
          summary="Each with its date and source; change any"
        >
          <ul role="list" className="-mx-4 divide-y border-t">
            {priced.map(row)}
          </ul>
        </Disclosure>
      ) : null}
    </CloseSectionShell>
  );
}

function PriceRow({
  month,
  holding: h,
  base,
  draft,
  onDraft,
  fetching,
}: {
  month: string;
  holding: MonthHolding;
  base: string;
  draft: string | undefined;
  onDraft: (text: string | null) => void;
  fetching: boolean;
}) {
  const money = useMoney();
  const units = useUnits();
  const save = useSaveMonthPrices(month);
  const { saving, error, setError, run } = useRowSave((price: number) =>
    save.mutateAsync({ prices: [{ instrumentId: h.instrumentId, price }] }),
  );
  const boxRef = useRef<HTMLLIElement>(null);
  const id = useId();
  const pending = h.quantity === 0;
  const editing = !pending && (draft !== undefined || (h.price === null && !fetching));
  const parsed = draft !== undefined ? parsePrice(draft) : null;
  // The value at the price being typed, else the stored one.
  const value = parsed?.ok ? monthHoldingValue({ ...h, price: parsed.price }, base) : h.value;

  async function commit() {
    const text = draft ?? '';
    if (!text.trim()) {
      if (h.price !== null) onDraft(null);
      return;
    }
    const p = parsePrice(text);
    if (!p.ok) {
      setError(p.error);
      return;
    }
    if (p.price === h.price || (await run(p.price))) onDraft(null);
  }

  return (
    <li ref={boxRef} data-testid="month-price-row" className="space-y-1 px-4 py-3">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <div className="min-w-0">
          {editing ? (
            <label htmlFor={id} className="block truncate font-medium">
              {h.name}
            </label>
          ) : (
            <p className="truncate font-medium">{h.name}</p>
          )}
          <p className="text-subhead text-muted-foreground tabular-nums">
            {pending ? 'pending units' : `${units.quantity(h.quantity)} units`}
          </p>
        </div>
        {!editing && !pending && h.price !== null ? (
          <Button variant="ghost" size="sm" onClick={() => onDraft(formatPrice(h.price!))}>
            Change<span className="sr-only"> {h.name}</span>
          </Button>
        ) : null}
      </div>
      {pending ? (
        <p className="text-subhead text-muted-foreground">Pending units, valued at cost.</p>
      ) : editing ? (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void commit();
          }}
        >
          <Input
            id={id}
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            placeholder="Price per unit, e.g. 1234.50"
            value={draft ?? ''}
            aria-invalid={Boolean(error)}
            onChange={(e) => {
              onDraft(e.target.value);
              setError('');
            }}
            onBlur={(e) => {
              if (boxRef.current?.contains(e.relatedTarget as Node | null)) return;
              void commit();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && h.price !== null) onDraft(null);
            }}
          />
        </form>
      ) : h.price === null ? (
        <p className="text-subhead text-muted-foreground">Fetching…</p>
      ) : (
        <p className="text-subhead">
          <span className="tabular-nums">{units.price(h.price, base)}</span>{' '}
          <span className="text-muted-foreground">
            ({h.priceDate ? `${shortDate(h.priceDate)}, ` : ''}
            {h.source ? PRICE_SOURCE_LABEL[h.source] : ''})
          </span>
        </p>
      )}
      {value !== null ? (
        <p className="text-subhead text-muted-foreground">
          Value <span className="tabular-nums">{money(value, base)}</span>
        </p>
      ) : null}
      {saving ? <p className="text-subhead text-muted-foreground">Saving…</p> : null}
      <FieldError>{error}</FieldError>
    </li>
  );
}
