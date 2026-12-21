import {
  applyRate,
  currentMonth,
  parseAmount,
  scaledToDecimal,
  type BudgetCategory,
  type CategoryLimit,
  type CategoryLimitPut,
  type LimitPacing,
  type LimitScope,
} from '@mm/core';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { CurrencySheet } from '@/components/currency-sheet';
import { MoneyInput } from '@/components/money-input';
import { FieldError } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import { Input, Label } from '@/components/ui/input';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { ApiError, useCategoryLimitHistory, useFxRate, useSetCategoryLimit } from '@/data';
import { monthLabel, shortDate } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { parseRate } from '@/lib/rate-input';
import { useDirty } from '@/lib/use-dirty';

const SCOPES = [
  { value: 'from_month', label: 'From this month' },
  { value: 'only_month', label: 'Only this month' },
] as const;

type Field = 'amount' | 'baseRate' | 'form';

/**
 * Set, change or remove a category's monthly limit (UX_PLAN U5, SPEC §6.11): the amount in any
 * currency, converted once on save (the transactions' rate rule); Due at once; from this month or
 * only this month; the category's history. A past month is shown read-only. Open it with a `key`
 * per category so each opening starts fresh (the discard confirm compares with the first values).
 * Used by the Budgets page and, from U6, Home's category sheet (D14).
 */
