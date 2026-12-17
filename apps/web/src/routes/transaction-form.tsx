import {
  categoryKindsFor,
  parseAmount,
  toDecimalString,
  todayLocal,
  TXN_TYPES,
  type Category,
  type Transaction,
  type TxnType,
} from '@mm/core';
import { HandCoinsIcon, CreditCardIcon, Trash2Icon, UndoIcon, WalletIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { PageHeader } from '@/components/page-header';
import { EmptyState, ErrorState, FieldError, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import { Input, Label, NativeSelect } from '@/components/ui/input';
import {
  ApiError,
  getLastAccountId,
  setLastAccountId,
  useAccounts,
  useCategories,
  useCreateTransaction,
  useDeleteTransaction,
  useTransaction,
  useTransactions,
  useUpdateTransaction,
  type AccountWithBalance,
} from '@/data';
import { categoriesForPicker } from '@/lib/categories';
import { ACCOUNT_TYPE_LABEL, TXN_TYPE_LABEL } from '@/lib/labels';
import { shortcutPrefill, type ShortcutKind } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';

/** Add (/add) or edit (/transactions/:id) a transaction (PLAN 1.20). */
export function TransactionFormPage() {
  const { id } = useParams();
  const existing = useTransaction(id);
  const accounts = useAccounts();
  const categories = useCategories();
  // Recently used categories come from the latest transactions, across months.
  const recent = useTransactions({ limit: 50 });

  const title = id ? 'Edit transaction' : 'Add transaction';
  const queries = [accounts, categories, ...(id ? [existing] : [])];
  const failed = queries.find((q) => q.isLoadingError);

  if (failed) {
    return (
      <div>
        <PageHeader title={title} back="/" />
        <ErrorState error={failed.error} onRetry={() => queries.forEach((q) => q.refetch())} />
      </div>
    );
  }
  if (queries.some((q) => q.isPending)) {
    return (
      <div>
        <PageHeader title={title} back="/" />
        <LoadingList rows={5} />
      </div>
    );
  }
  if (!id && !(accounts.data ?? []).some((a) => a.status === 'active')) {
    return (
      <div>
        <PageHeader title={title} />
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
      key={existing.data?.id ?? 'new'}
      title={title}
      existing={existing.data}
      accounts={accounts.data ?? []}
      categories={categories.data ?? []}
      recentCategoryIds={(recent.data ?? []).map((t) => t.categoryId)}
    />
  );
}

interface FormState {
  type: TxnType;
  accountId: string;
  counterAccountId: string;
  amount: string;
  categoryId: string | null;
  date: string;
  merchant: string;
  note: string;
}

type Errors = Partial<Record<keyof FormState, string>>;

function TransactionForm({
  title,
  existing,
  accounts,
  categories,
  recentCategoryIds,
}: {
  title: string;
  existing: Transaction | undefined;
  accounts: AccountWithBalance[];
  categories: Category[];
  recentCategoryIds: (string | null)[];
}) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const create = useCreateTransaction();
  const update = useUpdateTransaction();
  const remove = useDeleteTransaction();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errors, setErrors] = useState<Errors>({});

  const active = accounts.filter((a) => a.status === 'active');
  const [form, setForm] = useState<FormState>(() => initialState(existing, active, params));
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  // Accounts you can pick: active ones, plus the current ones when editing (even if closed since).
  const pickable = (currentId: string | undefined) =>
    accounts.filter((a) => a.status === 'active' || a.id === currentId);
  const fromOptions = pickable(existing?.accountId);
  const from = accounts.find((a) => a.id === form.accountId);
  const toOptions = pickable(existing?.counterAccountId ?? undefined).filter(
    (a) => a.id !== form.accountId && (!from || a.currency === from.currency),
  );
  const currency = from?.currency ?? 'INR';
  const isTransfer = form.type === 'transfer';

  function changeType(type: TxnType) {
    setErrors({});
    setForm((f) => {
      const next = { ...f, type };
      if (type === 'transfer') {
        const fromAcc = accounts.find((a) => a.id === f.accountId);
        if (!f.counterAccountId) {
          next.counterAccountId =
            active.find((a) => a.id !== f.accountId && a.currency === fromAcc?.currency)?.id ?? '';
        }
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
      const keepCounter =
        counter && counter.id !== accountId && counter.currency === fromAcc?.currency;
      return {
        ...f,
        accountId,
        counterAccountId: keepCounter
          ? f.counterAccountId
          : f.type === 'transfer'
            ? (active.find((a) => a.id !== accountId && a.currency === fromAcc?.currency)?.id ?? '')
            : '',
      };
    });
    setErrors((e) => ({ ...e, accountId: undefined, counterAccountId: undefined }));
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

  function goBack() {
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate('/');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: Errors = {};
    const parsed = parseAmount(form.amount, currency);
    if (!parsed.ok) next.amount = parsed.error;
    if (!form.accountId) next.accountId = 'Choose an account';
    if (isTransfer && !form.counterAccountId)
      next.counterAccountId = 'Choose the account the money goes to';
    if (!isTransfer && !form.categoryId) next.categoryId = 'Choose a category';
    if (!form.date) next.date = 'Choose a date';
    setErrors(next);
    if (Object.keys(next).length > 0 || !parsed.ok) return;

    const body = {
      type: form.type,
      date: form.date,
      accountId: form.accountId,
      counterAccountId: isTransfer ? form.counterAccountId : null,
      amount: parsed.minor,
      categoryId: isTransfer ? null : form.categoryId,
      merchant: isTransfer ? null : form.merchant,
      note: form.note,
    };
    try {
      if (existing) await update.mutateAsync({ id: existing.id, ...body });
      else await create.mutateAsync(body);
      // Remember the account for next time (but not Lent or a card as a transfer source).
      if (!isTransfer || (from && from.type !== 'lent' && from.type !== 'credit_card')) {
        setLastAccountId(form.accountId);
      }
      toast.success(existing ? 'Saved' : 'Added');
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

  const saving = create.isPending || update.isPending;

  return (
    <div>
      <PageHeader
        title={title}
        back="/"
        actions={
          existing ? (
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

      <form onSubmit={submit} className="space-y-5" noValidate>
        {/* Type */}
        <div
          role="radiogroup"
          aria-label="Type"
          className="grid grid-cols-4 gap-1 rounded-xl bg-secondary p-1"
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
        {existing ? null : (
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
              value={form.amount}
              aria-invalid={Boolean(errors.amount)}
              aria-describedby="amount-error"
              onChange={(e) => set('amount', e.target.value)}
            />
          </div>
          <FieldError id="amount-error">{errors.amount}</FieldError>
        </div>

        {/* Category (not for transfers) */}
        {isTransfer ? null : (
          <CategoryPicker
            type={form.type}
            categories={categories}
            recentCategoryIds={recentCategoryIds}
            value={form.categoryId}
            onChange={(id) => set('categoryId', id)}
            error={errors.categoryId}
          />
        )}

        {/* Accounts */}
        <div className={cn('grid gap-4', isTransfer && 'sm:grid-cols-2')}>
          <div className="space-y-1.5">
            <Label htmlFor="account">{isTransfer ? 'From' : 'Account'}</Label>
            <NativeSelect
              id="account"
              value={form.accountId}
              aria-invalid={Boolean(errors.accountId)}
              onChange={(e) => changeFrom(e.target.value)}
            >
              <option value="" disabled>
                Choose an account
              </option>
              {fromOptions.map((a) => (
                <option key={a.id} value={a.id}>
                  {accountOptionLabel(a)}
                </option>
              ))}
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
                  {toOptions.length ? 'Choose an account' : `No other ${currency} account`}
                </option>
                {toOptions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {accountOptionLabel(a)}
                  </option>
                ))}
              </NativeSelect>
              <FieldError>{errors.counterAccountId}</FieldError>
              <p className="text-xs text-muted-foreground">
                Transfers move money between your own accounts and never count as spending.
              </p>
            </div>
          ) : null}
        </div>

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
          </div>
          {isTransfer ? null : (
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

        {/* Save: sticky, within thumb reach above the tab bar (R21). */}
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 bg-background/95 px-4 py-2 backdrop-blur md:bottom-0 md:mx-0 md:px-0">
          <Button type="submit" size="lg" className="w-full" disabled={saving}>
            {saving
              ? 'Saving…'
              : existing
                ? 'Save changes'
                : `Add ${TXN_TYPE_LABEL[form.type].toLowerCase()}`}
          </Button>
        </div>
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

function initialState(
  existing: Transaction | undefined,
  active: AccountWithBalance[],
  params: URLSearchParams,
): FormState {
  if (existing) {
    return {
      type: existing.type,
      accountId: existing.accountId,
      counterAccountId: existing.counterAccountId ?? '',
      amount: toDecimalString(existing.amount, existing.currency),
      categoryId: existing.categoryId,
      date: existing.date,
      merchant: existing.merchant ?? '',
      note: existing.note ?? '',
    };
  }
  const last = getLastAccountId();
  const defaultAccount =
    active.find((a) => a.id === last) ?? active.find((a) => a.type !== 'lent') ?? active[0];
  const typeParam = params.get('type');
  const type = (TXN_TYPES as readonly string[]).includes(typeParam ?? '')
    ? (typeParam as TxnType)
    : 'expense';
  return {
    type,
    accountId: defaultAccount?.id ?? '',
    counterAccountId: '',
    amount: '',
    categoryId: null,
    date: todayLocal(),
    merchant: '',
    note: '',
  };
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
