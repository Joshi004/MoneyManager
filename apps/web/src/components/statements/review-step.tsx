import type { Category } from '@mm/core';
import {
  ledgerWindow,
  linesWindow,
  type ParsedStatement,
  type StatementDraft,
} from '@mm/parsers/statements';
import { clsx } from 'clsx';
import { CircleCheckIcon, TriangleAlertIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { CategorySheet } from '@/components/inbox/category-sheet';
import { PaneLeaveGuard } from '@/components/pane-leave-guard';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { SyncFirst } from '@/components/sync-first';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import { Card } from '@/components/ui/misc';
import {
  useOnline,
  useStatementRequests,
  useStatementReview,
  type StatementReviewData,
} from '@/data';
import { useMoney } from '@/lib/format';
import { modKey } from '@/lib/hotkeys';
import { useKeyboardOpen } from '@/lib/keyboard-open';
import { useLayout } from '@/lib/layout';
import {
  NO_CHOICES,
  actionsOf,
  addLabel,
  addTicked,
  buildReview,
  doneText,
  hasOpenChoices,
  newSession,
  nothingToAdd,
  tickedTotals,
  undoAdd,
  viewReview,
  withoutCategory,
  type AddSession,
  type Choices,
  type Decision,
  type Review,
  type ReviewView,
} from '@/lib/statements';
import { useSyncFirst, type SyncBlock } from '@/lib/sync-first';
import { BalanceCard } from './balance-card';
import { OtherAccountSheet, RowSheet } from './row-sheet';
import { AddRow, AppOnlyRow, CheckRow, ClosedRow, MatchedRow } from './rows';
import { QuietSection, ReviewSection } from './section';
import { SummaryCard } from './summary-card';
import { useReviewKeys } from './use-review-keys';

interface StepProps {
  statement: ParsedStatement;
  fileHash: string;
  accountId: string;
  /** "Change account", when the file doesn't say which one. */
  onChangeAccount: (() => void) | null;
  onAnotherFile: () => void;
  /** The month whose close opened the page, for its closing balance. */
  month: string | null;
}

/** Reads what the statement is compared with, then shows the review (SPEC §6.8). */
export function ReviewStep(props: StepProps) {
  const { statement, accountId, onAnotherFile } = props;
  const { data, error, fetching, retry, refresh } = useStatementReview(
    accountId,
    statement,
    (months) => ({
      ledger: ledgerWindow(statement, months),
      lines: linesWindow(statement),
    }),
  );
  const review = useMemo(
    () => (data ? buildReview(statement, accountId, data) : null),
    [data, statement, accountId],
  );

  if (error) return <ErrorState error={error} onRetry={retry} />;
  if (!data) return <LoadingList rows={6} />;
  const another = (
    <Button variant="outline" onClick={onAnotherFile}>
      Choose another file
    </Button>
  );
  if (!review)
    return <EmptyState title="This account isn’t in the app any more" action={another} />;
  if (data.tooMany)
    return (
      <EmptyState title="Choose a shorter period" action={another}>
        The app has more transactions around these dates than can be compared at once. Download the
        statement in two parts.
      </EmptyState>
    );
  if (review.account.status === 'closed')
    return (
      <EmptyState title={`${review.account.name} is closed`} action={another}>
        Nothing can be added to a closed account.{' '}
        <Link to={`/accounts/${accountId}`} className="text-primary underline underline-offset-4">
          Open the account
        </Link>{' '}
        if it should be open.
      </EmptyState>
    );
  return <ReviewPage {...props} review={review} fetching={fetching} refresh={refresh} />;
}

type Notice = { tone: 'error' | 'info'; text: string; key: string | null };
type Sheet = { kind: 'row' | 'account' | 'category'; keys: readonly string[] };

function ReviewPage({
  review,
  fetching,
  refresh,
  statement,
  fileHash,
  accountId,
  onChangeAccount,
  onAnotherFile,
  month,
}: StepProps & {
  review: Review;
  fetching: boolean;
  refresh: () => Promise<StatementReviewData>;
}) {
  const requests = useStatementRequests();
  const online = useOnline();
  const block = useSyncFirst();
  const keyboardOpen = useKeyboardOpen();
  const { layout } = useLayout();
  const desktop = layout === 'desktop';

  const [choices, setChoices] = useState<Choices>(NO_CHOICES);
  const [session, setSession] = useState<AddSession>(newSession);
  /** While adding: how many of how many. */
  const [adding, setAdding] = useState<{ before: number; total: number } | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [done, setDone] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const view = useMemo(() => viewReview(review, choices, session), [review, choices, session]);
  const busy = adding !== null || undoing;
  const canAdd = !busy && !done && !block && view.ticked.length > 0;

  const edit = (keys: readonly string[], patch: Partial<StatementDraft>) =>
    setChoices((c) => ({
      ...c,
      edits: {
        ...c.edits,
        ...Object.fromEntries(keys.map((k) => [k, { ...c.edits[k], ...patch }])),
      },
    }));
  const tick = (key: string, ticked: boolean) =>
    setChoices((c) => ({ ...c, unticked: { ...c.unticked, [key]: !ticked } }));
  const decide = (keys: readonly string[], decision: Decision | null) =>
    setChoices((c) => {
      const decisions = { ...c.decisions };
      for (const key of keys) {
        if (decision) decisions[key] = decision;
        else delete decisions[key];
      }
      return { ...c, decisions };
    });
  const openSheet = (kind: Sheet['kind'], keys: readonly string[]) => {
    setSheet({ kind, keys });
    setSheetOpen(true);
  };

  async function add() {
    if (!canAdd) return;
    const shown = actionsOf(review, view);
    setNotice(null);
    setAdding({ before: session.saved.length, total: shown.length });
    const result = await addTicked({
      shown,
      planAgain: (r) => actionsOf(r, viewReview(r, choices)),
      session,
      fileHash,
      api: {
        ...requests,
        refresh: async () => {
          const fresh = buildReview(statement, accountId, await refresh());
          if (!fresh) throw new Error('This account isn’t in the app any more.');
          return fresh;
        },
      },
      onProgress: setSession,
    });
    setAdding(null);
    if (result.status === 'done') {
      setDone(true);
      window.scrollTo({ top: 0 });
    } else if (result.status === 'changed') {
      setNotice({
        tone: 'info',
        text: 'Something changed in the app since you opened this. The rows are up to date now: check them and press Add again.',
        key: null,
      });
    } else {
      const saved = result.session.saved.length - session.saved.length;
      setNotice({
        tone: 'error',
        text: `${saved > 0 ? `${saved} of ${shown.length} saved` : 'Nothing was saved'}. ${sentence(result.message)} ${
          result.key
            ? 'Change or untick that row, then press Add again.'
            : saved > 0
              ? 'Press Add to continue with the rest.'
              : 'Press Add to try again.'
        }`,
        key: result.key,
      });
    }
    void requests.settle();
  }

  async function undo() {
    setNotice(null);
    setUndoing(true);
    try {
      const { kept } = await undoAdd(session, requests, setSession);
      // The review shows the rows as new again: only once the app's data says so.
      await requests.settle();
      setSession(newSession());
      setDone(false);
      toast(
        kept > 0
          ? `Undone, except ${kept === 1 ? 'a transaction' : `${kept} transactions`} you changed since`
          : 'Undone. Nothing from this statement is in the app now',
      );
    } catch (e) {
      void requests.settle();
      setNotice({
        tone: 'error',
        text: `Not everything could be undone. ${sentence(e instanceof Error ? e.message : 'Something went wrong')} Press Undo to try again.`,
        key: null,
      });
    } finally {
      setUndoing(false);
    }
  }

  useReviewKeys(desktop && !done, () => void add());

  const none = nothingToAdd(view, statement);
  // After the summary on a phone; at the top of the column beside the rows on the Mac.
  const balanceCard = (
    <BalanceCard
      review={review}
      view={view}
      settled={!busy && !fetching}
      open={done || none !== null}
      month={month}
    />
  );
  const showAdd = !done && !none;
  const addPanel = showAdd ? (
    <AddPanel
      review={review}
      view={view}
      adding={adding ? { done: session.saved.length - adding.before, total: adding.total } : null}
      block={block}
      disabled={!canAdd}
      notice={notice}
      onAdd={() => void add()}
    />
  ) : null;

  const main = (
    <div className="min-w-0 space-y-6">
      {done ? (
        <DoneCard
          session={session}
          left={view.toAdd.length + view.toCheck.length}
          undoing={undoing}
          online={online}
          notice={notice}
          accountId={accountId}
          onUndo={() => void undo()}
          onReview={() => setDone(false)}
          onAnotherFile={onAnotherFile}
        />
      ) : (
        <SummaryCard
          review={review}
          view={view}
          actions={
            <div className="flex shrink-0 flex-col items-end">
              <Button
                variant="ghost"
                size="sm"
                className="text-primary"
                disabled={busy}
                onClick={() => (hasOpenChoices(choices, view) ? setLeaving(true) : onAnotherFile())}
              >
                Another file
              </Button>
              {onChangeAccount ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-primary"
                  disabled={busy || session.saved.length > 0}
                  onClick={onChangeAccount}
                >
                  Change account
                </Button>
              ) : null}
            </div>
          }
        />
      )}
      {/* With nothing to add there is no Add to say it beside; the balance is still compared. */}
      {showAdd ? null : <SyncFirst block={block} needs="Comparing the balance" />}
      {desktop ? null : balanceCard}
      {done ? null : (
        <>
          {none && notice ? <NoticeBox notice={notice} /> : null}
          {none ? (
            <Card
              className="flex flex-col items-center gap-2 p-6 text-center"
              data-testid="statement-nothing"
            >
              <CircleCheckIcon aria-hidden className="size-8 text-income-strong" />
              <p className="text-headline font-semibold">{none.title}</p>
              {none.detail ? (
                <p className="max-w-prose text-subhead text-muted-foreground">{none.detail}</p>
              ) : null}
            </Card>
          ) : null}
          <Groups
            review={review}
            view={view}
            busy={busy}
            failedKey={notice?.key ?? null}
            onTick={tick}
            onDecide={decide}
            onSheet={openSheet}
          />
        </>
      )}
    </div>
  );

  const sheetRow = sheet
    ? [...view.toAdd, ...view.toCheck].find((v) => v.key === sheet.keys[0])
    : undefined;

  return (
    <>
      {desktop ? (
        <div className="grid grid-cols-[minmax(0,1fr)_22rem] items-start gap-8">
          {main}
          <aside aria-label="Statement totals" className="sticky top-4 space-y-4">
            {balanceCard}
            {addPanel ? <Card className="space-y-3 p-4">{addPanel}</Card> : null}
            {showAdd ? (
              <p className="px-1 text-footnote text-muted-foreground">
                J and K move, Space ticks, Enter opens a row, {modKey()} Enter adds.
              </p>
            ) : null}
          </aside>
        </div>
      ) : (
        <>
          {main}
          {addPanel ? (
            <div
              data-testid="add-bar"
              className={clsx(
                'sticky bottom-0 z-20 mt-6 space-y-2 border-t border-border/60 bg-background/90 pt-3 backdrop-blur-xl backdrop-saturate-150',
                layout === 'phone'
                  ? '-mx-4 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)]'
                  : '-mx-8 px-8 pb-3',
                keyboardOpen && 'hidden',
              )}
            >
              {addPanel}
            </div>
          ) : null}
        </>
      )}

      {sheet && sheetRow && sheet.kind === 'row' ? (
        <RowSheet
          v={sheetRow}
          review={review}
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          onEdit={(patch) => edit([sheetRow.key], patch)}
        />
      ) : null}
      {sheet && sheetRow && sheet.kind === 'account' ? (
        <OtherAccountSheet
          v={sheetRow}
          review={review}
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          onEdit={(patch) => edit([sheetRow.key], patch)}
        />
      ) : null}
      {sheet && sheetRow?.draft && sheet.kind === 'category' ? (
        <CategorySheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          type={sheetRow.draft.type}
          categories={review.categories as Category[]}
          value={sheet.keys.length === 1 ? sheetRow.draft.categoryId : null}
          onSelect={(categoryId) => edit(sheet.keys, { categoryId })}
        />
      ) : null}
      <Confirm
        open={leaving}
        onOpenChange={setLeaving}
        title="Discard your changes?"
        description="The categories, ticks and answers you gave for this statement will be lost. Nothing of it is saved before Add."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        destructive
        onConfirm={onAnotherFile}
      />
      {adding !== null || view.ticked.length > 0 || hasOpenChoices(choices, view) ? (
        <PaneLeaveGuard
          path="/statements"
          description={
            adding !== null
              ? 'The rows are still being added. Leaving now may leave some of them out.'
              : view.ticked.length === 0
                ? 'The categories, ticks and answers you gave for this statement will be lost.'
                : `${view.ticked.length === 1 ? 'The ticked row isn’t' : `The ${view.ticked.length} ticked rows aren’t`} in the app yet. You can import the statement again later.`
          }
        />
      ) : null}
    </>
  );
}

