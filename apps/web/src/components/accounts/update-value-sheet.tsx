import {
  addMonths,
  balanceReset,
  isTotalCashType,
  monthOf,
  todayLocal,
  type AccountBalanceAt,
  type BalanceReset,
  type ResetMode,
} from '@mm/core';
import type * as React from 'react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { FieldError } from '@/components/states';
import { SyncFirst } from '@/components/sync-first';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label, Textarea } from '@/components/ui/input';
import {
  ApiError,
  useAccountBalance,
  useMonths,
  useResetBalance,
  useUndoResetBalance,
  type AccountWithBalance,
} from '@/data';
import { cardAmount } from '@/lib/accounts';
import { monthLabel, shortDate } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { actualFromInput, closeHref, inputFromActual } from '@/lib/month-close';
import {
  firstOpenMonth,
  resetText,
  sheetStartText,
  sheetText,
  startText,
} from '@/lib/reset-balance';
import { useSyncFirst } from '@/lib/sync-first';
import { useDirty } from '@/lib/use-dirty';

/** What a caller already knows, e.g. from a statement. The balance is signed: a debt is negative. */
export interface ResetPrefill {
  date?: string;
  balance?: number;
  note?: string;
  /** The statement's last day, when the balance is for a later one: payments since aren't on it. */
  fileEnds?: string;
}

/**
 * Reset balance (SPEC §6.1, v0.54), or Update value on an `other` account: the right balance on a
 * date, and why. It reads the app's balance on that date from the server and says in words what
 * will be recorded before saving: what corrects the starting balance and what becomes unaccounted.
 * Undo in the toast takes it back. Mount it afresh for each opening, with `prefill` when the
 * figures are known (the statement review).
 */
