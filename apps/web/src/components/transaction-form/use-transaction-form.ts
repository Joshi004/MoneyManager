import {
  applyRate,
  categoryKindsFor,
  changedInput,
  closestFirst,
  DIVIDEND_ID,
  duplicateWindow,
  evaluateAmount,
  foreignSide,
  impliedRate,
  isGone,
  isTradeType,
  isValidDate,
  monthOf,
  parseQuantity,
  possibleDuplicates,
  toDecimalString,
  type Category,
  type InboxDraft,
  type InstrumentWithFolios,
  type MessageEventIn,
  type SourceMessage,
  type Transaction,
  type TransactionCreate,
  type TxnType,
} from '@mm/core';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';
import {
  addAsNew,
  ApiError,
  getLastAccountId,
  setLastAccountId,
  useConfirmInbox,
  useCreateTransaction,
  useDeleteTransaction,
  useFindDuplicates,
  useFxRate,
  useLockedMonths,
  useOutboxStatus,
  useSetTransactionLabels,
  useSettings,
  useTransactions,
  useUpdateTransaction,
  type AccountWithBalance,
} from '@/data';
import { useConfirmedToast } from '@/components/inbox/use-inbox-actions';
import { useCountOpenPanel } from '@/lib/overlay-open';
import { parseRate } from '@/lib/rate-input';
import { shortcutPrefill, type ShortcutKind } from '@/lib/shortcuts';
import { hereText } from '@/lib/sync';
import {
  draftFromForm,
  draftState,
  editState,
  isForeign,
  lastAccountKind,
  newState,
  settleCurrency,
  withCurrency,
  type FormState,
} from '@/lib/transaction-form';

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
    /** The item's messages, shown under From message (UX_PLAN U8). */
    messages?: SourceMessage[];
  };
}

export type Errors = Partial<Record<keyof FormState, string>>;

export interface TransactionFormData {
  existing: Transaction | undefined;
  inbox?: InboxFormState['inbox'] | undefined;
  accounts: AccountWithBalance[];
  categories: Category[];
  instruments: InstrumentWithFolios[];
}

/** Saved: as before when the server has it, else where it is and what happens next. */
function savedToast(done: string, queued: boolean) {
  if (queued) toast(hereText('Saved'));
  else toast.success(done);
}

const lastFor = (type: TxnType) => getLastAccountId(lastAccountKind(type));

/**
 * The Add and Edit form's state and rules (UX_PLAN U7.3): what it starts from, what follows
 * from it (the currency, a foreign spend's estimate, a transfer's rate obtained, the rate that
 * values it in the base currency, a trade's holding, a dividend), and saving. The layout is in
 * transaction-form.tsx.
 */
