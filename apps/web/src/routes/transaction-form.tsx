import {
  applyRate,
  categoryKindsFor,
  decimalToScaled,
  DIVIDEND_ID,
  formatQuantity,
  isTradeType,
  parseQuantity,
  foreignSide,
  impliedRate,
  isValidDate,
  monthOf,
  parseAmount,
  scaledToDecimal,
  toDecimalString,
  todayLocal,
  TXN_TYPES,
  type Category,
  type MessageEventIn,
  type SourceMessage,
  type TransactionCreate,
  type InstrumentWithFolios,
  type Transaction,
  type TxnType,
} from '@mm/core';
import { HandCoinsIcon, CreditCardIcon, Trash2Icon, UndoIcon, WalletIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { InboxDraft } from '@mm/parsers';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { AccountOptions } from '@/components/account-options';
import { LabelPicker } from '@/components/label-picker';
import { LockedMonthBanner } from '@/components/month-lock';
import { LargeTitleHeader } from '@/components/page-header';
import { EmptyState, ErrorState, FieldError, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import { Input, Label, NativeSelect } from '@/components/ui/input';
import { Badge } from '@/components/ui/misc';
import {
  ApiError,
  getLastAccountId,
  setLastAccountId,
  useAccounts,
  useCategories,
  useConfirmInbox,
  useCreateTransaction,
  useDeleteTransaction,
  useFxRate,
  useInstruments,
  useLockedMonths,
  useSetTransactionLabels,
  useSettings,
  useTransaction,
  useTransactions,
  useUpdateTransaction,
  type AccountWithBalance,
} from '@/data';
import { categoriesForPicker } from '@/lib/categories';
import { ACCOUNT_TYPE_LABEL, COMMON_CURRENCIES, TXN_TYPE_LABEL } from '@/lib/labels';
import { shortcutPrefill, type ShortcutKind } from '@/lib/shortcuts';
import { eventTime, formatDateTime, monthLabel } from '@/lib/dates';
import { cn } from '@/lib/utils';

/**
 * Opened from the Inbox (Phase 9b) with router state: the item's messages, its draft and the SMS
 * text. Saving confirms the messages into the new transaction.
 */
export interface InboxFormState {
  inbox: {
    messageIds: string[];
    draft: InboxDraft;
    text: string;
    /** What the app proposed, for the decision log (U2); sent with `editorOpened: true`. */
    event?: MessageEventIn;
  };
}

function inboxState(state: unknown): InboxFormState['inbox'] | undefined {
  const inbox = (state as Partial<InboxFormState> | null)?.inbox;
  return inbox && Array.isArray(inbox.messageIds) && inbox.draft ? inbox : undefined;
}

/** Add (/add) or edit (/transactions/:id) a transaction (PLAN 1.20). */
export function TransactionFormPage() {
  const { id } = useParams();
  const inbox = inboxState(useLocation().state);
  const existing = useTransaction(id);
  const accounts = useAccounts();
  const categories = useCategories();
  // Recently used categories come from the latest transactions, across months.
  const recent = useTransactions({ limit: 50 });
  const instruments = useInstruments();

  const title = id ? 'Edit transaction' : inbox ? 'Review message' : 'Add transaction';
  const queries = [accounts, categories, ...(id ? [existing] : [])];
  const failed = queries.find((q) => q.isLoadingError);

  if (failed) {
    return (
      <div>
        <LargeTitleHeader title={title} back="/" />
        <ErrorState error={failed.error} onRetry={() => queries.forEach((q) => q.refetch())} />
      </div>
    );
  }
  if (queries.some((q) => q.isPending)) {
    return (
      <div>
        <LargeTitleHeader title={title} back="/" />
        <LoadingList rows={5} />
      </div>
    );
  }
  if (!id && !(accounts.data ?? []).some((a) => a.status === 'active')) {
    return (
      <div>
        <LargeTitleHeader title={title} />
        <EmptyState
          icon={<WalletIcon className="size-6" />}
          title="Add an account first"
          action={
            <Button asChild>
              <Link to="/accounts?new=1">Add account</Link>
            </Button>
          }
        >
          Transactions are recorded against an account, such as a bank account or a credit card.
        </EmptyState>
      </div>
    );
  }
  return (
    <TransactionForm
      key={existing.data?.id ?? inbox?.messageIds.join() ?? 'new'}
      title={title}
      existing={existing.data}
      sourceMessages={existing.data?.sourceMessages ?? []}
      inbox={id ? undefined : inbox}
      accounts={accounts.data ?? []}
      categories={categories.data ?? []}
      instruments={instruments.data ?? []}
      recentCategoryIds={(recent.data ?? []).map((t) => t.categoryId)}
    />
  );
}

interface FormState {
  type: TxnType;
  accountId: string;
  counterAccountId: string;
  amount: string;
  /** Cross-currency transfers: the amount received, in the destination's currency. */
  counterAmount: string;
  categoryId: string | null;
  date: string;
  merchant: string;
  note: string;
  /** "Paid in another currency" (expenses, income, refunds). */
  paidOther: boolean;
  originalCurrency: string;
  originalAmount: string;
  /**
   * `estimate`: the account amount follows the original amount × the day's rate.
   * `actual`: the owner entered what was actually charged.
   */
  amountMode: 'estimate' | 'actual';
  /**
   * The rate the owner entered to value the foreign side in the base currency ("1 AED = x INR"),
   * for the currency in `baseRateFor`. Empty: the transaction's own rate, else the current one.
   */
  baseRate: string;
  baseRateFor: string;
  /** The rate input is open (the owner chose "Change"). */
  editRate: boolean;
  labelIds: string[];
  /** Investments and redemptions: the folio, the quantity (text) and the charges (text). */
  folioId: string;
  quantity: string;
  charges: string;
  /** A dividend's instrument (optional). */
  instrumentId: string;
}

type Errors = Partial<Record<keyof FormState, string>>;

function TransactionForm({
  title,
  existing,
  sourceMessages,
  inbox,
  accounts,
  categories,
  instruments,
  recentCategoryIds,
}: {
  title: string;
  existing: Transaction | undefined;
  /** The bank messages it was confirmed from or merged with (U2). */
  sourceMessages: SourceMessage[];
  inbox?: InboxFormState['inbox'];
  accounts: AccountWithBalance[];
  categories: Category[];
  instruments: InstrumentWithFolios[];
  recentCategoryIds: (string | null)[];
}) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const create = useCreateTransaction();
  const confirmInbox = useConfirmInbox();
  const update = useUpdateTransaction();
  const remove = useDeleteTransaction();
  const setLabels = useSetTransactionLabels();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  // A hidden-balance ledger (the history import's "Imported expenses") is never a default or a
  // choice for new entries.
  const active = accounts.filter((a) => a.status === 'active' && !a.hideBalance);
  const [form, setForm] = useState<FormState>(() =>
    inbox ? draftState(inbox.draft, active) : initialState(existing, active, params, accounts),
  );
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  // Accounts you can pick: active ones, plus the current ones when editing (even if closed since).
  const pickable = (currentId: string | undefined) =>
    accounts.filter((a) => (a.status === 'active' && !a.hideBalance) || a.id === currentId);
  const fromOptions = pickable(existing?.accountId);
  const from = accounts.find((a) => a.id === form.accountId);
  const toOptions = pickable(existing?.counterAccountId ?? undefined).filter(
    (a) => a.id !== form.accountId,
  );
  const currency = from?.currency ?? 'INR';
  const isTransfer = form.type === 'transfer';
  const to = isTransfer ? accounts.find((a) => a.id === form.counterAccountId) : undefined;
  const crossCurrency = Boolean(to && to.currency !== currency);
  const isTrade = isTradeType(form.type);
  const isBuy = form.type === 'investment';
  const paidOther = !isTransfer && !isTrade && form.paidOther && form.originalCurrency !== currency;
  // Investments and redemptions (SPEC §6.6, v0.12): the chosen folio and its instrument.
  const folioChoice = instruments
    .flatMap((i) => i.folios.map((f) => ({ instrument: i, folio: f })))
    .find((x) => x.folio.id === form.folioId);
  const unitWord = folioChoice?.instrument.type === 'equity' ? 'shares' : 'units';
  // A dividend can name the instrument that paid it.
  const dividendCategory = categories.find((c) => c.id === form.categoryId);
  const isDividend =
    form.type === 'income' &&
    (dividendCategory?.id === DIVIDEND_ID || dividendCategory?.parentId === DIVIDEND_ID);

  // A foreign spend: estimate the account amount from the original amount and the current rate.
  const fxRate = useFxRate(form.originalCurrency, currency, paidOther);
  const originalParsed = paidOther ? parseAmount(form.originalAmount, form.originalCurrency) : null;
  const estimate =
    originalParsed?.ok && fxRate.data
      ? toDecimalString(
          applyRate(originalParsed.minor, form.originalCurrency, currency, fxRate.data.rateScaled),
          currency,
        )
      : undefined;
  const estimating = paidOther && form.amountMode === 'estimate';
  const amountValue = estimating ? (estimate ?? form.amount) : form.amount;

  // A cross-currency transfer: the rate obtained, from the amounts sent and received.
  const sentParsed = parseAmount(amountValue, currency);
  const receivedParsed = crossCurrency && to ? parseAmount(form.counterAmount, to.currency) : null;
  const obtained =
    sentParsed.ok && receivedParsed?.ok && to
      ? impliedRate(sentParsed.minor, currency, receivedParsed.minor, to.currency)
      : undefined;

  // The rate that values the foreign side in the base currency (SPEC §6.3): the one entered here,
  // else the transaction's own (when editing, same foreign currency), else the current rate if
  // it's at most 7 days old. Without any of these the owner enters it.
  const { data: settings } = useSettings();
  const base = settings?.baseCurrency ?? 'INR';
  const rateCurrency = foreignSide(currency, isTransfer ? (to?.currency ?? null) : null, base);
  const current = useFxRate(rateCurrency, base, rateCurrency !== null);
  const existingCounterCurrency =
    accounts.find((a) => a.id === existing?.counterAccountId)?.currency ?? null;
  const storedRate =
    existing?.baseRate != null &&
    foreignSide(existing.currency, existingCounterCurrency, base) === rateCurrency
      ? existing.baseRate
      : null;
  const freshRate = current.data?.fresh ? current.data : undefined;
  const rateNeeded =
    rateCurrency !== null && storedRate === null && !freshRate && !current.isLoading;
  const rateOpen =
    rateCurrency !== null &&
    (rateNeeded ||
      Boolean(errors.baseRate) ||
      (form.editRate && form.baseRateFor === rateCurrency));
  const typedRate =
    rateOpen && form.baseRateFor === rateCurrency && form.baseRate.trim() !== ''
      ? parseRate(form.baseRate)
      : null;
  const shownRate = storedRate ?? freshRate?.rateScaled ?? null;

  function changeRate(value: string) {
    setForm((f) => ({ ...f, baseRate: value, baseRateFor: rateCurrency ?? '', editRate: true }));
    setErrors((e) => ({ ...e, baseRate: undefined }));
  }

  function changeType(type: TxnType) {
    setErrors({});
    setForm((f) => {
      const next = { ...f, type };
      if (type === 'transfer') {
        const fromAcc = accounts.find((a) => a.id === f.accountId);
        if (!f.counterAccountId) next.counterAccountId = defaultCounter(f.accountId, fromAcc);
      } else {
        const cat = categories.find((c) => c.id === f.categoryId);
        if (cat && !categoryKindsFor(type).includes(cat.kind)) next.categoryId = null;
      }
      return next;
    });
  }

  function changeFrom(accountId: string) {
    setForm((f) => {
      const fromAcc = accounts.find((a) => a.id === accountId);
      const counter = accounts.find((a) => a.id === f.counterAccountId);
      const keepCounter = counter && counter.id !== accountId;
      return {
        ...f,
        accountId,
        counterAccountId: keepCounter
          ? f.counterAccountId
          : f.type === 'transfer'
            ? defaultCounter(accountId, fromAcc)
            : '',
        // A foreign spend can't be in the account's own currency.
        originalCurrency:
          f.originalCurrency === fromAcc?.currency
            ? otherCurrency(fromAcc.currency)
            : f.originalCurrency,
      };
    });
    setErrors((e) => ({ ...e, accountId: undefined, counterAccountId: undefined }));
  }

  /** The usual destination: another account in the same currency, else any other account. */
  function defaultCounter(accountId: string, fromAcc: AccountWithBalance | undefined): string {
    const others = active.filter((a) => a.id !== accountId);
    return (others.find((a) => a.currency === fromAcc?.currency) ?? others[0])?.id ?? '';
  }

  function togglePaidOther() {
    setForm((f) => ({
      ...f,
      paidOther: !f.paidOther,
      originalCurrency:
        f.originalCurrency && f.originalCurrency !== currency
          ? f.originalCurrency
          : otherCurrency(currency),
      amountMode: f.paidOther ? 'actual' : 'estimate',
    }));
    setErrors((e) => ({ ...e, originalAmount: undefined, originalCurrency: undefined }));
  }

  /** Typing the account amount of a foreign spend records what was actually charged. */
  function changeAmount(value: string) {
    setForm((f) => ({ ...f, amount: value, amountMode: 'actual' }));
    setErrors((e) => ({ ...e, amount: undefined }));
  }

  function applyShortcut(kind: ShortcutKind) {
    const result = shortcutPrefill(kind, accounts, getLastAccountId());
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    const { accountId, counterAccountId, amount } = result.prefill;
    const acc = accounts.find((a) => a.id === accountId);
    setErrors({});
    setForm((f) => ({
      ...f,
      type: 'transfer',
      accountId,
      counterAccountId,
      categoryId: null,
      amount: amount !== undefined && acc ? toDecimalString(amount, acc.currency) : f.amount,
    }));
  }

  // In a locked month (SPEC §6.4) an existing transaction is read-only until it's unlocked.
  const isLocked = useLockedMonths();
  const locked = Boolean(existing && isLocked(existing.date));
  // ?returnTo= (e.g. back to the Close Month wizard after adding a forgotten transaction).
  const returnTo = params.get('returnTo');

  function goBack() {
    if (inbox) navigate('/inbox', { replace: true });
    else if (returnTo?.startsWith('/')) navigate(returnTo, { replace: true });
    else if (window.history.state?.idx > 0) navigate(-1);
    else navigate('/');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: Errors = {};
    const parsed = parseAmount(amountValue, currency);
    if (!parsed.ok) {
      next.amount =
        estimating && !amountValue
          ? fxRate.isError
            ? 'No exchange rate available: enter the amount charged'
            : 'Enter the amount paid, or the amount charged'
          : parsed.error;
    }
    if (!form.accountId) next.accountId = 'Choose an account';
    if (isTransfer && !form.counterAccountId)
      next.counterAccountId = 'Choose the account the money goes to';
    if (crossCurrency && receivedParsed && !receivedParsed.ok) {
      next.counterAmount = receivedParsed.error;
    }
    if (paidOther && originalParsed && !originalParsed.ok) {
      next.originalAmount = originalParsed.error;
    }
    if (typedRate && !typedRate.ok) next.baseRate = typedRate.error;
    else if (rateNeeded && !typedRate) {
      next.baseRate = `Enter how much 1 ${rateCurrency} is in ${base}`;
    }
    if (!isTransfer && !isTrade && !form.categoryId) next.categoryId = 'Choose a category';
    let quantity: number | null = null;
    let charges: number | null = null;
    if (isTrade) {
      if (!form.folioId) next.folioId = 'Choose the holding';
      if (form.quantity.trim() !== '') {
        const q = parseQuantity(form.quantity);
        if (q.ok) quantity = q.quantity;
        else next.quantity = q.error;
      } else if (!isBuy) {
        next.quantity = 'Enter the quantity sold';
      } else if (folioChoice?.instrument.type === 'equity') {
        next.quantity = 'Enter the number of shares';
      }
      if (form.charges.trim() !== '') {
        const c = parseAmount(form.charges, currency);
        if (c.ok) charges = c.minor;
        else next.charges = c.error;
      }
    }
    if (!form.date) next.date = 'Choose a date';
    setErrors(next);
    if (Object.keys(next).length > 0 || !parsed.ok) return;

    const body = {
      type: form.type,
      date: form.date,
      accountId: form.accountId,
      counterAccountId: isTransfer ? form.counterAccountId : null,
      amount: parsed.minor,
      counterAmount: crossCurrency && receivedParsed?.ok ? receivedParsed.minor : null,
      originalAmount: paidOther && originalParsed?.ok ? originalParsed.minor : null,
      originalCurrency: paidOther ? form.originalCurrency : null,
      amountIsEstimate: estimating,
      // Omitted: the server keeps the transaction's own rate, else uses the current one.
      ...(typedRate?.ok ? { baseRate: typedRate.scaled } : {}),
      categoryId: isTransfer || isTrade ? null : form.categoryId,
      merchant: isTransfer || isTrade ? null : form.merchant,
      folioId: isTrade ? form.folioId : null,
      quantity: isTrade ? quantity : null,
      charges: isTrade ? charges : null,
      instrumentId: isDividend && form.instrumentId ? form.instrumentId : null,
      note: form.note,
      labelIds: form.labelIds,
    };
    try {
      if (existing) await update.mutateAsync({ id: existing.id, ...body });
      else if (inbox) {
        // The time, place and reference come from the message (v0.27).
        const d = inbox.draft;
        const transaction: TransactionCreate = {
          ...body,
          refNo: d.refNo,
          occurredAt: d.occurredAt,
          utcOffset: d.utcOffset,
          latitude: d.latitude,
          longitude: d.longitude,
        };
        await confirmInbox.mutateAsync({
          messageIds: inbox.messageIds,
          transaction,
          ...(inbox.event ? { event: { ...inbox.event, editorOpened: true } } : {}),
        });
      } else await create.mutateAsync(body);
      // Remember the account for next time (but not Lent or a card as a transfer source).
      if (!isTransfer || (from && from.type !== 'lent' && from.type !== 'credit_card')) {
        setLastAccountId(form.accountId);
      }
      toast.success(existing ? 'Saved' : inbox ? 'Confirmed' : 'Added');
      goBack();
    } catch (err) {
      if (err instanceof ApiError && err.field && err.field in form) {
        setErrors({ [err.field]: err.message });
      } else {
        toast.error(err instanceof Error ? err.message : 'Could not save');
      }
    }
  }

  async function doDelete() {
    if (!existing) return;
    try {
      await remove.mutateAsync(existing.id);
      toast.success('Deleted');
      setConfirmDelete(false);
      goBack();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete');
    }
  }

  const saving = create.isPending || update.isPending || confirmInbox.isPending;
  // The event's time, from the message or the saved transaction.
  const occurredAt = inbox ? inbox.draft.occurredAt : (existing?.occurredAt ?? null);
  const utcOffset = inbox ? inbox.draft.utcOffset : (existing?.utcOffset ?? null);

  /** In a locked month labels save at once: they never change totals (SPEC v0.9). */
  async function saveLockedLabels(labelIds: string[]) {
    if (!existing) return;
    const previous = form.labelIds;
    set('labelIds', labelIds);
    try {
      await setLabels.mutateAsync({ id: existing.id, labelIds });
      toast.success('Labels saved');
    } catch (err) {
      set('labelIds', previous);
      toast.error(err instanceof Error ? err.message : 'Could not save the labels');
    }
  }

  return (
    <div>
      <LargeTitleHeader
        title={title}
        back="/"
        actions={
          existing && !locked ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Delete transaction"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2Icon className="size-5 text-destructive" />
            </Button>
          ) : null
        }
      />

      {locked && existing ? <LockedMonthBanner month={monthOf(existing.date)} /> : null}
      {existing && sourceMessages.length > 0 ? <FromMessage messages={sourceMessages} /> : null}
      {inbox ? (
        <blockquote
          data-testid="inbox-text"
          className="mb-4 rounded-lg border bg-muted/50 p-3 text-sm whitespace-pre-wrap text-muted-foreground"
        >
          {inbox.text}
        </blockquote>
      ) : null}
      <form onSubmit={submit} className="space-y-5" noValidate>
        <fieldset disabled={locked} className="contents">
          {/* Type */}
          <div
            role="radiogroup"
            aria-label="Type"
            className="grid grid-cols-3 gap-1 rounded-xl bg-secondary p-1"
          >
            {TXN_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={form.type === t}
                onClick={() => changeType(t)}
                className={cn(
                  'h-10 cursor-pointer rounded-lg text-sm font-medium text-muted-foreground',
                  form.type === t && 'bg-card text-foreground shadow-sm',
                )}
              >
                {TXN_TYPE_LABEL[t]}
              </button>
            ))}
          </div>

          {/* Shortcuts: card payments and lending are transfers (SPEC §6.2). */}
          {existing || inbox ? null : (
            <div className="flex gap-2 overflow-x-auto pb-1">
              <Chip onClick={() => applyShortcut('card')}>
                <CreditCardIcon className="size-4" /> Pay card bill
              </Chip>
              <Chip onClick={() => applyShortcut('lend')}>
                <HandCoinsIcon className="size-4" /> Lend
              </Chip>
              <Chip onClick={() => applyShortcut('repay')}>
                <UndoIcon className="size-4" /> Get repaid
              </Chip>
            </div>
          )}

          {/* Amount */}
          <div className="space-y-1.5">
            <Label htmlFor="amount">Amount</Label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-medium text-muted-foreground">
                {currency}
              </span>
              <Input
                id="amount"
                inputMode="decimal"
                autoComplete="off"
                autoFocus={!existing}
                placeholder="0"
                className="h-14 pl-14 text-2xl font-semibold tabular-nums"
                value={amountValue}
                aria-invalid={Boolean(errors.amount)}
                aria-describedby="amount-error"
                onChange={(e) => changeAmount(e.target.value)}
              />
            </div>
            <FieldError id="amount-error">{errors.amount}</FieldError>
            {isTransfer || isTrade ? null : (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Chip selected={paidOther} onClick={togglePaidOther}>
                  Paid in another currency
                </Chip>
                {paidOther ? (
                  <span className="text-xs text-muted-foreground" data-testid="amount-mode">
                    {estimating ? (
                      <>
                        <Badge>Estimated</Badge>{' '}
                        {fxRate.data
                          ? `at 1 ${form.originalCurrency} = ${scaledToDecimal(fxRate.data.rateScaled, 4)} ${currency}`
                          : fxRate.isPending
                            ? 'Getting the rate…'
                            : 'No exchange rate available'}
                      </>
                    ) : (
                      <>
                        <Badge>Actual</Badge> amount charged
                        {estimate ? (
                          <button
                            type="button"
                            className="ml-2 cursor-pointer text-primary underline-offset-2 hover:underline"
                            onClick={() => setForm((f) => ({ ...f, amountMode: 'estimate' }))}
                          >
                            Use estimate
                          </button>
                        ) : null}
                      </>
                    )}
                    {estimating && estimate ? (
                      <button
                        type="button"
                        className="ml-2 cursor-pointer text-primary underline-offset-2 hover:underline"
                        onClick={() =>
                          setForm((f) => ({ ...f, amount: estimate, amountMode: 'actual' }))
                        }
                      >
                        Mark as actual
                      </button>
                    ) : null}
                  </span>
                ) : null}
              </div>
            )}
          </div>

          {/* A spend in another currency: what the merchant charged (SPEC §6.3). */}
          {paidOther ? (
            <div className="grid grid-cols-[7rem_1fr] gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="original-currency">Paid in</Label>
                <NativeSelect
                  id="original-currency"
                  value={form.originalCurrency}
                  aria-invalid={Boolean(errors.originalCurrency)}
                  onChange={(e) => set('originalCurrency', e.target.value)}
                >
                  {currencyOptions(currency, form.originalCurrency).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </NativeSelect>
                <FieldError>{errors.originalCurrency}</FieldError>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="original-amount">Amount paid</Label>
                <Input
                  id="original-amount"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  className="tabular-nums"
                  value={form.originalAmount}
                  aria-invalid={Boolean(errors.originalAmount)}
                  onChange={(e) => set('originalAmount', e.target.value)}
                />
                <FieldError>{errors.originalAmount}</FieldError>
              </div>
            </div>
          ) : null}

          {/* Category (not for transfers, investments or redemptions) */}
          {isTransfer || isTrade ? null : (
            <CategoryPicker
              type={form.type}
              categories={categories}
              recentCategoryIds={recentCategoryIds}
              value={form.categoryId}
              onChange={(id) => set('categoryId', id)}
              error={errors.categoryId}
            />
          )}

          {/* A dividend: the instrument that paid it (optional). */}
          {isDividend ? (
            <div className="space-y-1.5">
              <Label htmlFor="instrument">
                Paid by <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <NativeSelect
                id="instrument"
                value={form.instrumentId}
                aria-invalid={Boolean(errors.instrumentId)}
                onChange={(e) => set('instrumentId', e.target.value)}
              >
                <option value="">No instrument</option>
                {instruments
                  .filter((i) => i.archivedAt === null || i.id === existing?.instrumentId)
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
              </NativeSelect>
              <FieldError>{errors.instrumentId}</FieldError>
            </div>
          ) : null}

          {/* An investment or redemption: the holding, the quantity and the charges. */}
          {isTrade ? (
            <TradeFields
              isBuy={isBuy}
              instruments={instruments}
              currentFolioId={existing?.folioId ?? null}
              form={form}
              errors={errors}
              set={set}
              currency={currency}
              unitWord={unitWord}
              pendingAllowed={isBuy && folioChoice?.instrument.type === 'mf'}
              held={folioChoice ? folioChoice.folio.quantity : null}
            />
          ) : null}

          {/* Accounts */}
          <div className={cn('grid gap-4', isTransfer && 'sm:grid-cols-2')}>
            <div className="space-y-1.5">
              <Label htmlFor="account">
                {isTransfer ? 'From' : isBuy ? 'Paid from' : isTrade ? 'Received in' : 'Account'}
              </Label>
              <NativeSelect
                id="account"
                value={form.accountId}
                aria-invalid={Boolean(errors.accountId)}
                onChange={(e) => changeFrom(e.target.value)}
              >
                <option value="" disabled>
                  Choose an account
                </option>
                <AccountOptions accounts={fromOptions} label={accountOptionLabel} />
              </NativeSelect>
              <FieldError>{errors.accountId}</FieldError>
            </div>
            {isTransfer ? (
              <div className="space-y-1.5">
                <Label htmlFor="counter">To</Label>
                <NativeSelect
                  id="counter"
                  value={form.counterAccountId}
                  aria-invalid={Boolean(errors.counterAccountId)}
                  onChange={(e) => set('counterAccountId', e.target.value)}
                >
                  <option value="" disabled>
                    {toOptions.length ? 'Choose an account' : 'No other account'}
                  </option>
                  <AccountOptions accounts={toOptions} label={accountOptionLabel} />
                </NativeSelect>
                <FieldError>{errors.counterAccountId}</FieldError>
                <p className="text-xs text-muted-foreground">
                  Transfers move money between your own accounts and never count as spending.
                </p>
              </div>
            ) : null}
          </div>

          {/* Cross-currency transfer: the amount that arrived, and the rate obtained. */}
          {crossCurrency && to ? (
            <div className="space-y-1.5">
              <Label htmlFor="counter-amount">Received</Label>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-medium text-muted-foreground">
                  {to.currency}
                </span>
                <Input
                  id="counter-amount"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0"
                  className="h-12 pl-14 text-lg font-semibold tabular-nums"
                  value={form.counterAmount}
                  aria-invalid={Boolean(errors.counterAmount)}
                  onChange={(e) => set('counterAmount', e.target.value)}
                />
              </div>
              <FieldError>{errors.counterAmount}</FieldError>
              <p className="text-xs text-muted-foreground" data-testid="implied-rate">
                {obtained !== undefined
                  ? `Rate obtained: 1 ${currency} = ${scaledToDecimal(obtained, 4)} ${to.currency}`
                  : `Enter what arrived in ${to.name}.`}
              </p>
            </div>
          ) : null}

          {/* The rate that values the foreign side in the base currency. */}
          {rateCurrency === null ? null : rateOpen ? (
            <div className="space-y-1.5">
              <Label htmlFor="base-rate">
                1 {rateCurrency} in {base}
              </Label>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-medium text-muted-foreground">
                  {base}
                </span>
                <Input
                  id="base-rate"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={current.data ? scaledToDecimal(current.data.rateScaled, 4) : '0'}
                  className="pl-14 tabular-nums"
                  value={form.baseRateFor === rateCurrency ? form.baseRate : ''}
                  aria-invalid={Boolean(errors.baseRate)}
                  aria-describedby="base-rate-hint"
                  onChange={(e) => changeRate(e.target.value)}
                />
              </div>
              <FieldError>{errors.baseRate}</FieldError>
              <p id="base-rate-hint" className="text-xs text-muted-foreground">
                {current.data && !current.data.fresh
                  ? `The last rate, ${scaledToDecimal(current.data.rateScaled, 4)} on ${current.data.rateDate}, is over 7 days old.`
                  : shownRate !== null
                    ? `Leave empty to use ${scaledToDecimal(shownRate, 4)}.`
                    : 'No exchange rate is available right now.'}
              </p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground" data-testid="base-rate">
              {shownRate === null
                ? 'Getting the exchange rate…'
                : `In ${base} at 1 ${rateCurrency} = ${scaledToDecimal(shownRate, 4)} ${base}${
                    storedRate !== null
                      ? ' (saved with this transaction)'
                      : freshRate
                        ? ` (rate of ${freshRate.rateDate})`
                        : ''
                  }`}
              {shownRate === null ? null : (
                <button
                  type="button"
                  className="ml-2 min-h-11 cursor-pointer text-primary underline-offset-2 hover:underline"
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      editRate: true,
                      baseRateFor: rateCurrency,
                      baseRate: '',
                    }))
                  }
                >
                  Change rate
                </button>
              )}
            </p>
          )}

          {/* Date and optional details */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="date">Date</Label>
              <Input
                id="date"
                type="date"
                value={form.date}
                aria-invalid={Boolean(errors.date)}
                onChange={(e) => set('date', e.target.value)}
              />
              <FieldError>{errors.date}</FieldError>
              {occurredAt ? (
                <p className="text-sm text-muted-foreground" data-testid="event-time">
                  at {eventTime(occurredAt, utcOffset)}
                </p>
              ) : null}
              {!locked && isLocked(form.date) ? (
                <p className="text-sm text-muted-foreground">
                  {monthLabel(monthOf(form.date))} is locked: unlock it to save this.
                </p>
              ) : null}
            </div>
            {isTransfer || isTrade ? null : (
              <div className="space-y-1.5">
                <Label htmlFor="merchant">
                  {form.type === 'income' ? 'From (payer)' : 'Merchant'}{' '}
                  <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <Input
                  id="merchant"
                  autoComplete="off"
                  value={form.merchant}
                  onChange={(e) => set('merchant', e.target.value)}
                  maxLength={100}
                />
                <FieldError>{errors.merchant}</FieldError>
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="note">
              Note <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id="note"
              autoComplete="off"
              value={form.note}
              onChange={(e) => set('note', e.target.value)}
              maxLength={500}
            />
            <FieldError>{errors.note}</FieldError>
          </div>
        </fieldset>

        {/* Outside the locked fieldset: labels can change in a locked month. */}
        <LabelPicker
          value={form.labelIds}
          onChange={(ids) => (locked ? void saveLockedLabels(ids) : set('labelIds', ids))}
          disabled={saving || setLabels.isPending}
        />

        <fieldset disabled={locked} className="contents">
          {/* Save: sticky, within thumb reach above the tab bar (R21). */}
          <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 bg-background/95 px-4 py-2 backdrop-blur md:bottom-0 md:mx-0 md:px-0">
            <Button type="submit" size="lg" className="w-full" disabled={saving || locked}>
              {locked
                ? 'Locked'
                : saving
                  ? 'Saving…'
                  : existing
                    ? 'Save changes'
                    : inbox
                      ? 'Confirm'
                      : `Add ${SUBMIT_NOUN[form.type]}`}
            </Button>
          </div>
        </fieldset>
      </form>

      <Confirm
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this transaction?"
        description="It will be removed from your balances and reports."
        confirmLabel="Delete"
        destructive
        pending={remove.isPending}
        onConfirm={doDelete}
      />
    </div>
  );
}

/** A currency other than the account's, for a foreign spend: USD unless the account is in USD. */
function otherCurrency(accountCurrency: string): string {
  return (
    COMMON_CURRENCIES.find((c) => c !== accountCurrency && c !== 'INR' && c !== 'AED') ?? 'USD'
  );
}

/** Choices for "Paid in": common currencies except the account's own, plus the current value. */
function currencyOptions(accountCurrency: string, current: string): string[] {
  const list = COMMON_CURRENCIES.filter((c) => c !== accountCurrency);
  return current && !list.includes(current) && current !== accountCurrency
    ? [current, ...list]
    : list;
}

const CHANNEL_LABEL: Record<SourceMessage['channel'], string> = {
  paste: 'Pasted',
  shortcut: 'iPhone Shortcut',
  mac: 'Mac sweep',
};

/** The bank messages a transaction came from, collapsed (U2; U7 restyles it). */
function FromMessage({ messages }: { messages: SourceMessage[] }) {
  return (
    <details className="mb-4 rounded-lg border bg-muted/50" data-testid="from-message">
      <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">
        From message{messages.length > 1 ? `s (${messages.length})` : ''}
      </summary>
      <div className="divide-y border-t">
        {messages.map((m) => (
          <div key={m.id} className="space-y-1 p-3">
            <p className="text-sm whitespace-pre-wrap text-muted-foreground">{m.body}</p>
            <p className="text-xs text-muted-foreground">
              {[m.sender, CHANNEL_LABEL[m.channel], formatDateTime(m.receivedAt)]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        ))}
      </div>
    </details>
  );
}

/** The form filled from an Inbox item's draft; what the draft lacks keeps the usual default. */
function draftState(d: InboxDraft, active: AccountWithBalance[]): FormState {
  const blank = initialState(undefined, active, new URLSearchParams(), active);
  const account = active.find((a) => a.id === d.accountId);
  const currency = account?.currency ?? d.currency;
  const foreign = d.originalAmount !== null && d.originalCurrency !== null;
  return {
    ...blank,
    type: d.type,
    // Unmatched: the owner picks the account (no silent default).
    accountId: account?.id ?? '',
    counterAccountId: d.counterAccountId ?? '',
    amount: d.amount !== null ? toDecimalString(d.amount, currency) : '',
    categoryId: d.categoryId,
    date: d.date,
    merchant: d.merchant ?? '',
    note: d.note ?? '',
    paidOther: foreign,
    originalCurrency: foreign ? d.originalCurrency! : blank.originalCurrency,
    originalAmount: foreign ? toDecimalString(d.originalAmount!, d.originalCurrency!) : '',
    amountMode: foreign && d.amount === null ? 'estimate' : 'actual',
    folioId: d.folioId ?? '',
    quantity: d.quantity !== null ? formatQuantity(d.quantity) : '',
  };
}

function initialState(
  existing: Transaction | undefined,
  active: AccountWithBalance[],
  params: URLSearchParams,
  accounts: AccountWithBalance[],
): FormState {
  if (existing) {
    const counterCurrency = accounts.find((a) => a.id === existing.counterAccountId)?.currency;
    return {
      type: existing.type,
      accountId: existing.accountId,
      counterAccountId: existing.counterAccountId ?? '',
      amount: toDecimalString(existing.amount, existing.currency),
      counterAmount:
        counterCurrency && counterCurrency !== existing.currency && existing.counterAmount !== null
          ? toDecimalString(existing.counterAmount, counterCurrency)
          : '',
      categoryId: existing.categoryId,
      date: existing.date,
      merchant: existing.merchant ?? '',
      note: existing.note ?? '',
      paidOther: existing.originalCurrency !== null,
      originalCurrency: existing.originalCurrency ?? otherCurrency(existing.currency),
      originalAmount:
        existing.originalAmount !== null && existing.originalCurrency
          ? toDecimalString(existing.originalAmount, existing.originalCurrency)
          : '',
      amountMode: existing.amountIsEstimate ? 'estimate' : 'actual',
      baseRate: '',
      baseRateFor: '',
      editRate: false,
      labelIds: existing.labels.map((l) => l.id),
      folioId: existing.folioId ?? '',
      quantity: existing.quantity !== null ? formatQuantity(existing.quantity) : '',
      charges:
        existing.charges !== null ? toDecimalString(existing.charges, existing.currency) : '',
      instrumentId: existing.instrumentId ?? '',
    };
  }
  // ?accountId= and ?date= prefill (e.g. "Add a forgotten transaction" from the Close Month wizard).
  const last = params.get('accountId') ?? getLastAccountId();
  const defaultAccount =
    active.find((a) => a.id === last) ?? active.find((a) => a.type !== 'lent') ?? active[0];
  const dateParam = params.get('date');
  const typeParam = params.get('type');
  const type = (TXN_TYPES as readonly string[]).includes(typeParam ?? '')
    ? (typeParam as TxnType)
    : 'expense';
  return {
    type,
    accountId: defaultAccount?.id ?? '',
    counterAccountId: '',
    amount: '',
    counterAmount: '',
    // ?categoryId=, ?folioId= and ?instrumentId= prefill (Invest, Redeem and Record dividend
    // from an instrument's page, Phase 7.7).
    categoryId: params.get('categoryId'),
    date: dateParam && isValidDate(dateParam) ? dateParam : todayLocal(),
    merchant: '',
    note: '',
    paidOther: false,
    originalCurrency: otherCurrency(defaultAccount?.currency ?? 'INR'),
    originalAmount: '',
    amountMode: 'actual',
    baseRate: '',
    baseRateFor: '',
    editRate: false,
    labelIds: [],
    folioId: params.get('folioId') ?? '',
    quantity: '',
    charges: '',
    instrumentId: params.get('instrumentId') ?? '',
  };
}

/** The submit button's noun per type ("Add investment"). */
const SUBMIT_NOUN: Record<TxnType, string> = {
  expense: 'expense',
  income: 'income',
  transfer: 'transfer',
  refund: 'refund',
  investment: 'investment',
  redemption: 'redemption',
};

/**
 * The holding of an investment or redemption (folios grouped by instrument, with what each holds
 * now), the quantity, and the charges included in the amount (SPEC §6.6, v0.12).
 */
function TradeFields({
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
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="folio">Holding</Label>
        <NativeSelect
          id="folio"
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
          <p className="text-xs text-muted-foreground" data-testid="held">
            Held now: {formatQuantity(held)} {unitWord}
          </p>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="quantity">
            {unitWord === 'shares' ? 'Shares' : 'Units'}
            {pendingAllowed ? (
              <span className="font-normal text-muted-foreground"> (if allotted)</span>
            ) : null}
          </Label>
          <Input
            id="quantity"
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
          <Label htmlFor="charges">
            Charges <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id="charges"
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
      <p className="text-xs text-muted-foreground">
        {isBuy
          ? `The amount is what left the account, charges included (${currency}). It isn't spending.`
          : `The amount is what arrived, after charges (${currency}). It isn't income.`}
      </p>
    </div>
  );
}

/** A rate typed by the owner, "1 foreign = x base", as a scaled integer. */
function parseRate(text: string): { ok: true; scaled: number } | { ok: false; error: string } {
  try {
    const scaled = decimalToScaled(text.replace(/,/g, ''));
    return scaled > 0 ? { ok: true, scaled } : { ok: false, error: 'Enter a rate above 0' };
  } catch {
    return { ok: false, error: 'Enter a number, e.g. 23.28' };
  }
}

function accountOptionLabel(a: AccountWithBalance): string {
  const parts = [a.name];
  if (a.last4) parts.push(`·· ${a.last4}`);
  parts.push(`(${a.status === 'closed' ? 'closed' : ACCOUNT_TYPE_LABEL[a.type]}, ${a.currency})`);
  return parts.join(' ');
}

function Chip({
  selected = false,
  className,
  ...props
}: React.ComponentProps<'button'> & { selected?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        'inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border bg-card px-3.5 text-sm whitespace-nowrap hover:bg-accent',
        selected && 'border-primary bg-primary text-primary-foreground hover:bg-primary/90',
        className,
      )}
      {...props}
    />
  );
}