export function ResetBalanceSheet({
  account,
  open,
  onOpenChange,
  prefill,
}: {
  account: AccountWithBalance;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prefill?: ResetPrefill;
}) {
  const money = useMoney();
  // The app's balance on the date comes from the server: entries waiting here aren't in it.
  const block = useSyncFirst();
  const save = useResetBalance();
  const undoReset = useUndoResetBalance();
  const asValue = !isTotalCashType(account.type);
  const isCard = account.type === 'credit_card';
  const title = asValue ? 'Update value' : 'Reset balance';

  const [balance, setBalance] = useState(() => {
    const known = prefill?.balance ?? (asValue ? account.balance : undefined);
    return known === undefined ? '' : inputFromActual(account, known);
  });
  const [date, setDate] = useState(prefill?.date ?? todayLocal());
  const [note, setNote] = useState(prefill?.note ?? '');
  // Only asked for an account that was never checked (SPEC §6.1): its start is usually what's off.
  const [mode, setMode] = useState<ResetMode>('opening');
  const [errors, setErrors] = useState<{ balance?: string; note?: string }>({});
  const [notice, setNotice] = useState<string>();
  // Also once saved, so the preview stays as it was while the sheet closes.
  const [saving, setSaving] = useState(false);
  const dirty = useDirty({ balance, date, note, mode });

  const dateError = !date
    ? 'Choose a date'
    : date < account.openingDate
      ? `Opened on ${shortDate(account.openingDate)}: choose a later date`
      : date > todayLocal()
        ? 'Choose today or an earlier date'
        : undefined;
  const query = useAccountBalance(account.id, date, open && !saving && !dateError);
  // Never a figure from before this opening: it may be the cached one.
  const at = query.isFetchedAfterMount && !dateError ? query.data : undefined;
  const typed = balance.trim() ? actualFromInput(account, balance) : null;
  const asks = Boolean(at?.neverChecked) && !asValue && at?.month !== 'imported';
  const reset =
    at && typed?.ok
      ? balanceReset({
          accountType: account.type,
          at,
          target: typed.actual,
          mode: asks ? mode : 'auto',
        })
      : null;
  const changes =
    reset !== null &&
    (reset.openingChange !== 0 || reset.adjustment !== null || reset.start !== null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (block) return;
    const next: typeof errors = {};
    if (!typed) next.balance = isCard ? 'Enter the outstanding amount' : 'Enter the balance';
    else if (!typed.ok) next.balance = typed.error;
    else if (reset && !changes) next.balance = 'The app already has this balance';
    if (!note.trim()) next.note = 'Give a reason';
    setErrors(next);
    setNotice(undefined);
    if (Object.keys(next).length > 0 || !typed?.ok || !at || reset?.problem) return;
    setSaving(true);
    try {
      const result = await save.mutateAsync({
        id: account.id,
        date,
        balance: typed.actual,
        note,
        mode: asks ? mode : 'auto',
        expectedLedger: at.ledger,
      });
      const words = resetText({ ...result, adjustment: result.transaction }, account, money);
      const undo = async () => {
        try {
          await undoReset.mutateAsync({
            id: account.id,
            transactionId: result.transaction?.id ?? null,
            openingChange: result.openingChange,
            openingBalance: result.openingBalance,
            start: result.start,
          });
          toast.success(`${account.name} is as it was`);
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'Could not undo');
        }
      };
      toast.success(`${account.name} updated`, {
        description: words,
        // Time to read what was recorded.
        duration: 8000,
        action: { label: 'Undo', onClick: () => void undo() },
      });
      onOpenChange(false);
    } catch (err) {
      setSaving(false);
      if (err instanceof ApiError && err.field === 'expectedLedger') {
        setNotice(err.message);
        void query.refetch();
      } else if (err instanceof ApiError && (err.field === 'balance' || err.field === 'note')) {
        setErrors({ [err.field]: err.message });
      } else if (err instanceof ApiError && err.field === 'date') {
        // Locked meanwhile: the refreshed preview names the month.
        setNotice(err.message);
        void query.refetch();
      } else toast.error(err instanceof Error ? err.message : 'Could not save the balance');
    }
  }

  return (
    <Dialog open={open} dirty={dirty && !saving} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {title}: {account.name}
          </DialogTitle>
          <DialogDescription>
            {asValue
              ? 'Set what it is worth now. The change is a change of value: not income or spending.'
              : 'Set the real balance when the app’s is wrong.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="value-balance">{isCard ? 'Outstanding' : 'Balance'}</Label>
              <Input
                id="value-balance"
                inputMode="decimal"
                autoComplete="off"
                value={balance}
                aria-invalid={Boolean(errors.balance)}
                onChange={(e) => {
                  setBalance(e.target.value);
                  setErrors((x) => ({ ...x, balance: undefined }));
                }}
              />
              <FieldError>{errors.balance}</FieldError>
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="value-date">On</Label>
              <Input
                id="value-date"
                type="date"
                value={date}
                min={account.openingDate}
                max={todayLocal()}
                aria-invalid={Boolean(dateError)}
                onChange={(e) => setDate(e.target.value)}
              />
              <FieldError>{dateError}</FieldError>
            </div>
          </div>

          {prefill?.fileEnds && date === prefill.date ? (
            <p className="text-footnote text-muted-foreground" data-testid="value-file-ends">
              Payments after {shortDate(prefill.fileEnds)} aren’t on this file, so the balance
              leaves out what the bank has since then. They come with the next statement.
            </p>
          ) : null}
          {asks && changes && typed?.ok && typed.actual !== at?.expected ? (
            <PartChoice
              mode={mode}
              onChange={setMode}
              sheet={at ? sheetText(at, typed.actual, account, money) : null}
            />
          ) : null}

          {/* Offline there is no figure: the line below says why. */}
          {dateError || (block && !at) ? null : (
            <div className="space-y-2 rounded-xl bg-muted px-4 py-3 text-subhead">
              {at ? (
                <Preview account={account} at={at} reset={reset} changes={changes} />
              ) : query.isError ? (
                <div className="flex items-center justify-between gap-3">
                  <p role="alert">{query.error.message}</p>
                  <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
                    Retry
                  </Button>
                </div>
              ) : (
                <p className="text-muted-foreground">Reading the app’s balance…</p>
              )}
            </div>
          )}
          {notice ? (
            <p role="alert" className="text-subhead text-destructive">
              {notice}
            </p>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="value-note">Reason</Label>
            <Textarea
              id="value-note"
              value={note}
              maxLength={500}
              rows={2}
              placeholder={asValue ? 'e.g. PF statement, March' : 'e.g. Checked in the bank app'}
              aria-invalid={Boolean(errors.note)}
              onChange={(e) => {
                setNote(e.target.value);
                setErrors((x) => ({ ...x, note: undefined }));
              }}
            />
            <FieldError>{errors.note}</FieldError>
          </div>
          <SyncFirst block={block} needs={asValue ? 'Updating a value' : 'Resetting a balance'} />
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={saving || !at || Boolean(reset?.problem) || block !== null}
          >
            {saving ? 'Saving…' : title}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const CHOICES: { mode: ResetMode; label: string; detail: string }[] = [
  {
    mode: 'opening',
    label: 'Correct the starting balance',
    detail: 'It was off when the account was added. Not spending or income.',
  },
  {
    mode: 'auto',
    label: 'Record as unaccounted',
    detail: 'Money spent or received since then that isn’t in the app.',
  },
];

/** The question for an account that was never checked: which part the difference is. */
function PartChoice({
  mode,
  onChange,
  sheet,
}: {
  mode: ResetMode;
  onChange: (mode: ResetMode) => void;
  /** Why it is asked, for an account whose start is the cash sheet's figure. */
  sheet: string | null;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">What is the difference?</legend>
      {sheet ? (
        <p className="mb-2 text-subhead" data-testid="value-sheet">
          {sheet}
        </p>
      ) : null}
      <div className="divide-y rounded-xl border border-input bg-card">
        {CHOICES.map((c) => (
          <label
            key={c.mode}
            className="flex min-h-11 cursor-pointer items-start gap-3 px-3 py-2.5 has-focus-visible:rounded-xl has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
          >
            <input
              type="radio"
              name="reset-part"
              checked={mode === c.mode}
              onChange={() => onChange(c.mode)}
              className="mt-0.5 size-5 shrink-0 cursor-pointer accent-primary outline-none"
            />
            <span className="min-w-0">
              <span className="block text-subhead font-medium">{c.label}</span>
              <span className="block text-footnote text-muted-foreground">
                {sheet && c.mode === 'opening'
                  ? 'The cash sheet’s figure was off. Not spending or income.'
                  : c.detail}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** In the text's own colour: the primary one is too light on the muted panel. */
const LINK = 'relative font-medium text-foreground underline underline-offset-4 tap-target';

/** The app's figure on the date, then what saving records, in words. */
function Preview({
  account,
  at,
  reset,
  changes,
}: {
  account: AccountWithBalance;
  at: AccountBalanceAt;
  reset: BalanceReset | null;
  changes: boolean;
}) {
  const money = useMoney();
  const { label, minor } = cardAmount(account.type === 'credit_card', at.ledger);
  const months = useMonths();
  const unclosed = reset?.adjustment ? firstOpenMonth(account, at, months.data ?? []) : null;
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-muted-foreground">In the app on {shortDate(at.date)}</span>
        <span className="tabular-nums">
          {label ? `${label} ` : ''}
          {money(minor, account.currency)}
        </span>
      </div>
      <div aria-live="polite" className="space-y-2">
        {reset?.problem ? (
          <div className="space-y-2" data-testid="value-problem">
            <p className="text-destructive">{reset.problem.message}</p>
            <p>
              <Link to={`/months/${reset.problem.month}`} replace className={LINK}>
                Open {monthLabel(reset.problem.month)}
              </Link>
            </p>
          </div>
        ) : (
          <p className="font-medium" data-testid="value-preview">
            {reset ? resetText(reset, account, money) : 'Type the real balance to compare.'}
          </p>
        )}
        {reset && !reset.problem && (reset.start || reset.openingChange !== 0) ? (
          <p className="text-footnote text-muted-foreground" data-testid="value-start">
            {reset.start
              ? sheetStartText(reset.start)
              : startText(reset.openingChange, account, money)}
          </p>
        ) : null}
        {changes && at.month === 'imported' && reset && !reset.start ? (
          <ImportedNote account={account} at={at} openingChange={reset.openingChange} />
        ) : null}
        {unclosed ? (
          <p className="text-footnote text-muted-foreground" data-testid="value-unclosed">
            {monthLabel(unclosed)} isn’t closed yet. If part of this is from then,{' '}
            <Link to={closeHref(unclosed)} replace className={LINK}>
              close {monthLabel(unclosed)}
            </Link>{' '}
            first: recorded now, all of it counts in {monthLabel(monthOf(at.date))}, and that part
            again if you record it at the close.
          </p>
        ) : null}
      </div>
      {at.laterCount > 0 ? (
        <p className="text-footnote text-muted-foreground">
          {at.laterCount === 1
            ? '1 later transaction stays on top.'
            : `${at.laterCount} later transactions stay on top.`}
        </p>
      ) : null}
    </>
  );
}

/**
 * A date in an imported month: its recorded closing balance never changes, so say when the
 * corrected ledger will differ from it (the next month opens from the recorded one).
 */
function ImportedNote({
  account,
  at,
  openingChange,
}: {
  account: AccountWithBalance;
  at: AccountBalanceAt;
  openingChange: number;
}) {
  const money = useMoney();
  const month = monthOf(at.date);
  const next = addMonths(month, 1);
  // The next month's anchor is this month's recorded balance, when it has one.
  const { data } = useAccountBalance(account.id, `${next}-01`);
  if (data?.anchor?.month !== month) return null;
  const off = data.startOffset + openingChange;
  if (off === 0) return null;
  const shown = (balance: number) => {
    const { label, minor } = cardAmount(account.type === 'credit_card', balance);
    return `${label ? `${label} ` : ''}${money(minor, account.currency)}`;
  };
  return (
    <p className="text-footnote text-muted-foreground" data-testid="value-imported">
      {monthLabel(month)} was closed at {shown(data.anchor.balance)}; this makes it{' '}
      {shown(data.anchor.balance + off)}. {monthLabel(next)} opens from the closed figure, so the
      difference shows there as a gap.{' '}
      <Link to={`/months/${month}`} replace className={LINK}>
        Open {monthLabel(month)}
      </Link>
    </p>
  );
}
