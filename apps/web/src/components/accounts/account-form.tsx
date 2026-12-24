import {
  ACCOUNT_TYPES,
  CARD_ACCOUNT_TYPES,
  currentMonth,
  parseAmount,
  toDecimalString,
  type AccountType,
} from '@mm/core';
import { PlusIcon, XIcon } from 'lucide-react';
import type * as React from 'react';
import { useState } from 'react';
import { toast } from 'sonner';
import { InstitutionInput } from '@/components/institution-input';
import { FieldError } from '@/components/states';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/misc';
import { ApiError, useCreateAccount, useUpdateAccount, type AccountWithBalance } from '@/data';
import { ACCOUNT_TYPE_LABEL, COMMON_CURRENCIES } from '@/lib/labels';
import { useDirty } from '@/lib/use-dirty';

interface CardRow {
  last4: string;
  name: string;
  /** Blocked or replaced (SPEC v0.26): kept so older records still find the account. */
  closed: boolean;
}

interface AccountFormState {
  name: string;
  type: AccountType;
  institution: string;
  currency: string;
  last4: string;
  cards: CardRow[];
  holderNames: string[];
  openingBalance: string;
  openingDate: string;
  notes: string;
}

function initialState(account: AccountWithBalance | undefined): AccountFormState {
  return account
    ? {
        name: account.name,
        type: account.type,
        institution: account.institution ?? '',
        currency: account.currency,
        last4: account.last4 ?? '',
        cards: account.cards.map((c) => ({
          last4: c.last4,
          name: c.name ?? '',
          closed: c.closed ?? false,
        })),
        holderNames: account.holderNames,
        openingBalance: toDecimalString(account.openingBalance, account.currency),
        openingDate: account.openingDate,
        notes: account.notes ?? '',
      }
    : {
        name: '',
        type: 'bank',
        institution: '',
        currency: 'INR',
        last4: '',
        cards: [],
        holderNames: [],
        openingBalance: '',
        // The 1st of the month lines up with month-end closes (Phase 4).
        openingDate: `${currentMonth()}-01`,
        notes: '',
      };
}

/** A titled part of the form, in the style of a grouped list's heading. */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-footnote font-medium text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  );
}

const LEGEND = 'text-footnote font-medium text-muted-foreground uppercase';

/**
 * Add or edit an account (SPEC §6.1, UX_PLAN U10.4): a sheet on phones, a side panel on the
 * desktop. Its sections: the account (name, type, currency, institution, last 4 digits), its
 * cards (closed rather than removed, SPEC v0.26), the names on it, the opening balance and notes.
 * Update value, Close and Reopen live on the account's page, not here (SPEC v0.40).
 *
 * Editing: mount it afresh for each opening (a `key`), so it starts from the saved account and
 * `dirty` compares with that. Adding: it stays mounted; a save or a discard empties what was
 * typed and keeps the type, currency and date for the next account.
 */
