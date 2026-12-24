import {
  lastDayOfMonth,
  type CoveredGap,
  type LiveMonthDetail,
  type TallyAccountRow,
} from '@mm/core';
import { clsx } from 'clsx';
import { CheckIcon, FileSpreadsheetIcon } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { InstitutionLogo } from '@/components/institution-logo';
import { FieldError } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  useAccounts,
  useCategories,
  useSaveSnapshots,
  useTransactions,
  type AccountWithBalance,
} from '@/data';
import { accountDetail } from '@/lib/accounts';
import { shortDate } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import {
  actualFromInput,
  balanceRows,
  balanceText,
  closeHref,
  differenceText,
  importHref,
  inputFromActual,
  isCardRow,
  lastEntryText,
  shownBalance,
} from '@/lib/month-close';
import { scrollToSection } from '@/lib/month-close-view';
import { useRowSave } from '@/lib/use-row-save';
import { CoveredGapNote } from './covered-gap';
import { CloseSectionShell } from './section-shell';

/**
 * Balances (UX_PLAN U14.2): one question per account, "does it match?". Matches saves the
 * expected balance at once; a typed one saves on Enter or when the field is left, with the
 * difference shown while typing; All remaining match saves every row still without a balance. An
 * Owed balance has no statement (SPEC §6.4, v0.63): it is filled from the app, with its last entry,
 * and Change enters another figure.
 */
export function BalanceSection({ detail }: { detail: LiveMonthDetail }) {
  const save = useSaveSnapshots(detail.month);
  const accounts = useAccounts();
  const byId = new Map((accounts.data ?? []).map((a) => [a.id, a]));
  const rows = balanceRows(detail.tally.accounts);
  const remaining = rows.filter((r) => r.actual === null);

  async function allMatch() {
    const n = remaining.length;
    try {
      await save.mutateAsync({
        balances: remaining.map((r) => ({ accountId: r.accountId, balance: r.expected })),
      });
      toast.success(n === 1 ? '1 balance matches' : `${n} balances match`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save the balances');
    }
  }

  return (
    <CloseSectionShell
      section="balances"
      title="Balances"
      description={`Each account's balance on ${shortDate(lastDayOfMonth(detail.month))}, from your bank app or statement.${
        rows.some((r) => r.type === 'lent') ? ' What people owe you is filled in from the app.' : ''
      }`}
      action={
        remaining.length > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void allMatch()}
            disabled={save.isPending}
          >
            All remaining match
          </Button>
        ) : null
      }
    >
      {rows.length === 0 ? (
        <p className="px-4 py-3 text-subhead text-muted-foreground">
          No account was open at the month's end.
        </p>
      ) : (
        <ul
          role="list"
          className="divide-y overflow-hidden rounded-2xl bg-card pointer-fine:border"
        >
          {rows.map((r) => (
            <BalanceRow
              key={r.accountId}
              row={r}
              account={byId.get(r.accountId)}
              month={detail.month}
              covered={detail.coveredGaps?.find((g) => g.accountId === r.accountId)}
            />
          ))}
        </ul>
      )}
    </CloseSectionShell>
  );
}