export function useTransactionForm(
  { existing, inbox, accounts, categories, instruments }: TransactionFormData,
  { onDone }: { onDone: () => void },
) {
  const [params] = useSearchParams();
  const create = useCreateTransaction();
  const confirmInbox = useConfirmInbox();
  const confirmedToast = useConfirmedToast();
  const update = useUpdateTransaction();
  const remove = useDeleteTransaction();
  const setLabels = useSetTransactionLabels();
  const findDuplicates = useFindDuplicates();
  const [errors, setErrors] = useState<Errors>({});

  // A hidden-balance ledger (the history import's "Imported expenses") is never a default or a
  // choice for new entries.
  const active = accounts.filter((a) => a.status === 'active' && !a.hideBalance);
  const [form, setForm] = useState<FormState>(() =>
    existing
      ? editState(existing, accounts)
      : inbox
        ? draftState(inbox.draft, active, lastFor)
        : newState(active, params, lastFor),
  );
  // What "unsaved changes" compares with: the form as it opened, or as Save and add another left it.
  const [saved, setSaved] = useState(form);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  // The transaction as the form was filled from it. When it changes (a waiting entry is sent, an
  // edit on another device), an untouched form follows; one with changes keeps what was typed and
  // sends only that.
  const [start, setStart] = useState(existing);
  if (existing && existing.updatedAt !== start?.updatedAt && !dirty) {
    const next = editState(existing, accounts);
    setStart(existing);
    setForm(next);
    setSaved(next);
  }
  // A new transaction follows the type's last account until an account is picked.
  const [accountPicked, setAccountPicked] = useState(
    Boolean(existing || inbox || params.get('accountId')),
  );

  const currencyOf = (accountId: string) =>
    accounts.find((a) => a.id === accountId)?.currency ?? 'INR';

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
  const foreign = isForeign(form, currency);
  // Investments and redemptions (SPEC §6.6, v0.12): the chosen folio and its instrument.
  const folioChoice = instruments
    .flatMap((i) => i.folios.map((f) => ({ instrument: i, folio: f })))
    .find((x) => x.folio.id === form.folioId);
  const unitWord = folioChoice?.instrument.type === 'equity' ? 'shares' : 'units';
  // A dividend can name the instrument that paid it.
  const category = categories.find((c) => c.id === form.categoryId);
  const isDividend =
    form.type === 'income' && (category?.id === DIVIDEND_ID || category?.parentId === DIVIDEND_ID);

  // A foreign spend: estimate the account amount from the original amount and the current rate.
  const fxRate = useFxRate(form.originalCurrency, currency, foreign);
  const originalParsed = foreign
    ? evaluateAmount(form.originalAmount, form.originalCurrency)
    : null;
  const estimateMinor =
    originalParsed?.ok && fxRate.data
      ? applyRate(originalParsed.minor, form.originalCurrency, currency, fxRate.data.rateScaled)
      : undefined;
  const estimate =
    estimateMinor !== undefined ? toDecimalString(estimateMinor, currency) : undefined;
  const estimating = foreign && form.amountMode === 'estimate';
  const amountValue = estimating ? (estimate ?? form.amount) : form.amount;

  // A cross-currency transfer: the rate obtained, from the amounts sent and received.
  const sentParsed = evaluateAmount(amountValue, currency);
  const receivedParsed =
    crossCurrency && to ? evaluateAmount(form.counterAmount, to.currency) : null;
  const obtained =
    sentParsed.ok && receivedParsed?.ok && to
      ? impliedRate(sentParsed.minor, currency, receivedParsed.minor, to.currency)
      : undefined;

  // An Inbox item as this form would save it: what is compared, and what Merge shows.
  const draft = inbox
    ? draftFromForm(form, inbox.draft, {
        currency,
        amount: sentParsed.ok ? sentParsed.minor : null,
        originalAmount: originalParsed?.ok ? originalParsed.minor : null,
      })
    : undefined;

  // May already be recorded (SPEC §6.2, v0.47; UX_PLAN U7b): on Add, transactions the ledger
  // already holds with this amount on this account (either side) within ±2 days, the closest
  // first. From the Inbox (§6.7, v0.62) also the message's reference number, which may be
  // recorded near the message's own date. Not on Edit: it would match itself.
  const checkDuplicates = !existing && Boolean(inbox || form.accountId) && isValidDate(form.date);
  const around = checkDuplicates
    ? duplicateWindow(form.date, inbox?.draft.date ?? form.date)
    : undefined;
  const nearby = useTransactions(
    { from: around?.from, to: around?.to, limit: 1000 },
    { enabled: checkDuplicates },
  );
  const duplicates = checkDuplicates
    ? closestFirst(
        form.date,
        possibleDuplicates(
          draft ?? {
            date: form.date,
            amount: sentParsed.ok ? sentParsed.minor : null,
            accountId: form.accountId,
            counterAccountId: isTransfer && form.counterAccountId ? form.counterAccountId : null,
          },
          nearby.data ?? [],
        ),
      )
    : [];
  // Confirm found some: nothing is saved until the owner has chosen (SPEC §6.7, v0.62). The
  // matches stay while the question closes.
  const [asked, setAsked] = useState<{ open: boolean; matches: Transaction[] }>({
    open: false,
    matches: [],
  });
  const [checking, setChecking] = useState(false);
  // The Inbox's keys wait, as they do for the question that may follow.
  useCountOpenPanel(checking);
  const submitting = useRef(false);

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

  function openRate() {
    setForm((f) => ({ ...f, editRate: true, baseRateFor: rateCurrency ?? '', baseRate: '' }));
  }

  /** The usual destination: another account in the same currency, else any other account. */
  function defaultCounter(accountId: string): string {
    const others = active.filter((a) => a.id !== accountId);
    const cur = currencyOf(accountId);
    return (others.find((a) => a.currency === cur) ?? others[0])?.id ?? '';
  }

  function changeType(type: TxnType) {
    setErrors({});
    setForm((f) => {
      const next = { ...f, type };
      if (!accountPicked) {
        const last = lastFor(type);
        // A transfer keeps its To (Pay bill's card): the last From is skipped when it's the To.
        const isTo = type === 'transfer' && last === next.counterAccountId;
        if (last && !isTo && active.some((a) => a.id === last)) next.accountId = last;
      }
      if (type === 'transfer') {
        if (!next.counterAccountId || next.counterAccountId === next.accountId)
          next.counterAccountId = defaultCounter(next.accountId);
      } else {
        const cat = categories.find((c) => c.id === f.categoryId);
        if (cat && !categoryKindsFor(type).includes(cat.kind)) next.categoryId = null;
      }
      return settleCurrency(next, currencyOf(next.accountId));
    });
  }

  function changeFrom(accountId: string) {
    setAccountPicked(true);
    setForm((f) => {
      const counter = accounts.find((a) => a.id === f.counterAccountId);
      const keepCounter = counter && counter.id !== accountId;
      return settleCurrency(
        {
          ...f,
          accountId,
          counterAccountId: keepCounter
            ? f.counterAccountId
            : f.type === 'transfer'
              ? defaultCounter(accountId)
              : '',
        },
        currencyOf(accountId),
      );
    });
    setErrors((e) => ({ ...e, accountId: undefined, counterAccountId: undefined }));
  }

  /** The amount's currency chip: another currency is a foreign spend on the same account. */
  function changeCurrency(code: string) {
    setForm((f) => withCurrency(f, code, currency));
    setErrors((e) => ({ ...e, amount: undefined, originalAmount: undefined }));
  }

  /** The large amount: the original amount of a foreign spend, else the amount. */
  function changeAmount(value: string) {
    set(foreign ? 'originalAmount' : 'amount', value);
  }

  /** A foreign spend's actual charge, typed: no longer an estimate. */
  function changeCharge(value: string) {
    setForm((f) => ({ ...f, amount: value, amountMode: 'actual' }));
    setErrors((e) => ({ ...e, amount: undefined }));
  }

  /** "Actual charge": starts from the estimate, to correct it. */
  function enterCharge() {
    setForm((f) => ({ ...f, amount: estimate ?? f.amount, amountMode: 'actual' }));
  }

  function backToEstimate() {
    setForm((f) => ({ ...f, amountMode: 'estimate' }));
    setErrors((e) => ({ ...e, amount: undefined }));
  }

  function applyShortcut(kind: ShortcutKind) {
    const result = shortcutPrefill(kind, accounts, getLastAccountId('transfer'));
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    const { accountId, counterAccountId, amount } = result.prefill;
    const cur = currencyOf(accountId);
    setErrors({});
    setAccountPicked(true);
    setForm((f) =>
      settleCurrency(
        {
          ...f,
          type: 'transfer',
          accountId,
          counterAccountId,
          categoryId: null,
          amount: amount !== undefined ? toDecimalString(amount, cur) : f.amount,
        },
        cur,
      ),
    );
  }

  // This device's own changes of the transaction that the server doesn't have (Phase 13d).
  const { entries, attention } = useOutboxStatus();
  const [unsent] = entries.filter((op) => op.entityId === existing?.id);
  const refused = attention.find((op) => op.entityId === existing?.id);
  const gone = Boolean(refused && isGone(refused));

  // In a locked month (SPEC §6.4) an existing transaction is read-only until it's unlocked. What
  // counts is the server's: an entry it never took can still move to another month.
  const isLocked = useLockedMonths();
  const recordedDate = !unsent
    ? existing?.date
    : unsent.kind === 'create' || unsent.kind === 'confirm'
      ? undefined
      : (unsent.before ?? existing)?.date;
  const locked = Boolean(recordedDate && !gone && isLocked(recordedDate));

  /**
   * Saves; `another` (⌘Enter on Add) keeps the form open for the next one. An Inbox item that may
   * already be recorded asks first; `anyway` is the answer. One at a time: Confirm can be pressed
   * here, on the item's card and with Enter.
   */
  async function submit({ another = false, anyway = false } = {}) {
    if (submitting.current) return false;
    submitting.current = true;
    try {
      return await save(another, anyway);
    } finally {
      submitting.current = false;
    }
  }

  async function save(another: boolean, anyway: boolean) {
    const next: Errors = {};
    const parsed = evaluateAmount(amountValue, currency);
    if (!parsed.ok) {
      next.amount =
        estimating && !amountValue
          ? fxRate.isError
            ? 'No exchange rate available: enter the actual charge'
            : 'Enter the amount paid, or the actual charge'
          : parsed.error;
    }
    if (!form.accountId) next.accountId = 'Choose an account';
    if (isTransfer && !form.counterAccountId)
      next.counterAccountId = 'Choose the account the money goes to';
    if (crossCurrency && receivedParsed && !receivedParsed.ok) {
      next.counterAmount = receivedParsed.error;
    }
    if (foreign && originalParsed && !originalParsed.ok) {
      next.originalAmount = originalParsed.error;
      // The large amount says what's wrong; the charge only once there is one.
      if (estimating) delete next.amount;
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
        const c = evaluateAmount(form.charges, currency);
        if (c.ok) charges = c.minor;
        else next.charges = c.error;
      }
    }
    if (!form.date) next.date = 'Choose a date';
    setErrors(next);
    if (Object.keys(next).length > 0 || !parsed.ok) return false;

    const body = {
      type: form.type,
      date: form.date,
      accountId: form.accountId,
      counterAccountId: isTransfer ? form.counterAccountId : null,
      amount: parsed.minor,
      counterAmount: crossCurrency && receivedParsed?.ok ? receivedParsed.minor : null,
      originalAmount: foreign && originalParsed?.ok ? originalParsed.minor : null,
      originalCurrency: foreign ? form.originalCurrency : null,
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
    if (inbox && draft && !anyway) {
      setChecking(true);
      const [matches = []] = await findDuplicates([draft], inbox.draft.date).finally(() =>
        setChecking(false),
      );
      if (matches.length > 0) {
        setAsked({ open: true, matches });
        return false;
      }
    }
    try {
      if (existing) {
        const { queued } = await update.mutateAsync({
          id: existing.id,
          ...changedInput(body, start ?? existing),
        });
        if (refused && gone) {
          // The edit is in the entry now; the new one is sent (or waits) in its place.
          addAsNew(refused.opId).catch(() => toast.error('Could not add it. Try again.'));
          if (!navigator.onLine) savedToast('Added', true);
        } else savedToast('Saved', queued);
      } else if (inbox) {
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
        const confirmed = await confirmInbox.mutateAsync({
          messageIds: inbox.messageIds,
          transaction,
          ...(inbox.event ? { event: { ...inbox.event, editorOpened: true } } : {}),
        });
        // Undo on every confirm (v0.38).
        confirmedToast(confirmed);
      } else savedToast('Added', (await create.mutateAsync(body)).queued);
      // Remember the account for the type (but not Lent or a card as a transfer source).
      if (!isTransfer || (from && from.type !== 'lent' && from.type !== 'credit_card')) {
        setLastAccountId(lastAccountKind(form.type), form.accountId);
      }
      if (another && !existing && !inbox) {
        // The next one: same type, account, currency and date; the rest starts again.
        const fresh: FormState = {
          ...form,
          amount: '',
          counterAmount: '',
          originalAmount: '',
          amountMode: foreign ? 'estimate' : 'actual',
          categoryId: null,
          merchant: '',
          note: '',
          labelIds: [],
          quantity: '',
          charges: '',
          baseRate: '',
          baseRateFor: '',
          editRate: false,
        };
        setForm(fresh);
        setSaved(fresh);
        setAccountPicked(true);
      } else onDone();
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.field && err.field in form) {
        setErrors({ [err.field]: err.message });
      } else {
        toast.error(err instanceof Error ? err.message : 'Could not save');
      }
      return false;
    }
  }

  async function doDelete() {
    if (!existing) return false;
    try {
      const { queued } = await remove.mutateAsync(existing.id);
      if (queued) toast(hereText('Deleted'));
      else toast.success('Deleted');
      onDone();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete');
      return false;
    }
  }

  /** In a locked month labels save at once: they never change totals (SPEC v0.9). */
  async function saveLockedLabels(labelIds: string[]) {
    if (!existing) return;
    const previous = form.labelIds;
    set('labelIds', labelIds);
    try {
      await setLabels.mutateAsync({ id: existing.id, labelIds });
      setSaved((s) => ({ ...s, labelIds }));
      toast.success('Labels saved');
    } catch (err) {
      set('labelIds', previous);
      toast.error(err instanceof Error ? err.message : 'Could not save the labels');
    }
  }

  const saving = create.isPending || update.isPending || confirmInbox.isPending;
  // The event's time, from the message or the saved transaction.
  const occurredAt = inbox ? inbox.draft.occurredAt : (existing?.occurredAt ?? null);
  const utcOffset = inbox ? inbox.draft.utcOffset : (existing?.utcOffset ?? null);

  return {
    form,
    set,
    errors,
    dirty,
    // Accounts
    from,
    to,
    fromOptions,
    toOptions,
    currency,
    crossCurrency,
    // Types
    isTransfer,
    isTrade,
    isBuy,
    isDividend,
    folioChoice,
    unitWord,
    // Amounts
    foreign,
    fxRate,
    estimate,
    estimateMinor,
    estimating,
    obtained,
    // Transactions it may repeat (Add and the Inbox), and the Inbox's question about them
    duplicates,
    draft,
    asked,
    closeAsked: () => setAsked((a) => ({ ...a, open: false })),
    checking,
    // The base-currency rate
    base,
    rateCurrency,
    rateOpen,
    current,
    storedRate,
    freshRate,
    shownRate,
    // State
    locked,
    lockedMonth: recordedDate ? monthOf(recordedDate) : '',
    isLocked,
    // Refused by the server: why, and whether it can only be added again
    refused,
    gone,
    saving,
    deleting: remove.isPending,
    labelsSaving: setLabels.isPending,
    occurredAt,
    utcOffset,
    // Changes
    changeType,
    changeFrom,
    changeCurrency,
    changeAmount,
    changeCharge,
    enterCharge,
    backToEstimate,
    changeRate,
    openRate,
    applyShortcut,
    submit,
    doDelete,
    saveLockedLabels,
  };
}
