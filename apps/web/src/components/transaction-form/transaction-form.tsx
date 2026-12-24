import { Menu } from '@base-ui/react/menu';
import { monthOf, RATE_SCALE, scaledToDecimal, type TxnType } from '@mm/core';
import {
  ChevronRightIcon,
  CircleAlertIcon,
  CreditCardIcon,
  EllipsisIcon,
  HandCoinsIcon,
  Trash2Icon,
  UndoIcon,
  UndoDotIcon,
  XIcon,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
  type RefObject,
} from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { CurrencySheet } from '@/components/lazy-panels';
import { MoneyInput } from '@/components/money-input';
import { LockedMonthBanner } from '@/components/month-lock';
import { FieldError } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Chip, ChipScroller } from '@/components/ui/chip';
import { Confirm } from '@/components/ui/confirm';
import { Input, Label, NativeSelect } from '@/components/ui/input';
import { MENU_ITEM, MENU_POPUP } from '@/components/ui/menu';
import { PanelHeader, PanelTitle } from '@/components/ui/responsive-panel';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { getLastAccountId } from '@/data';
import { suggestedCategories } from '@/lib/categories';
import { eventTime, monthLabel, shortDate } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { TXN_TYPE_LABEL } from '@/lib/labels';
import { isTypingTarget } from '@/lib/hotkeys';
import { useLayout } from '@/lib/layout';
import { owingBalances } from '@/lib/shortcuts';
import { reasonFor } from '@/lib/sync';
import { lastAccountKind, refundHref } from '@/lib/transaction-form';
import { cn } from '@/lib/utils';
import { AccountChip, AccountSheet } from './account-sheet';
import { AmountField } from './amount-field';
import { AmountPad } from './amount-pad';
import { CategoryPicker } from './category-picker';
import { DateChip, DateSheet } from './date-sheet';
import { DetailsSection } from './details-section';
import { FromMessage } from './from-message';
import type { PersonFor } from './owed';
import { LINK_BUTTON } from './styles';
import {
  loadOwedEntry,
  useTransactionForm,
  type FormModel as Model,
  type TransactionFormData,
} from './use-transaction-form';

/**
 * A part of the form in its own chunk. When that can't load (offline before the app has all its
 * files, or a page left open while a new version replaced them), `other` shows in its place: an
 * error would take the form and what was typed with it.
 */
function lazyOr<P extends object>(
  load: () => Promise<ComponentType<P>>,
  other: ComponentType<P> = () => null,
) {
  return lazy(() => load().then(asDefault, () => asDefault(other)));
}
const asDefault = <P extends object>(component: ComponentType<P>) => ({ default: component });
function NotLoaded() {
  return (
    <p className="text-footnote text-muted-foreground">
      {NOT_LOADED} Reload the app when you’re online.
    </p>
  );
}
const NOT_LOADED = 'This part of the form couldn’t load.';

// Rare enough to stay out of the main chunk (UX_PLAN U16.2).
const TradeFields = lazy(() => import('./trade-fields').then((m) => ({ default: m.TradeFields })));
const loadOwed = () => Promise.all([import('./owed'), loadOwedEntry()]).then(([m]) => m);
const OwedPart = lazyOr(() => loadOwed().then((m) => m.OwedPart), NotLoaded);
const OwedSurplus = lazyOr(() => loadOwed().then((m) => m.OwedSurplus), NotLoaded);
const OwedBelow = lazyOr(() => loadOwed().then((m) => m.OwedBelow));
const PersonSheet = lazyOr(() => loadOwed().then((m) => m.PersonSheet));
const loadDuplicates = () => import('./duplicates');
const MaybeDuplicate = lazyOr(() => loadDuplicates().then((m) => m.MaybeDuplicate));
const InboxDuplicate = lazyOr(() => loadDuplicates().then((m) => m.InboxDuplicate));
const InboxFormActions = lazy(() =>
  import('@/components/inbox/form-actions').then((m) => ({ default: m.InboxFormActions })),
);

/** The submit button's and Edit title's noun per type ("Add investment", "Edit refund"). */
const NOUN: Record<TxnType, string> = {
  expense: 'expense',
  income: 'income',
  transfer: 'transfer',
  refund: 'refund',
  investment: 'investment',
  redemption: 'redemption',
};

/** The three everyday types; the others are in More (D3). */
const MAIN_TYPES = ['expense', 'income', 'transfer'] as const satisfies readonly TxnType[];
const MORE_TYPES: { type: TxnType; label: string }[] = [
  { type: 'refund', label: 'Refund' },
  { type: 'investment', label: 'Buy investment' },
  { type: 'redemption', label: 'Sell investment' },
];