export function AccountForm({
  account,
  open,
  onOpenChange,
  onSaved,
}: {
  account?: AccountWithBalance | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** After a save, with the saved account (the panel is already closing). */
  onSaved?: (account: { id: string }) => void;
}) {
  const create = useCreateAccount();
  const update = useUpdateAccount();
  const [errors, setErrors] = useState<Partial<Record<keyof AccountFormState, string>>>({});
  const [form, setForm] = useState<AccountFormState>(() => initialState(account));
  const changed = useDirty(form);
  // Adding: the type, currency and date stay from the last account added, so only what was
  // typed counts as unsaved.
  const dirty = account
    ? changed
    : [form.name, form.institution, form.last4, form.openingBalance, form.notes].some((v) =>
        v.trim(),
      ) ||
      form.cards.length > 0 ||
      form.holderNames.length > 0;
  const set = <K extends keyof AccountFormState>(key: K, value: AccountFormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  function reset() {
    if (!account) {
      setForm((f) => ({
        ...f,
        name: '',
        institution: '',
        last4: '',
        cards: [],
        holderNames: [],
        openingBalance: '',
        notes: '',
      }));
    }
    setErrors({});
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const currency = form.currency.trim().toUpperCase();
    const next: typeof errors = {};
    if (!form.name.trim()) next.name = 'Name is required';
    if (!/^[A-Z]{3}$/.test(currency)) next.currency = 'Use a 3-letter currency code, e.g. INR';
    if (form.last4 && !/^\d{4}$/.test(form.last4)) next.last4 = 'Enter exactly 4 digits';
    // Blank card lines and names are dropped; a card needs its 4 digits.
    const cards = form.cards
      .filter((c) => c.last4.trim() || c.name.trim())
      .map((c) => ({ last4: c.last4.trim(), name: c.name, closed: c.closed }));
    if (cards.some((c) => !/^\d{4}$/.test(c.last4)))
      next.cards = 'Enter exactly 4 digits for each card';
    const holderNames = form.holderNames.map((n) => n.trim()).filter(Boolean);
    const balance = form.openingBalance.trim()
      ? parseAmount(form.openingBalance, currency, { allowNegative: true, allowZero: true })
      : ({ ok: true, minor: 0 } as const);
    if (!balance.ok) next.openingBalance = balance.error;
    if (!form.openingDate) next.openingDate = 'Choose a date';
    setErrors(next);
    if (Object.keys(next).length > 0 || !balance.ok) return;

    const body = {
      name: form.name,
      type: form.type,
      institution: form.institution,
      currency,
      last4: form.last4,
      cards,
      holderNames,
      openingBalance: balance.minor,
      openingDate: form.openingDate,
      notes: form.notes,
    };
    try {
      const saved = account
        ? await update.mutateAsync({ id: account.id, ...body })
        : await create.mutateAsync(body);
      toast.success(account ? 'Account saved' : `${form.name.trim()} added`);
      reset();
      onOpenChange(false);
      onSaved?.(saved);
    } catch (err) {
      // A list's error ("cards.0.last4") shows under the list.
      const field = err instanceof ApiError ? err.field?.split('.')[0] : undefined;
      if (err instanceof ApiError && field && field in form) setErrors({ [field]: err.message });
      else toast.error(err instanceof Error ? err.message : 'Could not save');
    }
  }

  const saving = create.isPending || update.isPending;
  // Cards on a bank or credit card account; shown on another type only to remove them.
  const showCards = CARD_ACCOUNT_TYPES.includes(form.type) || form.cards.length > 0;
  // An Owed balance is a person or company: no bank details, unless some are there to remove.
  const owed = form.type === 'lent';
  const showBank = !owed || form.institution !== '' || form.last4 !== '';
  const showNames = !owed || form.holderNames.length > 0;
  const setCard = (i: number, patch: Partial<CardRow>) =>
    set(
      'cards',
      form.cards.map((c, j) => (j === i ? { ...c, ...patch } : c)),
    );
  const setName = (i: number, value: string) =>
    set(
      'holderNames',
      form.holderNames.map((n, j) => (j === i ? value : n)),
    );

  return (
    <Dialog
      open={open}
      dirty={dirty}
      desktop="side"
      onOpenChange={(o) => {
        // Closed without saving (after "Discard changes?" when there was any): start afresh.
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{account ? 'Edit account' : 'Add account'}</DialogTitle>
          {account?.status === 'closed' ? (
            <DialogDescription>
              <Badge>Closed</Badge> Its transactions stay in your history. Reopen it on its page to
              add new ones.
            </DialogDescription>
          ) : null}
        </DialogHeader>

        <form onSubmit={submit} className="space-y-6" noValidate>
          <Section title="Account">
            <div className="space-y-1.5">
              <Label htmlFor="acc-name">Name</Label>
              <Input
                id="acc-name"
                value={form.name}
                placeholder={owed ? 'e.g. Ravi' : 'e.g. HDFC Savings'}
                maxLength={60}
                aria-invalid={Boolean(errors.name)}
                onChange={(e) => set('name', e.target.value)}
              />
              <FieldError>{errors.name}</FieldError>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="acc-type">Type</Label>
                <NativeSelect
                  id="acc-type"
                  value={form.type}
                  aria-describedby={owed ? 'acc-type-hint' : undefined}
                  onChange={(e) => set('type', e.target.value as AccountType)}
                >
                  {ACCOUNT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {ACCOUNT_TYPE_LABEL[t]}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="acc-currency">Currency</Label>
                <Input
                  id="acc-currency"
                  list="currencies"
                  value={form.currency}
                  maxLength={3}
                  autoCapitalize="characters"
                  className="uppercase"
                  aria-invalid={Boolean(errors.currency)}
                  onChange={(e) => set('currency', e.target.value.toUpperCase())}
                />
                <datalist id="currencies">
                  {COMMON_CURRENCIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                <FieldError>{errors.currency}</FieldError>
              </div>
            </div>
            {owed ? (
              <p id="acc-type-hint" className="text-footnote text-muted-foreground">
                A person or company that owes you, or that you paid ahead. One for each currency.
              </p>
            ) : null}

            {showBank ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="acc-inst">
                    Institution{' '}
                    <span className="font-normal text-muted-foreground">(optional)</span>
                  </Label>
                  <InstitutionInput
                    id="acc-inst"
                    value={form.institution}
                    placeholder="e.g. HDFC"
                    maxLength={60}
                    onChange={(v) => set('institution', v)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="acc-last4">
                    Last 4 digits{' '}
                    <span className="font-normal text-muted-foreground">(optional)</span>
                  </Label>
                  <Input
                    id="acc-last4"
                    inputMode="numeric"
                    value={form.last4}
                    maxLength={4}
                    aria-invalid={Boolean(errors.last4)}
                    onChange={(e) => set('last4', e.target.value.replace(/\D/g, ''))}
                  />
                  <FieldError>{errors.last4}</FieldError>
                </div>
              </div>
            ) : null}
          </Section>

          {showCards ? (
            <fieldset className="space-y-2" data-testid="account-cards">
              <legend className={LEGEND}>
                {form.type === 'credit_card' ? 'Other card numbers' : 'Debit cards'}{' '}
                <span className="font-normal normal-case">(optional)</span>
              </legend>
              <p className="text-footnote text-muted-foreground">
                {form.type === 'credit_card'
                  ? 'Add-on or replaced cards on this account. When a card is blocked or replaced, tick Closed instead of removing it, so older records still find it.'
                  : form.type === 'bank'
                    ? 'The last 4 digits of each debit card on this account, so card messages find it. When a card is blocked or replaced, tick Closed instead of removing it, so older records still find it.'
                    : 'Only bank and credit card accounts have cards: remove these to save.'}
              </p>
              {form.cards.map((c, i) => (
                <div key={i}>
                  <div className="flex gap-2">
                    <Input
                      aria-label={`Card ${i + 1}: last 4 digits`}
                      inputMode="numeric"
                      placeholder="1234"
                      className="w-24 shrink-0"
                      value={c.last4}
                      maxLength={4}
                      aria-invalid={Boolean(errors.cards)}
                      onChange={(e) => setCard(i, { last4: e.target.value.replace(/\D/g, '') })}
                    />
                    <Input
                      aria-label={`Card ${i + 1}: name`}
                      placeholder="Name (optional)"
                      value={c.name}
                      maxLength={40}
                      onChange={(e) => setCard(i, { name: e.target.value })}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="shrink-0"
                      aria-label={`Remove card ${i + 1}`}
                      onClick={() =>
                        set(
                          'cards',
                          form.cards.filter((_, j) => j !== i),
                        )
                      }
                    >
                      <XIcon />
                    </Button>
                  </div>
                  <label className="flex min-h-11 items-center gap-3 text-sm">
                    <input
                      type="checkbox"
                      className="size-5"
                      aria-label={`Card ${i + 1}: closed`}
                      checked={c.closed}
                      onChange={(e) => setCard(i, { closed: e.target.checked })}
                    />
                    Closed (blocked or replaced)
                  </label>
                </div>
              ))}
              <FieldError>{errors.cards}</FieldError>
              {CARD_ACCOUNT_TYPES.includes(form.type) && form.cards.length < 10 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    set('cards', [...form.cards, { last4: '', name: '', closed: false }])
                  }
                >
                  <PlusIcon /> Add card
                </Button>
              ) : null}
            </fieldset>
          ) : null}

          {showNames ? (
            <fieldset className="space-y-2" data-testid="account-names">
              <legend className={LEGEND}>
                Names on the account <span className="font-normal normal-case">(optional)</span>
              </legend>
              <p className="text-footnote text-muted-foreground">
                As the bank prints them, so payments between your own accounts are spotted.
              </p>
              {form.holderNames.map((n, i) => (
                <div key={i} className="flex gap-2">
                  <Input
                    aria-label={`Name ${i + 1}`}
                    value={n}
                    maxLength={60}
                    aria-invalid={Boolean(errors.holderNames)}
                    onChange={(e) => setName(i, e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="shrink-0"
                    aria-label={`Remove name ${i + 1}`}
                    onClick={() =>
                      set(
                        'holderNames',
                        form.holderNames.filter((_, j) => j !== i),
                      )
                    }
                  >
                    <XIcon />
                  </Button>
                </div>
              ))}
              <FieldError>{errors.holderNames}</FieldError>
              {form.holderNames.length < 5 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => set('holderNames', [...form.holderNames, ''])}
                >
                  <PlusIcon /> Add name
                </Button>
              ) : null}
            </fieldset>
          ) : null}

          <Section title="Starting point">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="acc-opening">Opening balance</Label>
                <Input
                  id="acc-opening"
                  inputMode="decimal"
                  value={form.openingBalance}
                  placeholder="0"
                  aria-invalid={Boolean(errors.openingBalance)}
                  onChange={(e) => set('openingBalance', e.target.value)}
                />
                <FieldError>{errors.openingBalance}</FieldError>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="acc-opening-date">As of</Label>
                <Input
                  id="acc-opening-date"
                  type="date"
                  value={form.openingDate}
                  aria-invalid={Boolean(errors.openingDate)}
                  onChange={(e) => set('openingDate', e.target.value)}
                />
                <FieldError>{errors.openingDate}</FieldError>
              </div>
            </div>
            <p className="text-footnote text-muted-foreground">
              {form.type === 'credit_card'
                ? 'For a credit card, enter what you owe as a negative number, e.g. -5,000.'
                : owed
                  ? 'What they owe you at the start of the "as of" date; with a minus, what you owe them.'
                  : 'The balance at the start of the "as of" date. Transactions before that date are not allowed.'}
            </p>
          </Section>

          <Section title="Notes">
            <Textarea
              id="acc-notes"
              aria-label="Notes"
              value={form.notes}
              maxLength={500}
              placeholder="Optional"
              onChange={(e) => set('notes', e.target.value)}
            />
          </Section>

          <Button type="submit" size="lg" className="w-full" disabled={saving}>
            {saving ? 'Saving…' : account ? 'Save changes' : 'Add account'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
