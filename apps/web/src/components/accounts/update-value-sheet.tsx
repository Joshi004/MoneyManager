import { isTotalCashType, parseAmount, toDecimalString, todayLocal } from '@mm/core';
import type * as React from 'react';
import { useState } from 'react';
import { toast } from 'sonner';
import { FieldError } from '@/components/states';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label, Textarea } from '@/components/ui/input';
import { ApiError, useUpdateValue, type AccountWithBalance } from '@/data';
import { useMoney } from '@/lib/format';
import { useDirty } from '@/lib/use-dirty';

/**
 * Update value (SPEC §6.1, v0.21): the right balance on a date, and why. The difference is
 * recorded as Unaccounted on a Total Cash account, as a value change on an `other` one. Opened
 * from the account's page (UX_PLAN U10.3); mount it afresh for each opening.
 */
export function UpdateValueSheet({
  account,
  open,
  onOpenChange,
}: {
  account: AccountWithBalance;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const money = useMoney();
  const updateValue = useUpdateValue();
  const [balance, setBalance] = useState(() => toDecimalString(account.balance, account.currency));
  const [date, setDate] = useState(todayLocal());
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ balance?: string; date?: string; note?: string }>({});
  const dirty = useDirty({ balance, date, note });
  const parsed = parseAmount(balance, account.currency, { allowNegative: true, allowZero: true });
  const today = date === todayLocal();
  // The preview compares with today's balance; for another date the API works it out.
  const diff = parsed.ok && today ? parsed.minor - account.balance : null;
  const asValue = !isTotalCashType(account.type);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!parsed.ok) next.balance = parsed.error;
    if (!date) next.date = 'Choose a date';
    if (!note.trim()) next.note = 'Give a reason';
    setErrors(next);
    if (Object.keys(next).length > 0 || !parsed.ok) return;
    try {
      await updateValue.mutateAsync({ id: account.id, date, balance: parsed.minor, note });
      toast.success(`${account.name} updated`);
      onOpenChange(false);
    } catch (err) {
      if (err instanceof ApiError && (err.field === 'balance' || err.field === 'date'))
        setErrors({ [err.field]: err.message });
      else toast.error(err instanceof Error ? err.message : 'Could not update the value');
    }
  }

  return (
    <Dialog open={open} dirty={dirty} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Update value: {account.name}</DialogTitle>
          <DialogDescription>
            {asValue
              ? 'Set what it is worth now. The change is a change of value: not income or spending.'
              : 'Set the real balance when the app’s is wrong. The difference is recorded as Unaccounted.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="value-balance">
                {account.type === 'credit_card' ? 'Balance (owed is negative)' : 'Balance'}
              </Label>
              <Input
                id="value-balance"
                inputMode="decimal"
                value={balance}
                aria-invalid={Boolean(errors.balance)}
                onChange={(e) => {
                  setBalance(e.target.value);
                  setErrors((x) => ({ ...x, balance: undefined }));
                }}
              />
              <FieldError>{errors.balance}</FieldError>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="value-date">On</Label>
              <Input
                id="value-date"
                type="date"
                value={date}
                aria-invalid={Boolean(errors.date)}
                onChange={(e) => {
                  setDate(e.target.value);
                  setErrors((x) => ({ ...x, date: undefined }));
                }}
              />
              <FieldError>{errors.date}</FieldError>
            </div>
          </div>
          <p className="-mt-2 text-sm text-muted-foreground" data-testid="value-preview">
            {diff === null
              ? `Today the app has ${money(account.balance, account.currency)}.`
              : diff === 0
                ? 'Same as the app’s balance.'
                : `${money(Math.abs(diff), account.currency)} ${diff < 0 ? 'less' : 'more'}, recorded as ${
                    asValue
                      ? 'a value change (not income or spending)'
                      : diff < 0
                        ? 'Unaccounted spending'
                        : 'Unaccounted income'
                  }.`}
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="value-note">Reason</Label>
            <Textarea
              id="value-note"
              value={note}
              maxLength={500}
              placeholder={
                asValue ? 'e.g. PF statement, March' : 'e.g. ATM withdrawals not recorded'
              }
              aria-invalid={Boolean(errors.note)}
              onChange={(e) => {
                setNote(e.target.value);
                setErrors((x) => ({ ...x, note: undefined }));
              }}
            />
            <FieldError>{errors.note}</FieldError>
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={updateValue.isPending}>
            {updateValue.isPending ? 'Saving…' : 'Update value'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