// The panel's parts, spaced for each of its modes (`data-panel` on the popup, see
// ResponsivePanel): a sheet on phones, a dialog on tablets, a side panel on the desktop.
export const FORM_PANEL = 'group/panel gap-0 overflow-hidden p-0';
export const FORM_HEADER =
  'px-5 pt-7 pb-3 group-data-[panel=dialog]/panel:pt-5 group-data-[panel=side]/panel:px-6 group-data-[panel=side]/panel:pt-6';
const FORM_BODY =
  'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pt-1 pb-4 group-data-[panel=inline]/panel:px-6 group-data-[panel=side]/panel:px-6';
const FORM_FOOTER =
  'flex flex-col gap-2 border-t bg-popover px-5 pt-3 pb-5 group-data-[panel=inline]/panel:bg-card group-data-[panel=inline]/panel:px-6 group-data-[panel=side]/panel:px-6 group-data-[panel=side]/panel:pb-6 group-data-[panel=sheet]/panel:pb-[calc(0.75rem+env(safe-area-inset-bottom,0px)+3rem+var(--drawer-keyboard-inset,0px))]';
// In the page (the Inbox's and the Transactions list's panes on the Mac, U8.7, U9.5): a plain
// heading, and Close when the page passes `onClose`.
export const INLINE_HEADER = 'flex items-center gap-2 px-6 pt-5 pb-3';

type Sheet = 'account' | 'counter' | 'date' | 'currency' | 'lentCurrency' | 'person' | null;

/**
 * Add and Edit (UX_PLAN U7, SPEC §6.2): amount → category → save. The type (Expense · Income ·
 * Transfer, the rest in More), the amount with its currency chip and, on touch screens, the
 * keypad; the category picker; account and date chips; Details collapsed. Rendered inside the
 * route's panel (routes/transaction-form.tsx), or in the page beside the Inbox's list on the
 * Mac (`chrome="inline"`, UX_PLAN U8.7) and beside the Transactions table (U9.5); `onDone` closes
 * it, or moves to the next item.
 */
