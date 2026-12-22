import { useId } from 'react';
import { FieldError } from '@/components/states';
import { LabelPicker } from '@/components/label-picker';
import { Disclosure } from '@/components/ui/disclosure';
import { Input, Label } from '@/components/ui/input';
import { detailsSummary } from '@/lib/transaction-form';

/**
 * Details (UX_PLAN U7.2, SPEC §6.2): merchant, note, labels and the event's time, collapsed
 * under one line that lists what's filled in ("Swiggy · 1 label").
 *
 * In a locked month (SPEC §6.4) merchant and note are read-only, but labels still save at once:
 * they never change totals (v0.9). The form passes `locked` and saves labels itself.
 */
export function DetailsSection({
  merchant,
  onMerchantChange,
  merchantLabel,
  note,
  onNoteChange,
  labelIds,
  onLabelsChange,
  labelsDisabled = false,
  time,
  locked = false,
  errors = {},
  defaultOpen = false,
}: {
  merchant: string;
  onMerchantChange: (value: string) => void;
  /** "Merchant", "From (payer)" for income; null for types without one (transfers, trades). */
  merchantLabel: string | null;
  note: string;
  onNoteChange: (value: string) => void;
  labelIds: readonly string[];
  onLabelsChange: (ids: string[]) => void;
  labelsDisabled?: boolean;
  /** The event's time from the message ("14:32"). */
  time?: string | null;
  locked?: boolean;
  errors?: { merchant?: string | undefined; note?: string | undefined };
  /** Opens it, e.g. when one of its fields has an error. */
  defaultOpen?: boolean;
}) {
  const uid = useId();
  const summary = detailsSummary({
    merchant: merchantLabel ? merchant : null,
    note,
    labelCount: labelIds.length,
    time,
    merchantWord:
      merchantLabel === null ? null : merchantLabel === 'Merchant' ? 'merchant' : 'payer',
  });
  return (
    <Disclosure
      title="Details"
      summary={summary}
      defaultOpen={defaultOpen || Boolean(errors.merchant ?? errors.note)}
      data-testid="details"
      className="pointer-fine:border"
    >
      <div className="flex flex-col gap-4 pt-1">
        <fieldset disabled={locked} className="contents">
          {merchantLabel ? (
            <div className="grid gap-1.5">
              <Label htmlFor={`${uid}-merchant`}>{merchantLabel}</Label>
              <Input
                id={`${uid}-merchant`}
                autoComplete="off"
                value={merchant}
                onChange={(e) => onMerchantChange(e.target.value)}
                maxLength={100}
                aria-invalid={Boolean(errors.merchant)}
              />
              <FieldError>{errors.merchant}</FieldError>
            </div>
          ) : null}
          <div className="grid gap-1.5">
            <Label htmlFor={`${uid}-note`}>Note</Label>
            <Input
              id={`${uid}-note`}
              autoComplete="off"
              value={note}
              onChange={(e) => onNoteChange(e.target.value)}
              maxLength={500}
              aria-invalid={Boolean(errors.note)}
            />
            <FieldError>{errors.note}</FieldError>
          </div>
        </fieldset>
        <LabelPicker value={labelIds} onChange={onLabelsChange} disabled={labelsDisabled} />
        {time ? (
          <p className="text-sm text-muted-foreground" data-testid="details-time">
            Time: {time}, from the message
          </p>
        ) : null}
      </div>
    </Disclosure>
  );
}
