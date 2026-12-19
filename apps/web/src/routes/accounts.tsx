import {
  ACCOUNT_TYPES,
  currentMonth,
  isTotalCashType,
  parseAmount,
  toDecimalString,
  todayLocal,
  type AccountType,
} from '@mm/core';
import { ChevronDownIcon, PlusIcon, WalletIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { SyncIndicator } from '@/components/app-status';
import { PageHeader } from '@/components/page-header';
import { EmptyState, ErrorState, FieldError, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { Badge, Card } from '@/components/ui/misc';
import {
  ApiError,
  useAccounts,
  useCreateAccount,
  useSettings,
  useSetAccountClosed,
  useUpdateAccount,
  useUpdateValue,
  type AccountWithBalance,
} from '@/data';
import { shortDate } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { ACCOUNT_TYPE_LABEL, COMMON_CURRENCIES } from '@/lib/labels';
import { setOrDelete, useUrlParams } from '@/lib/use-url-params';
import { cn } from '@/lib/utils';

/** Accounts with balances; closed ones in a collapsed section (PLAN 1.22). */
export function AccountsPage() {
  const accounts = useAccounts();
  const money = useMoney();
  const base = useSettings().data?.baseCurrency ?? 'INR';
  const [params, update] = useUrlParams();
  const [editing, setEditing] = useState<AccountWithBalance | null>(null);
  const [valueFor, setValueFor] = useState<AccountWithBalance | null>(null);
  const creating = params.get('new') === '1';
  const setCreating = (open: boolean) => update((p) => setOrDelete(p, 'new', open ? '1' : null));

  const all = accounts.data ?? [];
  const active = all.filter((a) => a.status === 'active');
  const closed = all.filter((a) => a.status === 'closed');

  const row = (a: AccountWithBalance) => (
    <button
      key={a.id}
      type="button"
      onClick={() => setEditing(a)}
      className="flex min-h-16 w-full cursor-pointer items-center justify-between gap-3 px-4 py-2 text-left hover:bg-accent/60"
    >
      <span className="min-w-0">
        <span className="block truncate font-medium">{a.name}</span>
        <span className="block truncate text-sm text-muted-foreground">
          {[ACCOUNT_TYPE_LABEL[a.type], a.institution, a.last4 ? `·· ${a.last4}` : null]
            .filter(Boolean)
            .join(' · ')}
          {a.status === 'closed' && a.closedOn ? ` · closed ${shortDate(a.closedOn)}` : ''}
        </span>
      </span>
      {a.hideBalance ? null : (
        <span className="shrink-0 text-right tabular-nums">
          <span className={cn('block font-medium', a.balance < 0 && 'text-destructive')}>
            {money(a.balance, a.currency)}
          </span>
          {a.currency !== base && a.baseBalance != null ? (
            <span className="block text-xs text-muted-foreground">
              ≈ {money(a.baseBalance, base)}
            </span>
          ) : null}
        </span>
      )}
    </button>
  );

  return (
    <div>
      <PageHeader
        title="Accounts"
        actions={
          <>
            <SyncIndicator />
            <Button onClick={() => setCreating(true)}>
              <PlusIcon /> Add
            </Button>
          </>
        }
      />

      {accounts.isPending ? (
        <LoadingList />
      ) : accounts.isLoadingError ? (
        <ErrorState error={accounts.error} onRetry={() => accounts.refetch()} />
      ) : all.length === 0 ? (
        <EmptyState
          icon={<WalletIcon className="size-6" />}
          title="No accounts yet"
          action={
            <Button onClick={() => setCreating(true)}>
              <PlusIcon /> Add account
            </Button>
          }
        >
          Add each bank account, credit card and wallet, plus a "Lent" account for money friends owe
          you.
        </EmptyState>
      ) : (
        <>
          {active.length > 0 ? (
            <Card className="divide-y">{active.map(row)}</Card>
          ) : (
            <EmptyState title="No active accounts" />
          )}
          {closed.length > 0 ? (
            <details className="group mt-6">
              <summary className="flex h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
                <ChevronDownIcon className="size-4 transition-transform group-open:rotate-180" />
                Closed accounts ({closed.length})
              </summary>
              <Card className="mt-2 divide-y opacity-80">{closed.map(row)}</Card>
            </details>
          ) : null}
        </>
      )}

      <AccountDialog open={creating} onOpenChange={setCreating} />
      <AccountDialog
        key={editing?.id ?? 'none'}
        account={editing ?? undefined}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        onUpdateValue={setValueFor}
      />
      {valueFor ? (
        <UpdateValueDialog
          key={valueFor.id}
          account={valueFor}
          open
          onOpenChange={(open) => !open && setValueFor(null)}
          onDone={() => setValueFor(null)}
        />
      ) : null}
    </div>
  );
}

interface AccountFormState {
  name: string;
  type: AccountType;
  institution: string;
  currency: string;
  last4: string;
  openingBalance: string;
  openingDate: string;
  notes: string;
}

function AccountDialog({
  account,
  open,
  onOpenChange,
  onUpdateValue,
}: {
  account?: AccountWithBalance | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdateValue?: (account: AccountWithBalance) => void;
}) {
  const create = useCreateAccount();
  const update = useUpdateAccount();
  const setClosed = useSetAccountClosed();
  const [confirmClose, setConfirmClose] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof AccountFormState, string>>>({});
  const [form, setForm] = useState<AccountFormState>(() =>
    account
      ? {
          name: account.name,
          type: account.type,
          institution: account.institution ?? '',
          currency: account.currency,
          last4: account.last4 ?? '',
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
          openingBalance: '',
          // The 1st of the month lines up with month-end closes (Phase 4).
          openingDate: `${currentMonth()}-01`,
          notes: '',
        },
  );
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
      openingBalance: balance.minor,
      openingDate: form.openingDate,
      notes: form.notes,
    };
    try {
      if (account) await update.mutateAsync({ id: account.id, ...body });
      else await create.mutateAsync(body);
      toast.success(account ? 'Account saved' : `${form.name.trim()} added`);
      reset();
      onOpenChange(false);
    } catch (err) {
      if (err instanceof ApiError && err.field && err.field in form)
        setErrors({ [err.field]: err.message });
      else toast.error(err instanceof Error ? err.message : 'Could not save');
    }
  }

  async function toggleClosed(closed: boolean) {
    if (!account) return;
    try {
      await setClosed.mutateAsync({ id: account.id, closed, closedOn: todayLocal() });
      toast.success(closed ? `${account.name} closed` : `${account.name} reopened`);
      setConfirmClose(false);
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update the account');
    }
  }

  const saving = create.isPending || update.isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setErrors({});
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{account ? 'Edit account' : 'Add account'}</DialogTitle>
          {account?.status === 'closed' ? (
            <DialogDescription>
              <Badge>Closed</Badge> Its transactions stay in your history. Reopen it to add new
              ones.
            </DialogDescription>
          ) : null}
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="acc-name">Name</Label>
            <Input
              id="acc-name"
              value={form.name}
              placeholder="e.g. HDFC Savings"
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

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="acc-inst">
                Institution <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="acc-inst"
                value={form.institution}
                placeholder="e.g. HDFC"
                maxLength={60}
                onChange={(e) => set('institution', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="acc-last4">
                Last 4 digits <span className="font-normal text-muted-foreground">(optional)</span>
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
          <p className="-mt-2 text-xs text-muted-foreground">
            {form.type === 'credit_card'
              ? 'For a credit card, enter what you owe as a negative number, e.g. -5,000.'
              : 'The balance at the start of the "as of" date. Transactions before that date are not allowed.'}
          </p>

          <div className="space-y-1.5">
            <Label htmlFor="acc-notes">
              Notes <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              id="acc-notes"
              value={form.notes}
              maxLength={500}
              onChange={(e) => set('notes', e.target.value)}
            />
          </div>

          <Button type="submit" size="lg" className="w-full" disabled={saving}>
            {saving ? 'Saving…' : account ? 'Save changes' : 'Add account'}
          </Button>

          {account && account.status === 'active' && !account.hideBalance ? (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => {
                onOpenChange(false);
                onUpdateValue?.(account);
              }}
            >
              Update value
            </Button>
          ) : null}

          {account ? (
            account.status === 'active' ? (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => setConfirmClose(true)}
              >
                Close account
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={setClosed.isPending}
                onClick={() => toggleClosed(false)}
              >
                Reopen account
              </Button>
            )
          ) : null}
        </form>

        <Confirm
          open={confirmClose}
          onOpenChange={setConfirmClose}
          title={`Close ${account?.name ?? 'account'}?`}
          description="It will be hidden from your active accounts and from Add. Its history stays, and you can reopen it at any time."
          confirmLabel="Close account"
          destructive
          pending={setClosed.isPending}
          onConfirm={() => toggleClosed(true)}
        />
      </DialogContent>
    </Dialog>
  );
}

/**
 * Update value (SPEC §6.1, v0.21): the right balance on a date, and why. The difference is
 * recorded as Unaccounted on a Total Cash account, as a value change on an `other` one.
 */
function UpdateValueDialog({
  account,
  open,
  onOpenChange,
  onDone,
}: {
  account: AccountWithBalance;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const money = useMoney();
  const updateValue = useUpdateValue();
  const [balance, setBalance] = useState(() => toDecimalString(account.balance, account.currency));
  const [date, setDate] = useState(todayLocal());
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ balance?: string; date?: string; note?: string }>({});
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
      onDone();
    } catch (err) {
      if (err instanceof ApiError && (err.field === 'balance' || err.field === 'date'))
        setErrors({ [err.field]: err.message });
      else toast.error(err instanceof Error ? err.message : 'Could not update the value');
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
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