const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

/** The rows in their groups, and the actions that settle several at once. */
function Groups({
  review,
  view,
  busy,
  failedKey,
  onTick,
  onDecide,
  onSheet,
}: {
  review: Review;
  view: ReviewView;
  busy: boolean;
  failedKey: string | null;
  onTick: (key: string, ticked: boolean) => void;
  onDecide: (keys: readonly string[], decision: Decision | null) => void;
  onSheet: (kind: Sheet['kind'], keys: readonly string[]) => void;
}) {
  const { expense, income } = withoutCategory(view.toAdd);
  const estimates = view.toCheck.filter((v) => v.r.state === 'estimate' && !v.decision);
  const fix = (v: ReviewView['toAdd'][number] | ReviewView['toCheck'][number]) =>
    onSheet(
      v.missing[0] === 'category' ? 'category' : v.missing[0] === 'account' ? 'account' : 'row',
      [v.key],
    );
  /** One category for several rows; the kinds have their own categories. */
  const several = (keys: readonly string[], what: string) =>
    keys.length < 2 ? null : (
      <Button
        variant="ghost"
        size="sm"
        className="text-primary"
        disabled={busy}
        onClick={() => onSheet('category', keys)}
      >
        Set category for {keys.length}
        {what}…
      </Button>
    );
  const both = expense.length > 1 && income.length > 1;

  return (
    <>
      {view.toAdd.length > 0 ? (
        <ReviewSection
          title="To add"
          count={view.toAdd.length}
          testId="statement-to-add"
          action={
            <span className="flex flex-wrap">
              {several(expense, both ? ' expenses' : '')}
              {several(income, both ? ' income rows' : '')}
            </span>
          }
        >
          {view.toAdd.map((v) => (
            <AddRow
              key={v.key}
              v={v}
              review={review}
              busy={busy}
              failed={v.key === failedKey}
              onTick={(ticked) => onTick(v.key, ticked)}
              onOpen={() => onSheet('row', [v.key])}
              onFix={() => fix(v)}
            />
          ))}
        </ReviewSection>
      ) : null}
      {view.toCheck.length > 0 ? (
        <ReviewSection
          title="To check"
          count={view.toCheck.length}
          testId="statement-to-check"
          action={
            estimates.length > 1 ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-primary"
                disabled={busy}
                onClick={() =>
                  onDecide(
                    estimates.map((v) => v.key),
                    'correct',
                  )
                }
              >
                Use the bank’s amount for all {estimates.length}
              </Button>
            ) : null
          }
        >
          {view.toCheck.map((v) => (
            <CheckRow
              key={v.key}
              v={v}
              review={review}
              busy={busy}
              failed={v.key === failedKey}
              onDecide={(decision) => onDecide([v.key], decision)}
              onOpen={() => onSheet('row', [v.key])}
              onFix={() => fix(v)}
            />
          ))}
        </ReviewSection>
      ) : null}
      {view.appOnly.length > 0 ? (
        <ReviewSection
          title="In the app, not on the statement"
          count={view.appOnly.length}
          testId="statement-app-only-list"
          description="For your information. Open one to look at it or change it."
        >
          {view.appOnly.map((item) => (
            <AppOnlyRow key={item.transactionId} item={item} review={review} />
          ))}
        </ReviewSection>
      ) : null}
      {view.matched.length > 0 ? (
        <QuietSection
          title={`Already in the app (${view.matched.length})`}
          testId="statement-matched-list"
        >
          {() => view.matched.map((r) => <MatchedRow key={r.row.key} r={r} review={review} />)}
        </QuietSection>
      ) : null}
      {view.closed.length > 0 ? (
        <QuietSection
          title={`In closed months (${view.closed.length})`}
          testId="statement-closed-list"
        >
          {() => view.closed.map((r) => <ClosedRow key={r.row.key} r={r} review={review} />)}
        </QuietSection>
      ) : null}
    </>
  );
}

