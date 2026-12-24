/**
 * Owed in the Add and Edit form (SPEC §6.2 *Owed*, Phase 15), in its own chunk: somebody else's
 * part of a payment, what a repayment brings beyond what they owe, and the sheet that picks a
 * person. The state and rules are in use-transaction-form.ts and lib/owed-form.ts.
 */
import { evaluateAmount, formatMoney, OWED_WORDS, owedState } from '@mm/core';
import { HandCoinsIcon, PlusIcon, SearchIcon, XIcon } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { InstitutionLogo } from '@/components/institution-logo';
import { FieldError } from '@/components/states';
import { fieldClass, Input } from '@/components/ui/input';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { groupTyped, sumResult, ungroupTyped } from '@/lib/amount-keys';
import { useGrouping, useMoney } from '@/lib/format';
import { balanceWithout, newBalance } from '@/lib/owed-form';
import { owedPeople, searchPeople } from '@/lib/owed-people';
import { owingBalances } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';
import { AccountChip } from './account-sheet';
import type { FormModel } from './use-transaction-form';

const CARD = 'flex flex-col gap-3 rounded-2xl bg-card p-4 pointer-fine:border';

/**
 * Someone owes me part of this, on an expense; Part of this pays back what I'm owed, on an income:
 * who, how much, what for, and what is left as the owner's own.
 */