export function TransactionForm({
  data,
  sourceMessages,
  recentCategoryIds,
  amountRef,
  onDone,
  onDirtyChange,
  chrome = 'panel',
  titleId,
  onClose,
}: {
  data: TransactionFormData;
  sourceMessages: React.ComponentProps<typeof FromMessage>['messages'];
  recentCategoryIds: (string | null)[];
  amountRef: RefObject<HTMLInputElement | null>;
  onDone: () => void;
  /** Unsaved changes, so closing asks before discarding them. */
  onDirtyChange: (dirty: boolean) => void;
  /**
   * `panel` (default): inside a `ResponsivePanel`, titled by its `PanelTitle`. `inline`: in the
   * page, inside an element with `group/panel` and `data-panel="inline"`; the title is a plain
   * heading (`PanelTitle` needs a dialog around it).
   */
  chrome?: 'panel' | 'inline';
  /** The heading's id, so the inline pane can be named by it. */
  titleId?: string;
  /** Inline only: a Close button in the header (the Transactions pane). */
  onClose?: () => void;
}) {
  const { existing, inbox, categories, instruments } = data;
  // Ids unique per form: the Mac's Transactions pane can sit under the Add panel (U9.5).
  const uid = useId();
  const f = useTransactionForm(data, { onDone });
  useEffect(() => onDirtyChange(f.dirty), [f.dirty, onDirtyChange]);
  const { form, errors, locked } = f;
  const navigate = useNavigate();
  const money = useMoney();
  const { coarse } = useLayout();
  const pad = coarse;
  // The keypad shows while the amount is being typed (touch screens); a new form starts there.
  const [keypadFor, setKeypadFor] = useState<'amount' | 'part' | null>(
    pad && !existing && !inbox ? 'amount' : null,
  );
  // On the Mac, Add opens with every category and the search showing: Tab from the amount
  // lands in the search (type "gro", Enter picks, Enter saves).
  const [categoriesOpen, setCategoriesOpen] = useState(!coarse && !existing && !inbox);
  const [sheet, setSheet] = useState<Sheet>(null);
  // Why the person sheet was opened last; it stays mounted from then on.
  const [personFor, setPersonFor] = useState<PersonFor | null>(null);
  const partAmountId = `${uid}-part-amount`;
  // Here before they are needed.
  useEffect(() => void Promise.all([loadOwed(), loadDuplicates()]).catch(() => undefined), []);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // "May already be recorded": the match to open once unsaved input is discarded.
  const [openMatch, setOpenMatch] = useState<string | null>(null);

  const isNew = !existing && !inbox;
  // Add starts in the amount. The panel's own initial focus can't do it while the data loads
  // (the field isn't there yet), so the form does it once it's shown.
  useEffect(() => {
    if (isNew) amountRef.current?.focus({ preventScroll: true });
  }, [isNew, amountRef]);
  // Save and add another ends there too, in an effect: it runs once the cleared form has rendered.
  // The amount's focus handler writes back the value it was rendered with, so focusing sooner (an
  // animation frame can come first) would put the saved amount into the next entry.
  const [added, setAdded] = useState(0);
  useEffect(() => {
    if (added > 0) amountRef.current?.focus();
  }, [added, amountRef]);
  const title = existing ? `Edit ${NOUN[form.type]}` : inbox ? 'Review message' : 'Add transaction';
  const amountCurrency = f.foreign ? form.originalCurrency : f.currency;
  const amountText = f.foreign ? form.originalAmount : form.amount;
  const amountError = f.foreign ? (errors.originalAmount ?? errors.amount) : errors.amount;
  const time = f.occurredAt ? eventTime(f.occurredAt, f.utcOffset) : null;
  // A repayment that is partly income needs a category too.
  const categoryType = f.savedAs === 'split' ? 'income' : form.type;
  const canPickCurrency = !f.isTransfer && !f.isTrade && !locked;
  // Money lent: they may owe it in another currency than the account it comes from.
  const canLendIn = isNew && f.to?.type === 'lent' && f.from?.type !== 'lent';
  const suggested = useMemo(
    () =>
      suggestedCategories(
        categories,
        categoryType,
        recentCategoryIds,
        inbox?.draft.categoryId ?? null,
      ),
    [categories, categoryType, recentCategoryIds, inbox],
  );

  async function openPerson(purpose: PersonFor) {
    try {
      await loadOwed();
    } catch {
      toast.error(`${NOT_LOADED} Try again when you’re online.`);
      return;
    }
    // The section shows behind the sheet, and goes again when nobody is picked.
    if (purpose === 'part' && !f.part) f.changePart({});
    setKeypadFor(null);
    setPersonFor(purpose);
    setSheet('person');
  }

  // The row that offers it takes the section's place, and its focus.
  const partDropped = useRef(false);
  function dropPart() {
    partDropped.current = true;
    f.changePart(null);
  }

  function getRepaid() {
    const owing = owingBalances(f.accounts);
    if (owing.length === 0) toast('Nobody owes you anything now.');
    else if (owing.length === 1) f.repayFrom(owing[0]!.id);
    else void openPerson('repay');
  }

  async function save(another: boolean) {
    const ok = await f.submit({ another });
    if (ok && another) {
      // The next one starts as Add does: on the Mac with the category search showing.
      setCategoriesOpen(!coarse);
      setKeypadFor(pad ? 'amount' : null);
      setAdded((n) => n + 1);
    }
  }

  const submitLabel = locked
    ? 'Locked'
    : f.saving
      ? 'Saving…'
      : f.checking
        ? 'Checking…'
        : f.gone
          ? 'Add as new'
          : existing
            ? 'Save changes'
            : inbox
              ? 'Confirm'
              : `Add ${NOUN[f.savedAs === 'split' ? 'income' : f.savedAs === 'repaid' ? 'transfer' : form.type]}`;

  const actions: { label: string; icon: ReactNode; destructive?: boolean; run: () => void }[] = [];
  if (existing?.type === 'expense' && form.type === 'expense') {
    actions.push({
      label: 'Record refund',
      icon: <UndoDotIcon />,
      // In a panel, Add takes Edit's place in history. In the page (the Transactions pane), Add
      // opens over the list as a new entry, so closing it comes back to the list and the pane.
      run: () => void navigate(refundHref(existing), { replace: chrome !== 'inline' }),
    });
  }
  if (existing && !locked) {
    actions.push({
      label: 'Delete transaction',
      icon: <Trash2Icon />,
      destructive: true,
      run: () => setConfirmDelete(true),
    });
  }

  const typeOptions = [
    ...MAIN_TYPES.map((t) => ({ value: t as TxnType, label: TXN_TYPE_LABEL[t] })),
    // A rarer type stays visible as a fourth segment, so the form always says what it is.
    ...((MAIN_TYPES as readonly TxnType[]).includes(form.type)
      ? []
      : [{ value: form.type, label: TXN_TYPE_LABEL[form.type] }]),
  ];

  // Account and date, above the amount: in view whatever the categories show, and Tab goes
  // from the amount straight to the category search on the Mac (🧪 6).
  const whereWhen = (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-2">
        <AccountChip
          label={
            f.isTransfer ? 'From' : f.isBuy ? 'Paid from' : f.isTrade ? 'Received in' : 'Account'
          }
          account={f.from}
          onClick={() => setSheet('account')}
          invalid={Boolean(errors.accountId)}
          describedBy={`${uid}-account-error`}
        />
        {f.isTransfer ? (
          <AccountChip
            label="To"
            account={f.to}
            onClick={() => setSheet('counter')}
            invalid={Boolean(errors.counterAccountId)}
            describedBy={`${uid}-counter-error`}
          />
        ) : null}
        <DateChip
          value={form.date}
          time={time}
          onClick={() => setSheet('date')}
          invalid={Boolean(errors.date)}
          describedBy={`${uid}-date-error`}
        />
      </div>
      <FieldError id={`${uid}-account-error`}>{errors.accountId}</FieldError>
      <FieldError id={`${uid}-counter-error`}>{errors.counterAccountId}</FieldError>
      <FieldError id={`${uid}-date-error`}>{errors.date}</FieldError>
      {f.isTransfer && f.savedAs !== 'split' ? (
        <p className="text-footnote text-muted-foreground">
          Transfers move money between your own accounts and never count as spending.
        </p>
      ) : null}
      {!locked && f.isLocked(form.date) ? (
        <p className="text-footnote text-muted-foreground">
          {monthLabel(monthOf(form.date))} is locked: unlock it to save this.
        </p>
      ) : null}
    </div>
  );

  const menu =
    actions.length > 0 ? (
      <Menu.Root>
        <Menu.Trigger
          aria-label="More actions"
          className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 data-popup-open:bg-accent pointer-fine:size-9"
        >
          <EllipsisIcon aria-hidden className="size-5" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner side="bottom" align="end" sideOffset={4} className="z-[60]">
            <Menu.Popup className={MENU_POPUP}>
              {actions.map((a) => (
                <Menu.Item
                  key={a.label}
                  onClick={a.run}
                  className={cn(MENU_ITEM, a.destructive && 'text-destructive')}
                >
                  {a.icon}
                  {a.label}
                </Menu.Item>
              ))}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    ) : null;

  return (
    <>
      {chrome === 'inline' ? (
        <header className={INLINE_HEADER}>
          <h2 id={titleId} className="flex-1 text-title">
            {title}
          </h2>
          {menu}
          {onClose ? <InlineClose onClose={onClose} /> : null}
        </header>
      ) : (
        <PanelHeader
          className={cn(
            FORM_HEADER,
            'flex-row items-center gap-2 pr-16 group-data-[panel=side]/panel:pr-16',
          )}
        >
          <PanelTitle id={titleId} className="flex-1 text-title">
            {title}
          </PanelTitle>
          {menu}
        </PanelHeader>
      )}

      <form
        noValidate
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}
        onKeyDownCapture={(e) => {
          // ⌘Enter (Ctrl+Enter): save and add another, from any field. Caught before the field
          // (the category search takes Enter for itself, and the browser would submit).
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.stopPropagation();
            if (!locked && !f.saving) void save(isNew);
          }
        }}
        onFocusCapture={(e) => {
          // The keypad is for the amount; another text field takes over from it. A chip or
          // button doesn't (hiding the keypad on focus would move the sheet under the tap).
          const target = e.target as HTMLElement;
          if (target === amountRef.current) setKeypadFor(pad ? 'amount' : null);
          else if (target.dataset.keypad === 'part') setKeypadFor(pad ? 'part' : null);
          else if (isTypingTarget(target)) setKeypadFor(null);
        }}
      >
        <div className={FORM_BODY}>
          {f.refused ? (
            <p
              role="status"
              data-testid="entry-refused"
              className="flex gap-2 rounded-xl bg-destructive/10 px-3 py-2.5 text-sm"
            >
              <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
              <span>
                <span className="font-medium">
                  {f.refused.kind === 'delete' ? 'Not deleted.' : 'Not recorded.'}
                </span>{' '}
                {reasonFor(f.refused)}
              </span>
            </p>
          ) : null}
          {locked && existing ? (
            // Its Unlock dialog has a form of its own: React bubbles that form's submit through
            // the portal to this one, which must not save.
            <div onSubmit={(e) => e.stopPropagation()}>
              <LockedMonthBanner month={f.lockedMonth} />
            </div>
          ) : null}
          {existing && sourceMessages.length > 0 ? <FromMessage messages={sourceMessages} /> : null}
          {inbox && inbox.messages && inbox.messages.length > 0 ? (
            <FromMessage messages={inbox.messages} defaultOpen />
          ) : inbox ? (
            <blockquote
              data-testid="inbox-text"
              className="rounded-xl bg-muted p-3 text-subhead whitespace-pre-wrap text-muted-foreground"
            >
              {inbox.text}
            </blockquote>
          ) : null}

          <fieldset disabled={locked} className="contents">
            <div className="flex items-center gap-2">
              <SegmentedControl
                aria-label="Type"
                className="min-w-0 flex-1"
                value={form.type}
                onChange={f.changeType}
                options={typeOptions}
              />
              <Menu.Root>
                <Menu.Trigger
                  aria-label="More types"
                  disabled={locked}
                  className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-muted text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-popup-open:text-foreground pointer-fine:size-8"
                >
                  <EllipsisIcon aria-hidden className="size-5" />
                </Menu.Trigger>
                <Menu.Portal>
                  <Menu.Positioner side="bottom" align="end" sideOffset={4} className="z-[60]">
                    <Menu.Popup className={MENU_POPUP}>
                      {MORE_TYPES.map((m) => (
                        <Menu.Item
                          key={m.type}
                          onClick={() => f.changeType(m.type)}
                          className={MENU_ITEM}
                        >
                          {m.label}
                        </Menu.Item>
                      ))}
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            </div>

            {/* Card payments and lending are transfers (SPEC §6.2). */}
            {f.isTransfer && isNew ? (
              <ChipScroller aria-label="Transfer presets" className="-mx-5 shrink-0 px-5">
                <Chip onClick={f.payCard}>
                  <CreditCardIcon aria-hidden className="size-4" /> Pay card bill
                </Chip>
                <Chip onClick={() => void openPerson('lend')}>
                  <HandCoinsIcon aria-hidden className="size-4" /> Lend
                </Chip>
                <Chip onClick={getRepaid}>
                  <UndoIcon aria-hidden className="size-4" /> Get repaid
                </Chip>
              </ChipScroller>
            ) : null}

            {whereWhen}

            <div>
              <AmountField
                inputRef={amountRef}
                value={amountText}
                onValueChange={f.changeAmount}
                currency={amountCurrency}
                {...(canPickCurrency ? { onCurrencyClick: () => setSheet('currency') } : {})}
                pad={pad}
                active={keypadFor === 'amount'}
                invalid={Boolean(amountError)}
                describedBy={`${uid}-amount-error`}
                onFocus={() => {
                  // On touch the keypad needs the room; the Mac keeps the categories open.
                  if (pad) setCategoriesOpen(false);
                }}
              />
              <FieldError id={`${uid}-amount-error`}>{amountError}</FieldError>
              {f.foreign ? <ForeignLine f={f} money={money} /> : null}
              {f.below && !f.surplus && form.type !== 'income' ? (
                <Suspense fallback={null}>
                  <OwedBelow f={f} />
                </Suspense>
              ) : null}
            </div>

            {f.surplus ? (
              <Suspense fallback={null}>
                <OwedSurplus f={f} onChosen={() => setKeypadFor(null)} />
              </Suspense>
            ) : null}

            {(f.isTransfer || f.isTrade) && f.savedAs !== 'split' ? null : (
              <CategoryPicker
                type={categoryType}
                categories={categories}
                value={form.categoryId}
                onChange={(id) => f.set('categoryId', id)}
                suggested={suggested}
                expanded={categoriesOpen}
                onExpandedChange={(open) => {
                  setCategoriesOpen(open);
                  if (open) setKeypadFor(null);
                }}
                search={!coarse}
                error={errors.categoryId}
                errorId={`${uid}-category-error`}
              />
            )}

            {/* A dividend: the instrument that paid it (optional). */}
            {f.isDividend ? (
              <div className="space-y-1.5">
                <Label htmlFor={`${uid}-instrument`}>
                  Paid by <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <NativeSelect
                  id={`${uid}-instrument`}
                  value={form.instrumentId}
                  aria-invalid={Boolean(errors.instrumentId)}
                  onChange={(e) => f.set('instrumentId', e.target.value)}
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

            {f.isTrade ? (
              <Suspense fallback={null}>
                <TradeFields
                  isBuy={f.isBuy}
                  instruments={instruments}
                  currentFolioId={existing?.folioId ?? null}
                  form={form}
                  errors={errors}
                  set={f.set}
                  currency={f.currency}
                  unitWord={f.unitWord}
                  pendingAllowed={f.isBuy && f.folioChoice?.instrument.type === 'mf'}
                  held={f.folioChoice ? f.folioChoice.folio.quantity : null}
                />
              </Suspense>
            ) : null}

            {/* Somebody else's part (SPEC §6.2 *Owed*): one quiet row until it's used. */}
            {f.part ? (
              <Suspense fallback={null}>
                <OwedPart
                  f={f}
                  amountId={partAmountId}
                  pad={pad}
                  active={keypadFor === 'part'}
                  onPickPerson={() => void openPerson('part')}
                  onRemove={dropPart}
                />
              </Suspense>
            ) : f.partAllowed ? (
              <button
                ref={(el) => {
                  if (el && partDropped.current) el.focus();
                  partDropped.current = false;
                }}
                type="button"
                onClick={() => void openPerson('part')}
                className="-my-1.5 flex min-h-11 cursor-pointer items-center gap-2 rounded-xl text-left text-subhead text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 pointer-fine:min-h-9"
              >
                <HandCoinsIcon aria-hidden className="size-5 shrink-0" />
                {form.type === 'income'
                  ? 'Part of this pays back what I’m owed'
                  : 'Someone owes me part of this'}
              </button>
            ) : form.part?.person ? (
              <p role="status" data-testid="part-left-out" className="text-footnote">
                {form.part.person}’s part is left out:{' '}
                {f.isDividend
                  ? 'a dividend can’t have one.'
                  : 'only an expense or income can have one.'}
              </p>
            ) : null}

            {/* Cross-currency transfer: the amount that arrived, and the rate obtained. */}
            {f.crossCurrency && f.to ? (
              <div className="space-y-1.5">
                <Label htmlFor={`${uid}-counter-amount`}>Received</Label>
                <MoneyInput
                  id={`${uid}-counter-amount`}
                  currency={f.to.currency}
                  {...(canLendIn ? { onCurrencyClick: () => setSheet('lentCurrency') } : {})}
                  placeholder={f.lentStartText || '0'}
                  className={f.lentStartText ? '[&_input]:placeholder:text-foreground' : ''}
                  value={form.counterAmount}
                  onValueChange={(v) => f.set('counterAmount', v)}
                  aria-invalid={Boolean(errors.counterAmount)}
                />
                <FieldError>{errors.counterAmount}</FieldError>
                <p className="text-footnote text-muted-foreground" data-testid="implied-rate">
                  {f.lentRate && form.counterAmount.trim() === ''
                    ? `At the latest rate: 1 ${f.currency} = ${scaledToDecimal(f.lentRate.rateScaled, f.lentRate.rateScaled < RATE_SCALE ? 6 : 4)} ${f.to.currency}`
                    : f.obtained !== undefined
                      ? `Rate obtained: 1 ${f.currency} = ${scaledToDecimal(f.obtained, 4)} ${f.to.currency}`
                      : `Enter what arrived in ${f.to.name}.`}
                </p>
              </div>
            ) : null}

            {canLendIn && !f.crossCurrency && f.to!.balance >= 0 ? (
              <button
                type="button"
                onClick={() => setSheet('lentCurrency')}
                className={cn(LINK_BUTTON, '-my-2 self-start text-footnote')}
              >
                {f.to?.name} owes it in another currency
                <ChevronRightIcon aria-hidden className="size-4" />
              </button>
            ) : null}

            <BaseRate f={f} />
          </fieldset>

          <DetailsSection
            merchant={form.merchant}
            onMerchantChange={(v) => f.set('merchant', v)}
            merchantLabel={
              f.isTransfer || f.isTrade
                ? null
                : form.type === 'income'
                  ? 'From (payer)'
                  : 'Merchant'
            }
            note={form.note}
            onNoteChange={(v) => f.set('note', v)}
            labelIds={form.labelIds}
            onLabelsChange={(ids) =>
              locked ? void f.saveLockedLabels(ids) : f.set('labelIds', ids)
            }
            labelsDisabled={f.saving || f.labelsSaving}
            time={time}
            locked={locked}
            errors={{ merchant: errors.merchant, note: errors.note }}
            defaultOpen={Boolean(existing && (existing.note || existing.labels.length > 0))}
          />
        </div>

        <fieldset disabled={locked} className={FORM_FOOTER}>
          {keypadFor === 'part' && f.part ? (
            <AmountPad
              value={f.part.amount}
              onValueChange={(amount) => f.changePart({ amount })}
              currency={f.partCurrency}
              start={f.partStartText}
            />
          ) : keypadFor === 'amount' ? (
            <AmountPad
              value={amountText}
              onValueChange={f.changeAmount}
              currency={amountCurrency}
            />
          ) : null}
          {inbox && f.draft ? (
            <>
              {f.duplicates.length > 0 ? (
                <Suspense fallback={null}>
                  <InboxDuplicate f={f} data={data} />
                </Suspense>
              ) : null}
              {/* Ignore and Merge beside Confirm (UX_PLAN U8.3). */}
              <div className="flex gap-2">
                <Suspense fallback={null}>
                  <InboxFormActions
                    inbox={inbox}
                    draft={f.draft}
                    candidates={f.duplicates}
                    asked={f.asked}
                    onCloseAsked={f.closeAsked}
                    onAddAnyway={() => {
                      f.closeAsked();
                      void f.submit({ anyway: true });
                    }}
                    accounts={data.accounts}
                    categories={categories}
                    disabled={f.saving}
                    onDone={onDone}
                  />
                </Suspense>
                <Button type="submit" size="lg" className="flex-1" disabled={f.saving || locked}>
                  {submitLabel}
                </Button>
              </div>
            </>
          ) : (
            <>
              {isNew && f.duplicates.length > 0 ? (
                <Suspense fallback={null}>
                  <MaybeDuplicate
                    f={f}
                    data={data}
                    onOpen={(id) => {
                      if (f.dirty) setOpenMatch(id);
                      else void navigate(`/transactions/${id}`, { replace: true });
                    }}
                  />
                </Suspense>
              ) : null}
              <Button type="submit" size="lg" className="w-full" disabled={f.saving || locked}>
                {submitLabel}
              </Button>
            </>
          )}
        </fieldset>
      </form>

      <AccountSheet
        open={sheet === 'account' || sheet === 'counter'}
        onOpenChange={(open) => {
          if (!open) setSheet(null);
        }}
        title={
          sheet === 'counter'
            ? 'To'
            : f.isTransfer
              ? 'From'
              : f.isBuy
                ? 'Paid from'
                : f.isTrade
                  ? 'Received in'
                  : 'Account'
        }
        accounts={sheet === 'counter' ? f.toOptions : f.fromOptions}
        value={sheet === 'counter' ? form.counterAccountId : form.accountId}
        lastUsedId={sheet === 'counter' ? null : getLastAccountId(lastAccountKind(form.type))}
        onSelect={(id) => {
          if (sheet === 'counter') f.set('counterAccountId', id);
          else f.changeFrom(id);
          setSheet(null);
        }}
      />
      <DateSheet
        open={sheet === 'date'}
        onOpenChange={(open) => {
          if (!open) setSheet(null);
        }}
        value={form.date}
        onChange={(d) => f.set('date', d)}
        time={time}
        isLocked={f.isLocked}
      />
      <CurrencySheet
        open={sheet === 'currency'}
        onOpenChange={(open) => {
          if (!open) setSheet(null);
        }}
        value={amountCurrency}
        accountCurrency={f.currency}
        onSelect={f.changeCurrency}
      />
      <CurrencySheet
        open={sheet === 'lentCurrency'}
        onOpenChange={(open) => {
          if (!open) setSheet(null);
        }}
        value={f.to?.currency ?? f.currency}
        accountCurrency={f.currency}
        onSelect={f.changeLentCurrency}
      />
      {personFor ? (
        <Suspense fallback={null}>
          <PersonSheet
            f={f}
            purpose={personFor}
            open={sheet === 'person'}
            onOpenChange={(open) => {
              if (!open) setSheet(null);
            }}
            onClosed={(picked) => {
              // On to how much; Lend goes on with its amount.
              if (!picked) {
                if (personFor === 'part' && !f.part?.person) dropPart();
              } else if (personFor === 'part') document.getElementById(partAmountId)?.focus();
              else amountRef.current?.focus();
            }}
            coarse={coarse}
          />
        </Suspense>
      ) : null}
      <Confirm
        open={openMatch !== null}
        onOpenChange={(o) => {
          if (!o) setOpenMatch(null);
        }}
        title="Discard changes?"
        description="What you've entered here will be lost."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => {
          const id = openMatch;
          setOpenMatch(null);
          // Edit takes Add's place in history, as Record refund does the other way.
          if (id) void navigate(`/transactions/${id}`, { replace: true });
        }}
      />
      <Confirm
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this transaction?"
        description="It will be removed from your balances and reports."
        confirmLabel="Delete"
        destructive
        pending={f.deleting}
        onConfirm={() => {
          void f.doDelete().then((ok) => {
            if (ok) setConfirmDelete(false);
          });
        }}
      />
    </>
  );
}