/** What Add records, and the button. In the bar at the bottom of a phone, beside the rows on the Mac. */
function AddPanel({
  review,
  view,
  adding,
  block,
  disabled,
  notice,
  onAdd,
}: {
  review: Review;
  view: ReviewView;
  adding: { done: number; total: number } | null;
  block: SyncBlock | null;
  disabled: boolean;
  notice: Notice | null;
  onAdd: () => void;
}) {
  const money = useMoney();
  const { currency } = review.account;
  const { out, received } = tickedTotals(view);
  const waiting = view.toAdd.filter((v) => v.missing.length > 0).length;
  const undecided = view.toCheck.filter((v) => !v.ticked).length;
  const open = [
    waiting > 0 ? `${waiting} ${waiting === 1 ? 'needs' : 'need'} a detail` : null,
    undecided > 0 ? `${undecided} to check` : null,
  ].filter(Boolean);
  return (
    <>
      {notice ? <NoticeBox notice={notice} /> : null}
      <SyncFirst block={block} needs="Adding" />
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-subhead">
        <span className="tabular-nums" data-testid="statement-totals">
          {out > 0 || received === 0 ? <span>Out {money(out, currency)}</span> : null}
          {received > 0 ? (
            <span className={clsx('text-income-strong', out > 0 && 'ml-3')}>
              In {money(received, currency)}
            </span>
          ) : null}
        </span>
        {open.length > 0 ? (
          <span className="text-muted-foreground">Left out: {open.join(', ')}</span>
        ) : null}
      </div>
      <Button size="lg" className="w-full" disabled={disabled} onClick={onAdd}>
        {adding
          ? `Adding ${adding.done} of ${adding.total}…`
          : view.ticked.length === 0
            ? 'Tick what to add'
            : addLabel(view.ticked)}
      </Button>
    </>
  );
}