export function OwedPart({
  f,
  amountId,
  pad,
  active,
  onPickPerson,
  onRemove,
}: {
  f: FormModel;
  /** The amount's id: the form focuses it once somebody is picked. */
  amountId: string;
  /** Touch screens: the form's keypad types into the amount. */
  pad: boolean;
  /** The keypad is typing into it. */
  active: boolean;
  onPickPerson: () => void;
  onRemove: () => void;
}) {
  const uid = useId();
  const money = useMoney();
  const { part, errors, form, partCurrency, partAccount, total } = f;
  const ref = useRef<HTMLElement>(null);
  // The keypad takes room at the bottom, and an error may be out of view.
  const error = errors.part ?? errors['part.accountId'] ?? errors['part.amount'];
  useEffect(() => {
    if (active || error) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [active, error]);
  if (!part) return null;
  const income = form.type === 'income';
  const amountError =
    errors['part.amount'] ??
    (f.partOver && total !== null ? `More than the payment (${money(total, partCurrency)})` : null);
  const own = total !== null && f.partMinor !== null && !f.partOver ? total - f.partMinor : null;
  return (
    <section ref={ref} aria-label={partTitle(income)} data-testid="owed-part" className={CARD}>
      <div className="flex items-center gap-2">
        <HandCoinsIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        <p aria-hidden className="min-w-0 flex-1 font-medium">
          {partTitle(income)}
        </p>
        <button
          type="button"
          aria-label={income ? 'Remove the part paid back' : 'Remove the owed part'}
          onClick={onRemove}
          className="-my-2 -mr-2.5 inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed pointer-fine:size-9"
        >
          <XIcon aria-hidden className="size-5" />
        </button>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <AccountChip
            label={income ? 'Paid back by' : 'Owed by'}
            account={
              part.person
                ? (partAccount ?? newBalance(part.newId, part.person, partCurrency, form.date))
                : undefined
            }
            onClick={onPickPerson}
            invalid={Boolean(errors['part.accountId'])}
            describedBy={`${uid}-who`}
          />
          <PartAmount
            id={amountId}
            label={income ? 'How much is paid back' : 'How much is owed'}
            value={part.amount}
            start={f.partStartText}
            onValueChange={(amount) => f.changePart({ amount })}
            currency={partCurrency}
            pad={pad}
            active={active}
            invalid={Boolean(amountError)}
            describedBy={`${uid}-amount ${uid}-own`}
          />
        </div>
        <FieldError id={`${uid}-who`}>{errors['part.accountId'] ?? errors.part}</FieldError>
        <FieldError id={`${uid}-amount`}>{amountError}</FieldError>
        {part.person && !partAccount ? (
          <p className="text-footnote text-muted-foreground">
            Starts a balance in {partCurrency} for {part.person}
            {income && f.partMinor ? `, at ${money(-f.partMinor, partCurrency)}: you owe them` : ''}
            .
          </p>
        ) : income && partAccount ? (
          <p className="text-footnote text-muted-foreground" data-testid="part-held">
            {f.partHeld > 0
              ? `${partAccount.name} owes you ${money(f.partHeld, partCurrency)}.`
              : `${partAccount.name} owes you nothing in ${partCurrency} now.`}
          </p>
        ) : null}
      </div>

      {income ? null : (
        <div>
          <Input
            aria-label="What it’s for (optional)"
            placeholder="What it’s for, e.g. Deposit, Rent Jan–Mar"
            autoComplete="off"
            maxLength={500}
            value={part.note}
            onChange={(e) => f.changePart({ note: e.target.value })}
          />
          <FieldError>{errors['part.note']}</FieldError>
        </div>
      )}

      {own !== null ? (
        <p id={`${uid}-own`} data-testid="own-amount" className="text-subhead">
          Your {income ? 'income' : 'expense'}:{' '}
          <span
            className={cn('font-semibold tabular-nums', income && own > 0 && 'text-income-strong')}
          >
            {money(own, partCurrency)}
          </span>
        </p>
      ) : null}
      {f.savedAs === 'repaid' && part.person ? (
        <p data-testid="saved-as-transfer" className="text-footnote text-muted-foreground">
          All of it pays you back: this is saved as a transfer from {part.person}, not as income.
        </p>
      ) : null}
      {income ? <OwedBelow f={f} /> : null}
    </section>
  );
}

const partTitle = (income: boolean) =>
  income ? 'Part of this pays back what I’m owed' : 'Someone owes me part of this';

/**
 * The part's amount. Empty, it shows what it follows (all of the payment, or what they owe) as its
 * value, so typing replaces it; a sum can start from it ("÷2" is half). The form's keypad types
 * into it on touch screens, as into the payment's amount.
 */
function PartAmount({
  id,
  label,
  value,
  start,
  onValueChange,
  currency,
  pad,
  active,
  invalid,
  describedBy,
}: {
  id: string;
  label: string;
  value: string;
  start: string;
  onValueChange: (value: string) => void;
  currency: string;
  pad: boolean;
  active: boolean;
  invalid: boolean;
  describedBy: string;
}) {
  const grouping = useGrouping();
  const result = sumResult(value, currency, grouping);

  function type(text: string) {
    const next = ungroupTyped(text);
    // "/2" typed into the empty field is a sum on what it shows.
    onValueChange(value === '' && /^[-−+*×/÷]/.test(next) ? start + next : pad ? next : text);
  }
  function finish() {
    if (pad || value.trim() === '') return;
    const r = evaluateAmount(value, currency, { allowZero: true });
    if (!r.ok) return;
    onValueChange(
      formatMoney(r.minor, currency, {
        grouping,
        symbol: false,
        alwaysShowDecimals: !r.isExpression && /\.\d/.test(value),
      }),
    );
  }
  return (
    <div
      className={cn(
        fieldClass,
        'min-w-36 flex-1 basis-36 items-center gap-2 px-0 focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 has-aria-invalid:border-destructive',
        active && 'bg-muted/60',
      )}
    >
      <span className="shrink-0 pl-3 text-sm font-medium text-muted-foreground">{currency}</span>
      {result !== null ? (
        <span className="shrink-0 text-footnote text-muted-foreground tabular-nums">
          = {result}
        </span>
      ) : null}
      <input
        id={id}
        data-keypad="part"
        type="text"
        aria-label={label}
        inputMode={pad ? 'none' : 'decimal'}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        placeholder={start === '' ? '0' : groupTyped(start, grouping)}
        value={pad ? groupTyped(value, grouping) : value}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onChange={(e) => type(e.target.value)}
        onFocus={() => {
          if (!pad) onValueChange(ungroupTyped(value));
        }}
        onBlur={finish}
        className={cn(
          '-my-px h-[calc(100%+2px)] min-w-0 flex-1 bg-transparent pr-3 text-right tabular-nums outline-none',
          start === '' ? 'placeholder:text-muted-foreground' : 'placeholder:text-foreground',
          pad && 'caret-transparent',
          invalid && 'text-destructive',
        )}
      />
    </div>
  );
}

/** Got paid back with more than they owe: what the rest is. Asked before saving. */
export function OwedSurplus({ f, onChosen }: { f: FormModel; onChosen: () => void }) {
  const money = useMoney();
  const { surplus, from, currency, form, errors } = f;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (errors.rest) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [errors.rest]);
  if (!surplus || !from) return null;
  const rest = money(surplus.rest, currency);
  return (
    <div ref={ref} data-testid="owed-surplus" className={CARD}>
      <p>
        {from.name} owes you {money(surplus.held, currency)}. What is the other{' '}
        <span className="font-semibold tabular-nums">{rest}</span>?
      </p>
      <SegmentedControl<FormModel['form']['rest']>
        aria-label={`What the other ${rest} is`}
        value={form.rest}
        onChange={(v) => {
          if (!v) return;
          f.changeRest(v);
          onChosen();
        }}
        options={[
          { value: 'income', label: 'Income' },
          { value: 'theirs', label: 'Keep it as theirs' },
        ]}
      />
      <FieldError>{errors.rest}</FieldError>
      {form.rest === 'income' ? (
        <p data-testid="own-amount" className="text-subhead">
          Your income: <span className="font-semibold text-income-strong tabular-nums">{rest}</span>
        </p>
      ) : null}
      <OwedBelow f={f} />
    </div>
  );
}