/** The pane's Close (the panel's own close button needs a dialog around it). */
export function InlineClose({ onClose }: { onClose: () => void }) {
  return (
    <button
      type="button"
      aria-label="Close"
      onClick={onClose}
      className="-mr-2 inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-fine:size-9"
    >
      <XIcon aria-hidden className="size-5" />
    </button>
  );
}

/**
 * A spend in another currency (SPEC §6.3): the account amount, estimated from the day's rate
 * until the actual charge is entered.
 */
function ForeignLine({ f, money }: { f: Model; money: ReturnType<typeof useMoney> }) {
  const uid = useId();
  const { form, errors } = f;
  const rate = f.fxRate.data;
  return (
    <div className="flex flex-col gap-2 pt-1" data-testid="amount-mode">
      {f.estimating ? (
        <p className="flex flex-wrap items-center gap-x-1.5 text-footnote text-muted-foreground">
          <span>
            Estimated
            {f.estimateMinor !== undefined ? ` ≈ ${money(f.estimateMinor, f.currency)}` : ''}
          </span>
          <span>
            ·{' '}
            {f.estimateKept
              ? 'when it was added'
              : rate
                ? `1 ${form.originalCurrency} = ${scaledToDecimal(rate.rateScaled, 4)} ${f.currency}${
                    rate.rateDate ? ` · ${shortDate(rate.rateDate)}` : ''
                  }`
                : f.fxRate.isPending
                  ? 'Getting the rate…'
                  : 'No exchange rate available'}
          </span>
          <span aria-hidden>·</span>
          <button type="button" className={LINK_BUTTON} onClick={f.enterCharge}>
            Actual charge
            <ChevronRightIcon aria-hidden className="size-4" />
          </button>
        </p>
      ) : (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`${uid}-actual-charge`}>Actual charge</Label>
            {f.estimate ? (
              <button
                type="button"
                className={cn(LINK_BUTTON, 'text-footnote')}
                onClick={f.backToEstimate}
              >
                Use estimate
              </button>
            ) : null}
          </div>
          <MoneyInput
            id={`${uid}-actual-charge`}
            currency={f.currency}
            placeholder={f.estimate ?? '0'}
            value={form.amount}
            onValueChange={f.changeCharge}
            aria-invalid={Boolean(errors.amount)}
            aria-describedby={`${uid}-actual-charge-hint`}
          />
          <p id={`${uid}-actual-charge-hint`} className="text-footnote text-muted-foreground">
            What {f.from?.name ?? 'the account'} was charged, in {f.currency}.
          </p>
        </div>
      )}
      {f.estimating && errors.amount ? <FieldError>{errors.amount}</FieldError> : null}
    </div>
  );
}