export function BudgetLimitSheet({
  category,
  month,
  limit,
  baseCurrency,
  onClose,
}: {
  /** The category to edit; null keeps the sheet closed. */
  category: BudgetCategory | null;
  month: string;
  /** The row in effect in `month`, or null without a limit. */
  limit: CategoryLimit | null;
  baseCurrency: string;
  onClose: () => void;
}) {
  const money = useMoney();
  const save = useSetCategoryLimit();
  const history = useCategoryLimitHistory(category?.id ?? null);
  const readOnly = month < currentMonth();
  const base = baseCurrency;

  const [amount, setAmount] = useState(() =>
    limit?.amount != null ? money(limit.amount, limit.currency, { symbol: false }) : '',
  );
  const [currency, setCurrency] = useState(limit?.currency ?? base);
  const [pacing, setPacing] = useState<LimitPacing>(limit?.pacing ?? 'linear');
  const [scope, setScope] = useState<LimitScope>('from_month');
  const [rateText, setRateText] = useState('');
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [picking, setPicking] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const dirty = useDirty({ amount, currency, pacing, scope, rateText });

  const foreign = currency !== base;
  const parsed = amount.trim() === '' ? null : parseAmount(amount, currency);
  const minor = parsed?.ok ? parsed.minor : null;
  // The saved amount and currency keep their saved rate: a save never re-converts silently.
  const keepsSavedRate =
    limit !== null && limit.amount === minor && limit.currency === currency && foreign;
  const fx = useFxRate(currency, base, foreign && !readOnly);
  const fresh = fx.data?.fresh ? fx.data : undefined;
  const rateOf = fresh?.rateDate ? ` (rate of ${shortDate(fresh.rateDate)})` : '';
  const needsRate = foreign && !keepsSavedRate && !fresh && !fx.isLoading;
  const typed = needsRate && rateText.trim() !== '' ? parseRate(rateText) : null;
  const rate = keepsSavedRate
    ? limit.baseRate
    : fresh
      ? fresh.rateScaled
      : typed?.ok
        ? typed.scaled
        : null;
  const preview =
    keepsSavedRate && limit.baseAmount !== null
      ? limit.baseAmount
      : minor !== null && rate !== null
        ? applyRate(minor, currency, base, rate)
        : null;
  const changed =
    limit === null
      ? minor !== null
      : minor !== limit.amount || currency !== limit.currency || pacing !== limit.pacing;

  function fail(err: unknown) {
    if (err instanceof ApiError) {
      const field: Field = err.field === 'amount' || err.field === 'baseRate' ? err.field : 'form';
      setErrors({ [field]: err.message });
    } else toast.error('Could not save the limit');
  }

  async function put(input: CategoryLimitPut, done: string) {
    if (!category) return;
    try {
      await save.mutateAsync(input);
      toast.success(done);
      onClose();
    } catch (err) {
      fail(err);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!category) return;
    if (!parsed) return setErrors({ amount: 'Enter a limit' });
    if (!parsed.ok) return setErrors({ amount: parsed.error });
    if (typed && !typed.ok) return setErrors({ baseRate: typed.error });
    if (needsRate && !typed) {
      return setErrors({ baseRate: `Enter how much 1 ${currency} is in ${base}` });
    }
    const baseRate = keepsSavedRate ? limit.baseRate : typed?.ok ? typed.scaled : undefined;
    await put(
      {
        categoryId: category.id,
        month,
        amount: parsed.minor,
        currency,
        pacing,
        scope,
        ...(baseRate != null ? { baseRate } : {}),
      },
      'Limit saved',
    );
  }

  const shown = (minorAmount: number, cur: string) => money(minorAmount, cur, { whole: true });

  return (
    <ResponsivePanel
      open={category !== null}
      onOpenChange={(o) => !o && onClose()}
      dirty={dirty && !readOnly}
      detents="medium-large"
      desktop="side"
    >
      <PanelContent>
        <PanelHeader>
          <PanelTitle>{category?.name}</PanelTitle>
          <PanelDescription>
            {readOnly ? `${monthLabel(month)} · past months can't change` : monthLabel(month)}
          </PanelDescription>
        </PanelHeader>

        {readOnly ? (
          <p className="text-body" data-testid="limit-readonly">
            {limit?.amount != null
              ? `Limit ${shown(limit.amount, limit.currency)}${
                  limit.currency !== base && limit.baseAmount !== null
                    ? ` · ${shown(limit.baseAmount, base)}`
                    : ''
                }${limit.pacing === 'upfront' ? ' · Due at once' : ''}`
              : 'No limit'}
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-5" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="limit-amount">Limit</Label>
              <MoneyInput
                id="limit-amount"
                value={amount}
                onValueChange={(v) => {
                  setAmount(v);
                  setErrors({});
                }}
                currency={currency}
                onCurrencyClick={() => setPicking(true)}
                placeholder="0"
                aria-invalid={Boolean(errors.amount)}
                className="h-12 text-lg font-semibold"
              />
              <FieldError>{errors.amount}</FieldError>
              {foreign ? (
                <p className="text-footnote text-muted-foreground" data-testid="limit-rate">
                  {keepsSavedRate && limit.baseRate !== null
                    ? `≈ ${preview !== null ? shown(preview, base) : '…'} at 1 ${currency} = ${scaledToDecimal(limit.baseRate, 4)} ${base}, converted ${shortDate(limit.updatedAt.slice(0, 10))}`
                    : fresh
                      ? preview !== null
                        ? `≈ ${shown(preview, base)} at 1 ${currency} = ${scaledToDecimal(fresh.rateScaled, 4)} ${base}${rateOf}`
                        : `1 ${currency} = ${scaledToDecimal(fresh.rateScaled, 4)} ${base}${rateOf}`
                      : fx.isLoading
                        ? 'Getting the exchange rate…'
                        : preview !== null
                          ? `≈ ${shown(preview, base)}`
                          : `Converted to ${base} once, when you save.`}
                </p>
              ) : null}
            </div>

            {needsRate ? (
              <div className="space-y-1.5">
                <Label htmlFor="limit-rate-input">
                  1 {currency} in {base}
                </Label>
                <Input
                  id="limit-rate-input"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={fx.data ? scaledToDecimal(fx.data.rateScaled, 4) : '0'}
                  className="tabular-nums"
                  value={rateText}
                  aria-invalid={Boolean(errors.baseRate)}
                  aria-describedby="limit-rate-hint"
                  onChange={(e) => {
                    setRateText(e.target.value);
                    setErrors({});
                  }}
                />
                <FieldError>{errors.baseRate}</FieldError>
                <p id="limit-rate-hint" className="text-footnote text-muted-foreground">
                  {fx.data
                    ? `The last rate, ${scaledToDecimal(fx.data.rateScaled, 4)} on ${fx.data.rateDate}, is over 7 days old.`
                    : 'No exchange rate is available right now.'}
                </p>
              </div>
            ) : (
              <FieldError>{errors.baseRate}</FieldError>
            )}

            <div className="space-y-1">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-body">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={pacing === 'upfront'}
                  onChange={(e) => setPacing(e.target.checked ? 'upfront' : 'linear')}
                />
                Due at once
              </label>
              <p className="text-footnote text-muted-foreground">
                The whole limit is expected from the 1st (rent, fees). Otherwise spending is
                expected evenly through the month.
              </p>
            </div>

            <SegmentedControl
              aria-label="Applies"
              value={scope}
              onChange={setScope}
              options={SCOPES}
              className="w-full"
            />

            <FieldError>{errors.form}</FieldError>
            <Button type="submit" className="w-full" disabled={save.isPending || !changed}>
              Save
            </Button>

            {limit?.amount != null && limit.currency !== base && !changed ? (
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                disabled={save.isPending}
                onClick={() =>
                  category &&
                  put(
                    {
                      categoryId: category.id,
                      month,
                      amount: limit.amount,
                      currency: limit.currency,
                      pacing: limit.pacing,
                      scope: 'from_month',
                    },
                    'Limit re-converted',
                  )
                }
              >
                Re-convert at today's rate
              </Button>
            ) : null}

            {limit?.amount != null ? (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => setConfirmRemove(true)}
              >
                Remove limit
              </Button>
            ) : null}
          </form>
        )}

        {history.data && history.data.limits.length > 0 ? (
          <GroupedList title="History" className="mt-6">
            {history.data.limits.map((h) => (
              <Row
                key={h.id}
                title={`From ${monthLabel(h.startMonth)}`}
                detail={
                  h.amount === null
                    ? undefined
                    : h.currency !== base && h.baseRate !== null
                      ? `at 1 ${h.currency} = ${scaledToDecimal(h.baseRate, 4)} ${base}, converted ${shortDate(h.updatedAt.slice(0, 10))}`
                      : undefined
                }
                value={
                  h.amount === null ? (
                    <span className="text-muted-foreground">No limit</span>
                  ) : (
                    <span className="tabular-nums">
                      {shown(h.amount, h.currency)}
                      {h.currency !== base && h.baseAmount !== null
                        ? ` · ${shown(h.baseAmount, base)}`
                        : ''}
                      {h.pacing === 'upfront' ? ' · Due at once' : ''}
                    </span>
                  )
                }
              />
            ))}
          </GroupedList>
        ) : null}

        <CurrencySheet
          open={picking}
          onOpenChange={setPicking}
          value={currency}
          accountCurrency={base}
          onSelect={(code) => {
            setCurrency(code);
            setRateText('');
            setErrors({});
          }}
        />
        <Confirm
          open={confirmRemove}
          onOpenChange={setConfirmRemove}
          title={`Remove the limit for ${category?.name ?? ''}?`}
          description={
            scope === 'only_month'
              ? `${monthLabel(month)} will have no limit; the month after keeps today's.`
              : `From ${monthLabel(month)} on, its spending counts as unbudgeted. Earlier months keep their limit.`
          }
          confirmLabel="Remove"
          destructive
          pending={save.isPending}
          onConfirm={async () => {
            if (!category) return;
            await put(
              { categoryId: category.id, month, amount: null, currency: base, pacing, scope },
              'Limit removed',
            );
            setConfirmRemove(false);
          }}
        />
      </PanelContent>
    </ResponsivePanel>
  );
}
