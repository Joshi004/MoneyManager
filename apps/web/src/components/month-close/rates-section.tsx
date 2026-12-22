import { lastDayOfMonth, scaledToDecimal, type LiveMonthDetail, type MonthRate } from '@mm/core';
import { CheckIcon } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { FieldError } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSaveMonthRates } from '@/data';
import { shortDate } from '@/lib/dates';
import { parseRate } from '@/lib/rate-input';
import { useRowSave } from '@/lib/use-row-save';
import { CloseSectionShell } from './section-shell';

const SOURCE_LABEL = {
  fetched: 'fetched',
  latest: 'latest rate',
  owner: 'entered by you',
} as const;

const rateText = (rate: number | null) => (rate === null ? '' : scaledToDecimal(rate, 4));

/**
 * Exchange rates (UX_PLAN U14.2): each foreign currency's month-end rate, fetched when the month
 * is opened; a missing one is typed, any can be changed. Saved per rate on Enter or leaving the
 * field. The opening rate shows only when this month stores it (no earlier close).
 */
export function RatesSection({ detail }: { detail: LiveMonthDetail }) {
  const base = detail.tally.baseCurrency;
  return (
    <CloseSectionShell
      section="rates"
      title="Exchange rates"
      description={`How much 1 unit was in ${base} on ${shortDate(lastDayOfMonth(detail.month))}.`}
    >
      <ul role="list" className="divide-y overflow-hidden rounded-2xl bg-card pointer-fine:border">
        {detail.rates.map((r) => (
          <li key={r.currency} data-testid={`rate-${r.currency}`} className="space-y-3 px-4 py-3">
            <RateField month={detail.month} rate={r} side="closing" base={base} />
            {r.openingFrom !== 'previous' ? (
              <RateField month={detail.month} rate={r} side="opening" base={base} />
            ) : null}
          </li>
        ))}
      </ul>
    </CloseSectionShell>
  );
}

function RateField({
  month,
  rate: r,
  side,
  base,
}: {
  month: string;
  rate: MonthRate;
  side: 'closing' | 'opening';
  base: string;
}) {
  const save = useSaveMonthRates(month);
  const { saving, error, setError, run } = useRowSave((scaled: number) =>
    save.mutateAsync({
      rates: [
        { currency: r.currency, [side === 'closing' ? 'closingRate' : 'openingRate']: scaled },
      ],
    }),
  );
  const [draft, setDraft] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const value = side === 'closing' ? r.closingRate : r.openingRate;
  const editing = draft !== null || (side === 'closing' && value === null);
  const label =
    side === 'closing'
      ? `1 ${r.currency} in ${base} at month end`
      : `1 ${r.currency} in ${base} at the start of the month`;
  const note =
    side === 'closing'
      ? r.closingSource
        ? `${r.closingRateDate ? `rate of ${shortDate(r.closingRateDate)}, ` : ''}${SOURCE_LABEL[r.closingSource]}`
        : 'no rate found: enter it'
      : 'previous month end';

  async function commit() {
    const text = draft ?? '';
    if (!text.trim()) {
      if (value !== null) setDraft(null);
      return;
    }
    const parsed = parseRate(text);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    if (parsed.scaled === value || (await run(parsed.scaled))) setDraft(null);
  }

  return (
    <div ref={boxRef} className="space-y-1">
      {editing ? (
        <>
          <label htmlFor={id} className="block text-subhead font-medium">
            {label}
          </label>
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
              value={draft ?? ''}
              placeholder={rateText(value) || 'e.g. 23.25'}
              aria-invalid={Boolean(error)}
              onChange={(e) => {
                setDraft(e.target.value);
                setError('');
              }}
              onBlur={(e) => {
                if (boxRef.current?.contains(e.relatedTarget as Node | null)) return;
                void commit();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && value !== null) setDraft(null);
              }}
            />
          </form>
          {saving ? <p className="text-subhead text-muted-foreground">Saving…</p> : null}
          <FieldError>{error}</FieldError>
        </>
      ) : (
        <div className="flex min-h-11 items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-medium">
              {side === 'closing' ? r.currency : `${r.currency} at the start`}{' '}
              <span className="tabular-nums">{rateText(value) || '—'}</span>
            </p>
            <p className="flex items-center gap-1 text-subhead text-muted-foreground">
              {side === 'closing' && value !== null ? (
                <CheckIcon aria-hidden className="size-4 text-income-strong" />
              ) : null}
              {note}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setDraft(rateText(value))}>
            Change<span className="sr-only"> {label}</span>
          </Button>
        </div>
      )}
    </div>
  );
}