/** More is taken than the balance holds: allowed, and said. */
export function OwedBelow({ f }: { f: FormModel }) {
  const money = useMoney();
  if (!f.below) return null;
  const { account, balance } = f.below;
  return (
    <p data-testid="owed-below" className="text-footnote text-muted-foreground">
      {account.name} will be at {money(balance, account.currency)}: you owe them.
    </p>
  );
}

/** Whose part it is, who is lent to, or which balance is repaid. */
export type PersonFor = 'part' | 'lend' | 'repay';

const SHEET_TITLE: Record<PersonFor, string> = {
  part: 'Who owes you?',
  lend: 'Lend to',
  repay: 'Who paid you back?',
};

/**
 * Pick a person or company (SPEC §6.2 *Owed*): everyone with an open Owed balance and what they
 * owe, or a new name. ↑ ↓ move and Enter picks, as in the category search. A sheet on phones.
 */
export function PersonSheet({
  f,
  purpose,
  open,
  onOpenChange,
  onClosed,
  coarse,
}: {
  f: FormModel;
  purpose: PersonFor;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Once it has closed: whether somebody was picked. */
  onClosed: (picked: boolean) => void;
  coarse: boolean;
}) {
  const money = useMoney();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [picked, setPicked] = useState(false);
  const { accounts: known, existing, form } = f;
  const people = useMemo(() => {
    // Without the payment being edited, as in the form.
    const accounts = known.map((a) => ({ ...a, balance: balanceWithout(a, existing) }));
    const words = (balance: number, currency: string) =>
      balance === 0
        ? OWED_WORDS.settled
        : `${OWED_WORDS[owedState(balance)]} ${money(Math.abs(balance), currency)}`;
    return purpose === 'repay'
      ? owingBalances(accounts).map((a) => ({
          key: a.id,
          name: a.name,
          detail: words(a.balance, a.currency),
        }))
      : owedPeople(accounts, purpose === 'part' ? form.accountId : undefined).map((p) => ({
          key: p.name,
          name: p.name,
          detail: p.balances.map((b) => words(b.balance, b.currency)).join(' · '),
        }));
  }, [known, existing, form.accountId, purpose, money]);
  const { found, newName } = searchPeople(people, query);
  const options = [
    ...found,
    ...(newName && purpose !== 'repay' ? [{ key: newName, name: newName, detail: null }] : []),
  ];
  const current = Math.min(active, options.length - 1);
  const title =
    purpose === 'part' && form.type === 'income' ? SHEET_TITLE.repay : SHEET_TITLE[purpose];

  function choose(index: number) {
    const option = options[index];
    if (!option) return;
    setPicked(true);
    if (purpose === 'part') f.pickPerson(option.name);
    else if (purpose === 'lend') f.lendTo(option.name);
    else f.repayFrom(option.key);
    onOpenChange(false);
  }

  return (
    <ResponsivePanel
      open={open}
      onOpenChange={onOpenChange}
      onClosed={() => {
        setQuery('');
        setActive(0);
        setPicked(false);
        onClosed(picked);
      }}
      detents="medium-large"
    >
      {/* On a phone the keyboard would cover the list, so it waits for a tap unless it's empty. */}
      <PanelContent
        {...(!coarse || people.length === 0 ? { initialFocus: inputRef } : {})}
        // What opened it may be gone by then: the form puts the focus on what took its place.
        finalFocus={purpose !== 'part'}
      >
        <PanelHeader>
          <PanelTitle>{title}</PanelTitle>
          <PanelDescription className="sr-only">
            {purpose === 'repay' ? 'Pick the balance.' : 'Pick a person or company, or a new name.'}
          </PanelDescription>
        </PanelHeader>
        <div className="relative">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={inputRef}
            role="combobox"
            aria-label="Name"
            aria-autocomplete="list"
            aria-expanded={options.length > 0}
            aria-controls={listId}
            aria-activedescendant={options.length > 0 ? `${listId}-${current}` : undefined}
            placeholder={
              purpose === 'repay'
                ? 'Search'
                : people.length > 0
                  ? 'Search or type a new name'
                  : 'Name of a person or company'
            }
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="done"
            maxLength={60}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              const n = options.length;
              if (e.key === 'ArrowDown' && n > 0) setActive((current + 1) % n);
              else if (e.key === 'ArrowUp' && n > 0) setActive((current - 1 + n) % n);
              else if (e.key === 'Enter') choose(current);
              else if (e.key === 'Escape' && query) {
                // Clears the text first; the next Esc closes the sheet.
                e.stopPropagation();
                setQuery('');
              } else return;
              e.preventDefault();
            }}
            className="pl-9"
          />
        </div>
        {options.length > 0 ? (
          <ul
            id={listId}
            role="listbox"
            aria-label="People and companies"
            // The sheet takes a mouse's press on anything that isn't a button for a drag.
            data-base-ui-swipe-ignore
            className="shrink-0 overflow-hidden rounded-2xl bg-card py-1 text-card-foreground pointer-fine:rounded-xl pointer-fine:border"
          >
            {options.map((o, i) => (
              <li
                key={o.key}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === current}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(i)}
                className={cn(
                  'flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2 text-body pointer-fine:min-h-10 pointer-fine:px-3',
                  i === current && (!coarse || query) && 'bg-accent',
                  coarse && 'active:bg-accent',
                )}
              >
                {o.detail === null ? (
                  <>
                    <PlusIcon aria-hidden className="mx-1.5 size-5 shrink-0 text-primary" />
                    <span className="min-w-0 truncate">New: {o.name}</span>
                  </>
                ) : (
                  <>
                    <InstitutionLogo
                      account={{ type: 'lent', institution: null, name: o.name }}
                      size={32}
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate">{o.name}</span>
                      <span className="truncate text-subhead text-muted-foreground tabular-nums">
                        {o.detail}
                      </span>
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : purpose === 'repay' || query ? (
          <p className="px-1 text-sm text-muted-foreground">Nobody by that name.</p>
        ) : null}
      </PanelContent>
    </ResponsivePanel>
  );
}
