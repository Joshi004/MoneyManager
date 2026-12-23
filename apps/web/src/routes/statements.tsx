/**
 * Import statement (SPEC §6.8, Phase 11f): pick a bank or card statement, see each of its rows
 * against the app, add what is missing. The file is read on this device and never leaves it;
 * nothing is sent before Add. Full screen on a phone, like closing a month.
 *
 * `?accountId=` (from an account's page or a month's close) is only a hint: the file says which
 * account it is for. `?month=` (from a month's close) is the month whose closing balance is wanted.
 */
import { MONTH_RE, lastDayOfMonth } from '@mm/core';
import { matchStatementAccount, readStatement, STATEMENT_BYTES_MAX } from '@mm/parsers/statements';
import type { ParsedStatement } from '@mm/parsers/statements';
import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AccountCard } from '@/components/account-card';
import { LargeTitleHeader } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { PickStep } from '@/components/statements/pick-step';
import { ReviewStep } from '@/components/statements/review-step';
import { Button } from '@/components/ui/button';
import { GroupedList } from '@/components/ui/grouped-list';
import { useAccounts, useSettings } from '@/data';
import { monthName, shortDate } from '@/lib/dates';
import { useLayout } from '@/lib/layout';
import { closeHref } from '@/lib/month-close';
import { refusalOf, sha256Hex } from '@/lib/statements';

interface OpenedFile {
  /** Counts the files opened: the same one again starts a fresh review. */
  n: number;
  statement: ParsedStatement;
  hash: string;
}

export function StatementsPage() {
  const { layout } = useLayout();
  const [params] = useSearchParams();
  const wanted = params.get('month') ?? '';
  const month = MONTH_RE.test(wanted) ? wanted : null;
  const from = useAccounts().data?.find((a) => a.id === params.get('accountId'));
  const home = month ? closeHref(month, 'balances') : '/more';
  const [opened, setOpened] = useState<OpenedFile | null>(null);
  const [reading, setReading] = useState(false);
  const [refusal, setRefusal] = useState<ReturnType<typeof refusalOf> | null>(null);
  const count = useRef(0);

  async function open(file: File) {
    count.current += 1;
    const n = count.current;
    setReading(true);
    setRefusal(null);
    try {
      // One byte over the limit is enough for the reader to refuse it.
      const bytes = new Uint8Array(await file.slice(0, STATEMENT_BYTES_MAX + 1).arrayBuffer());
      const [statement, hash] = await Promise.all([readStatement(bytes), sha256Hex(bytes)]);
      if (n === count.current) setOpened({ n, statement, hash });
    } catch (e) {
      if (n === count.current) setRefusal(refusalOf(e));
    } finally {
      if (n === count.current) setReading(false);
    }
  }

  return (
    <div>
      <LargeTitleHeader
        title="Import statement"
        {...(layout === 'phone' ? { dismiss: home } : { back: home })}
      />
      {opened ? (
        <OpenedStatement
          key={opened.n}
          statement={opened.statement}
          hash={opened.hash}
          month={month}
          onAnotherFile={() => setOpened(null)}
        />
      ) : (
        <PickStep
          reading={reading}
          refusal={refusal}
          hint={
            month && from
              ? `For ${from.name}. A statement that includes ${shortDate(lastDayOfMonth(month))} also gives ${monthName(month)}’s closing balance.`
              : null
          }
          onFile={(file) => void open(file)}
        />
      )}
    </div>
  );
}

/** Finds the statement's account, or asks for it, then shows the review. */
function OpenedStatement({
  statement,
  hash,
  month,
  onAnotherFile,
}: {
  statement: ParsedStatement;
  hash: string;
  month: string | null;
  onAnotherFile: () => void;
}) {
  const [params] = useSearchParams();
  const accounts = useAccounts();
  const base = useSettings().data?.baseCurrency ?? 'INR';
  // Undefined: not asked yet. Null: the owner wants to choose again.
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);

  if (accounts.isPending) return <LoadingList rows={4} />;
  if (!accounts.data)
    return <ErrorState error={accounts.error} onRetry={() => accounts.refetch()} />;

  const list = accounts.data;
  const match = matchStatementAccount(statement, list);
  const candidates = list.filter((a) => match.candidates.includes(a.id));
  // The account it was opened from, unless its own digits say it's another one.
  const from = list.find((a) => a.id === params.get('accountId'));
  const hinted = candidates.find((a) => a.id === from?.id && !a.last4)?.id ?? null;
  const accountId = match.accountId ?? (chosen === undefined ? hinted : chosen);

  if (accountId) {
    const account = list.find((a) => a.id === accountId);
    return (
      <>
        {from && account && from.id !== accountId ? (
          <p role="status" className="mb-3 px-1 text-subhead text-muted-foreground">
            This statement is for {account.name}, not {from.name}.
          </p>
        ) : null}
        <ReviewStep
          key={accountId}
          statement={statement}
          fileHash={hash}
          accountId={accountId}
          onChangeAccount={
            match.accountId === null && candidates.length > 1 ? () => setChosen(null) : null
          }
          onAnotherFile={onAnotherFile}
          month={month}
        />
      </>
    );
  }

  const kind = statement.kind === 'card' ? 'credit card' : 'bank account';
  const another = (
    <Button variant="outline" onClick={onAnotherFile}>
      Choose another file
    </Button>
  );
  if (candidates.length === 0)
    return (
      <EmptyState title={`No ${kind} in ${statement.currency} for this statement`} action={another}>
        It ends in {statement.digits}.{' '}
        <Link to="/accounts?new=1" className="text-primary underline underline-offset-4">
          Add the account
        </Link>{' '}
        first, with those last 4 digits, then choose the file again.
      </EmptyState>
    );
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4" data-testid="statement-account">
      <div className="space-y-1 px-1">
        <h2 className="text-headline font-semibold">Which account is this statement for?</h2>
        <p className="text-subhead text-muted-foreground">
          It ends in {statement.digits}. Save these digits on the account to skip this question next
          time.
        </p>
      </div>
      <GroupedList>
        {candidates.map((a) => (
          <AccountCard key={a.id} account={a} base={base} onClick={() => setChosen(a.id)} />
        ))}
      </GroupedList>
      {another}
    </div>
  );
}