/** The rate that values the foreign side in the base currency (SPEC §6.3), and Change rate. */
function BaseRate({ f }: { f: Model }) {
  const uid = useId();
  const { form, errors, rateCurrency, base, current, shownRate } = f;
  if (rateCurrency === null) return null;
  if (f.rateOpen) {
    return (
      <div className="space-y-1.5">
        <Label htmlFor={`${uid}-base-rate`}>
          1 {rateCurrency} in {base}
        </Label>
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-medium text-muted-foreground">
            {base}
          </span>
          <Input
            id={`${uid}-base-rate`}
            inputMode="decimal"
            autoComplete="off"
            placeholder={current.data ? scaledToDecimal(current.data.rateScaled, 4) : '0'}
            className="pl-14 tabular-nums"
            value={form.baseRateFor === rateCurrency ? form.baseRate : ''}
            aria-invalid={Boolean(errors.baseRate)}
            aria-describedby={`${uid}-base-rate-hint`}
            onChange={(e) => f.changeRate(e.target.value)}
          />
        </div>
        <FieldError>{errors.baseRate}</FieldError>
        <p id={`${uid}-base-rate-hint`} className="text-footnote text-muted-foreground">
          {current.data && !current.data.fresh
            ? `The last rate, ${scaledToDecimal(current.data.rateScaled, 4)} on ${current.data.rateDate}, is over 7 days old.`
            : shownRate !== null
              ? `Leave empty to use ${scaledToDecimal(shownRate, 4)}.`
              : 'No exchange rate is available right now.'}
        </p>
      </div>
    );
  }
  return (
    <p className="text-footnote text-muted-foreground" data-testid="base-rate">
      {shownRate === null
        ? 'Getting the exchange rate…'
        : `In ${base} at 1 ${rateCurrency} = ${scaledToDecimal(shownRate, 4)} ${base}${
            f.storedRate !== null
              ? ' (saved with this transaction)'
              : f.freshRate
                ? ` (rate of ${f.freshRate.rateDate})`
                : ''
          }`}
      {shownRate === null ? null : (
        <button type="button" className={cn(LINK_BUTTON, 'ml-2')} onClick={f.openRate}>
          Change rate
        </button>
      )}
    </p>
  );
}