function BalanceRow({
  row,
  account,
  month,
  covered,
}: {
  row: TallyAccountRow;
  account: AccountWithBalance | undefined;
  month: string;
  /** The later entry that already holds the row's gap (SPEC v0.58). */
  covered: CoveredGap | undefined;
}) {
  const money = useMoney();
  const saveSnapshots = useSaveSnapshots(month);
  const { saving, error, setError, run } = useRowSave((balance: number) =>
    saveSnapshots.mutateAsync({ balances: [{ accountId: row.accountId, balance }] }),
  );
  // A draft is local to its row: a save of another row (a new detail) never resets it.
  const [draft, setDraft] = useState<string | null>(null);
  const rowRef = useRef<HTMLLIElement>(null);
  const inputId = useId();
  const card = isCardRow(row);
  const editing = row.actual === null || draft !== null;
  const text = draft ?? '';
  const typed = text.trim() ? actualFromInput(row, text) : null;
  const owed = row.type === 'lent';
  const detailLine = account && !owed ? accountDetail(account) : '';
  const shown = (balance: number) => money(shownBalance(row, balance), row.currency);

  async function commit(balance: number, focusNext = false) {
    if (balance === row.actual) {
      setDraft(null);
      return;
    }
    // Enter moves on to the next balance still to enter.
    const next = focusNext ? nextInput(rowRef.current) : null;
    if (await run(balance)) {
      setDraft(null);
      next?.focus();
    }
  }

  function commitTyped(focusNext: boolean) {
    if (!text.trim()) {
      if (row.actual !== null) setDraft(null);
      return;
    }
    if (!typed?.ok) {
      setError(typed?.error ?? '');
      return;
    }
    void commit(typed.actual, focusNext);
  }

  return (
    <li ref={rowRef} data-testid="balance-row" className="space-y-2 px-4 py-3">
      <div className="flex min-h-11 items-center gap-3">
        <InstitutionLogo
          account={{ type: row.type, institution: account?.institution ?? null, name: row.name }}
          size={32}
        />
        <div className="min-w-0 flex-1">
          {editing ? (
            <label htmlFor={inputId} className="block truncate font-medium">
              {row.name}
            </label>
          ) : (
            <p className="truncate font-medium">{row.name}</p>
          )}
          {owed ? (
            <LastEntry balanceId={row.accountId} month={month} />
          ) : detailLine ? (
            <p className="truncate text-subhead text-muted-foreground">{detailLine}</p>
          ) : null}
        </div>
        {editing ? (
          <p className="shrink-0 text-right text-subhead text-muted-foreground">
            {card ? 'Expected outstanding' : 'Expected'}{' '}
            <span className="whitespace-nowrap text-foreground tabular-nums">
              {shown(row.expected)}
            </span>
          </p>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setDraft(inputFromActual(row, row.actual!))}
          >
            Change<span className="sr-only"> {row.name}</span>
          </Button>
        )}
      </div>

      {editing ? (
        <>
          <form
            className="flex gap-2"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              commitTyped(true);
            }}
          >
            <Input
              id={inputId}
              data-balance-input
              inputMode="decimal"
              enterKeyHint="next"
              autoComplete="off"
              placeholder={card ? 'Outstanding' : 'Actual balance'}
              value={text}
              aria-invalid={Boolean(error)}
              onChange={(e) => {
                setDraft(e.target.value);
                setError('');
              }}
              onBlur={(e) => {
                // Matches (or anything else in the row) takes over from the typed value.
                if (rowRef.current?.contains(e.relatedTarget as Node | null)) return;
                commitTyped(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && row.actual !== null) setDraft(null);
              }}
            />
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => void commit(row.expected)}
            >
              Matches
            </Button>
          </form>
          <p aria-live="polite" className="text-subhead">
            {saving ? (
              <span className="text-muted-foreground">Saving…</span>
            ) : typed?.ok ? (
              <Difference text={differenceText(row, typed.actual, money)} />
            ) : null}
          </p>
          <FieldError>{error}</FieldError>
        </>
      ) : row.unaccounted === 0 ? (
        <p className="flex items-center gap-1.5 text-subhead">
          <CheckIcon aria-hidden className="size-4 text-income-strong" />
          {row.filled ? 'From the app' : 'Matched'}
          <span className="ml-auto tabular-nums">{balanceText(row, row.actual!, money)}</span>
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-subhead">
            <Link
              to={closeHref(month, 'gaps')}
              replace
              preventScrollReset
              onClick={() => scrollToSection('gaps')}
              className="relative text-destructive underline-offset-4 tap-target hover:underline"
            >
              {differenceText(row, row.actual!, money)} · see Gaps
            </Link>
            <span className="text-muted-foreground">
              {card ? 'Outstanding' : 'Actual'}{' '}
              <span className="text-foreground tabular-nums">{shown(row.actual!)}</span>, expected{' '}
              <span className="tabular-nums">{shown(row.expected)}</span>
            </span>
          </div>
          {covered ? <CoveredGapNote month={month} row={row} covered={covered} /> : null}
        </>
      )}
      {/* An offer, never a reminder; a balance that matches needs none. */}
      {(row.type === 'bank' || row.type === 'credit_card') && row.unaccounted !== 0 ? (
        <Link
          to={importHref(month, row.accountId)}
          // The link is part of the row, so leaving the field for it didn't save what was typed.
          onClick={() => (editing ? commitTyped(false) : undefined)}
          className="relative inline-flex items-center gap-1.5 text-subhead text-primary tap-target underline-offset-4 hover:underline"
        >
          <FileSpreadsheetIcon aria-hidden className="size-4" />
          Import statement<span className="sr-only"> for {row.name}</span>
        </Link>
      ) : null}
    </li>
  );
}

/** An Owed balance's last entry in or before the month: a month's rent not taken yet is noticed. */
function LastEntry({ balanceId, month }: { balanceId: string; month: string }) {
  const money = useMoney();
  const accounts = useAccounts();
  const categories = useCategories();
  const latest = useTransactions({ accountId: balanceId, to: lastDayOfMonth(month), limit: 1 });
  return (
    <p data-testid="last-entry" className="truncate text-subhead text-muted-foreground">
      {latest.data && accounts.data && categories.data
        ? lastEntryText(
            latest.data[0],
            { balanceId, month },
            { accounts: accounts.data, categories: categories.data },
            money,
          )
        : latest.isLoadingError
          ? null
          : '…'}
    </p>
  );
}

function Difference({ text }: { text: string }) {
  const matches = text === 'Matches';
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1',
        matches ? 'text-income-strong' : 'text-muted-foreground',
      )}
    >
      {matches ? <CheckIcon aria-hidden className="size-4" /> : null}
      {matches ? 'Matches' : `Difference: ${text}`}
    </span>
  );
}

/** The next balance input after this row's, to move on to after Enter. */
function nextInput(row: HTMLElement | null): HTMLInputElement | null {
  if (!row) return null;
  const all = [...document.querySelectorAll<HTMLInputElement>('[data-balance-input]')];
  const own = row.querySelector('[data-balance-input]');
  const i = own ? all.indexOf(own as HTMLInputElement) : -1;
  return i >= 0 ? (all[i + 1] ?? null) : null;
}
