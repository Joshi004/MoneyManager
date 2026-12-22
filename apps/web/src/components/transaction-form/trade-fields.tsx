import { useId } from 'react';
import { formatQuantity, type InstrumentWithFolios } from '@mm/core';
import { FieldError } from '@/components/states';
import { Input, Label, NativeSelect } from '@/components/ui/input';
import type { FormState } from '@/lib/transaction-form';
import type { Errors } from './use-transaction-form';

/**
 * The holding of an investment or redemption (folios grouped by instrument, with what each holds
 * now), the quantity, and the charges included in the amount (SPEC §6.6, v0.12). The holding
 * stays a native select until U12 reworks instruments.
 */
export function TradeFields({
  isBuy,
  instruments,
  currentFolioId,
  form,
  errors,
  set,
  currency,
  unitWord,
  pendingAllowed,
  held,
}: {
  isBuy: boolean;
  instruments: InstrumentWithFolios[];
  currentFolioId: string | null;
  form: FormState;
  errors: Errors;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  currency: string;
  unitWord: string;
  pendingAllowed: boolean;
  held: number | null;
}) {
  const uid = useId();
  // No new money into an inactive folio or an archived instrument; the current choice stays.
  const groups = instruments
    .map((i) => ({
      instrument: i,
      folios: i.folios.filter(
        (f) =>
          f.id === currentFolioId || (i.archivedAt === null && (!isBuy || f.status === 'active')),
      ),
    }))
    .filter((g) => g.folios.length > 0);
  return (
    <div className="flex flex-col gap-3">
      <div className="space-y-1.5">
        <Label htmlFor={`${uid}-folio`}>Holding</Label>
        <NativeSelect
          id={`${uid}-folio`}
          value={form.folioId}
          aria-invalid={Boolean(errors.folioId)}
          onChange={(e) => set('folioId', e.target.value)}
        >
          <option value="" disabled>
            {groups.length ? 'Choose the holding' : 'No holdings yet'}
          </option>
          {groups.map(({ instrument, folios }) => (
            <optgroup key={instrument.id} label={instrument.name}>
              {folios.map((f) => (
                <option key={f.id} value={f.id}>
                  {`${instrument.name} · ${f.platform}${f.status === 'inactive' ? ' (inactive)' : ''}`}
                </option>
              ))}
            </optgroup>
          ))}
        </NativeSelect>
        <FieldError>{errors.folioId}</FieldError>
        {held !== null ? (
          <p className="text-footnote text-muted-foreground" data-testid="held">
            Held now: {formatQuantity(held)} {unitWord}
          </p>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={`${uid}-quantity`}>
            {unitWord === 'shares' ? 'Shares' : 'Units'}
            {pendingAllowed ? (
              <span className="font-normal text-muted-foreground"> (if allotted)</span>
            ) : null}
          </Label>
          <Input
            id={`${uid}-quantity`}
            inputMode="decimal"
            autoComplete="off"
            placeholder={pendingAllowed ? 'Pending' : '0'}
            className="tabular-nums"
            value={form.quantity}
            aria-invalid={Boolean(errors.quantity)}
            onChange={(e) => set('quantity', e.target.value)}
          />
          <FieldError>{errors.quantity}</FieldError>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${uid}-charges`}>
            Charges <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id={`${uid}-charges`}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            className="tabular-nums"
            value={form.charges}
            aria-invalid={Boolean(errors.charges)}
            onChange={(e) => set('charges', e.target.value)}
          />
          <FieldError>{errors.charges}</FieldError>
        </div>
      </div>
      <p className="text-footnote text-muted-foreground">
        {isBuy
          ? `The amount is what left the account, charges included (${currency}). It isn't spending.`
          : `The amount is what arrived, after charges (${currency}). It isn't income.`}
      </p>
    </div>
  );
}