/**
 * Category grid: recently used first, then top-level categories; picking a category that has
 * sub-categories shows them in a second row to refine the choice.
 */
function CategoryPicker({
  type,
  categories,
  recentCategoryIds,
  value,
  onChange,
  error,
}: {
  type: TxnType;
  categories: Category[];
  recentCategoryIds: (string | null)[];
  value: string | null;
  onChange: (id: string) => void;
  error?: string | undefined;
}) {
  const { recent, groups } = useMemo(
    () => categoriesForPicker(categories, type, recentCategoryIds),
    [categories, type, recentCategoryIds],
  );
  const selected = categories.find((c) => c.id === value);
  const selectedParentId = selected?.parentId ?? selected?.id;
  const openGroup = groups.find((g) => g.parent.id === selectedParentId);
  const label = (c: Category) => {
    const parent = c.parentId ? categories.find((p) => p.id === c.parentId) : undefined;
    return parent ? `${parent.name} › ${c.name}` : c.name;
  };
  // An archived category on an existing transaction still shows as selected.
  const selectedHidden =
    selected && !groups.some((g) => g.parent.id === selected.id || g.children.includes(selected));

  return (
    <fieldset className="space-y-2">
      <legend className="mb-1.5 text-sm font-medium">Category</legend>
      {recent.length > 0 || selectedHidden ? (
        <div className="flex flex-wrap gap-2">
          {selectedHidden && selected ? (
            <Chip selected onClick={() => onChange(selected.id)}>
              {label(selected)}
            </Chip>
          ) : null}
          {recent.map((c) => (
            <Chip key={c.id} selected={c.id === value} onClick={() => onChange(c.id)}>
              {label(c)}
            </Chip>
          ))}
        </div>
      ) : null}
      {recent.length > 0 ? (
        <p className="pt-1 text-xs text-muted-foreground">All categories</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {groups.map(({ parent }) => (
          <Chip
            key={parent.id}
            selected={parent.id === selectedParentId}
            onClick={() => onChange(parent.id)}
          >
            {parent.name}
          </Chip>
        ))}
      </div>
      {openGroup && openGroup.children.length > 0 ? (
        <div className="rounded-xl bg-secondary/60 p-2">
          <p className="mb-2 px-1 text-xs text-muted-foreground">
            {openGroup.parent.name}: pick a sub-category (optional)
          </p>
          <div className="flex flex-wrap gap-2">
            {openGroup.children.map((c) => (
              <Chip key={c.id} selected={c.id === value} onClick={() => onChange(c.id)}>
                {c.name}
              </Chip>
            ))}
          </div>
        </div>
      ) : null}
      <FieldError>{error}</FieldError>
    </fieldset>
  );
}