function NoticeBox({ notice }: { notice: Notice }) {
  const error = notice.tone === 'error';
  return (
    <div
      role="alert"
      data-testid="statement-notice"
      className={clsx(
        'flex gap-2 rounded-xl border p-3 text-subhead',
        error
          ? 'border-destructive/30 bg-destructive/5'
          : 'border-warning-fill/40 bg-warning-fill/15',
      )}
    >
      <TriangleAlertIcon
        aria-hidden
        className={clsx('mt-0.5 size-4 shrink-0', error ? 'text-destructive' : 'text-warning')}
      />
      <p>{notice.text}</p>
    </div>
  );
}

function DoneCard({
  session,
  left,
  undoing,
  online,
  notice,
  accountId,
  onUndo,
  onReview,
  onAnotherFile,
}: {
  session: AddSession;
  /** Rows still to add or to check. */
  left: number;
  undoing: boolean;
  online: boolean;
  notice: Notice | null;
  accountId: string;
  onUndo: () => void;
  onReview: () => void;
  onAnotherFile: () => void;
}) {
  return (
    <Card className="flex flex-col items-center gap-4 p-6 text-center" data-testid="statement-done">
      <CircleCheckIcon aria-hidden className="size-10 text-income-strong" />
      <div className="space-y-1" role="status">
        <p className="text-title font-semibold">{doneText(session)}</p>
        {left > 0 ? (
          <p className="text-subhead text-muted-foreground">
            {left === 1 ? '1 row was' : `${left} rows were`} left out.
          </p>
        ) : null}
      </div>
      {notice ? <NoticeBox notice={notice} /> : null}
      <div className="flex w-full max-w-sm flex-col gap-2">
        {left > 0 ? (
          <Button size="lg" disabled={undoing} onClick={onReview}>
            Back to the rows left out
          </Button>
        ) : (
          <Button asChild size="lg">
            <Link to={`/accounts/${accountId}`}>Open the account</Link>
          </Button>
        )}
        <Button variant="outline" size="lg" disabled={undoing || !online} onClick={onUndo}>
          {undoing ? 'Undoing…' : 'Undo'}
        </Button>
        <Button
          variant="ghost"
          size="lg"
          className="text-primary"
          disabled={undoing}
          onClick={onAnotherFile}
        >
          Import another statement
        </Button>
      </div>
    </Card>
  );
}
