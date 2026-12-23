import { parseAmount, toDecimalString } from '@mm/core';
import { typesFor, type StatementDraft } from '@mm/parsers/statements';
import { useId, useState } from 'react';
import { MoneyInput } from '@/components/money-input';
import { FieldError } from '@/components/states';
import { AccountChip, AccountSheet } from '@/components/transaction-form/account-sheet';
import { CategoryPicker } from '@/components/transaction-form/category-picker';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/input';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { suggestedCategories } from '@/lib/categories';
import { useMoney } from '@/lib/format';
import { TXN_TYPE_LABEL } from '@/lib/labels';
import { useLayout } from '@/lib/layout';
import { editType, withEdits, type Review, type ViewRow } from '@/lib/statements';

/**
 * One row's details before it is added (SPEC §6.8): type, category or other account, merchant,
 * date and note. The amount is the bank's and stays. Changes apply as they are made; closing
 * the sheet keeps them, as nothing is saved before Add.
 */
export function RowSheet({
  v,
  review,
  open,
  onOpenChange,
  onEdit,
}: {
  v: ViewRow;
  review: Review;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (patch: Partial<StatementDraft>) => void;
}) {
  return (
    <ResponsivePanel open={open} onOpenChange={onOpenChange}>
      <PanelContent>
        {v.draft && 'draft' in v.r ? (
          <Fields
            key={v.key}
            v={v}
            draft={v.draft}
            suggested={v.r.draft}
            review={review}
            onEdit={onEdit}
            onDone={() => onOpenChange(false)}
          />
        ) : null}
      </PanelContent>
    </ResponsivePanel>
  );
}

function Fields({
  v,
  draft,
  suggested,
  review,
  onEdit,
  onDone,
}: {
  v: ViewRow;
  draft: StatementDraft;
  suggested: StatementDraft;
  review: Review;
  onEdit: (patch: Partial<StatementDraft>) => void;
  onDone: () => void;
}) {
  const uid = useId();
  const money = useMoney();
  const desktop = useLayout().layout === 'desktop';
  const { account, accounts, categories, ledger } = review;
  const { row } = v.r;
  const [expanded, setExpanded] = useState(false);
  const [date, setDate] = useState(draft.date);
  const dateProblem = review.dateProblem(date);
  const other = accounts.find((a) => a.id === draft.otherAccountId);
  const foreign = other && other.currency !== account.currency ? other.currency : null;
  const [picking, setPicking] = useState(false);
  const isTransfer = draft.type === 'transfer';
  const isTrade = draft.type === 'investment' || draft.type === 'redemption';
  const recent = [...ledger.values()].map((t) => t.categoryId);

  return (
    <>
      <PanelHeader>
        <PanelTitle className="tabular-nums">
          {row.amount > 0 ? '+' : '−'}
          {money(Math.abs(row.amount), account.currency)}
        </PanelTitle>
        <PanelDescription>
          {row.amount > 0 ? 'Into' : 'Out of'} {account.name}. The amount is the bank’s and can’t be
          changed.
        </PanelDescription>
      </PanelHeader>
      <SegmentedControl
        aria-label="Type"
        className="w-full shrink-0"
        value={draft.type}
        onChange={(type) => onEdit(editType(draft, withEdits(suggested), type))}
        options={typesFor(row.amount).map((t) => ({ value: t, label: TXN_TYPE_LABEL[t] }))}
      />
      {isTransfer ? (
        <div className="flex">
          <AccountChip
            label={row.amount > 0 ? 'From' : 'To'}
            account={other}
            onClick={() => setPicking(true)}
            invalid={!other}
          />
        </div>
      ) : isTrade ? (
        <p className="text-subhead text-muted-foreground">
          A purchase or sale of a holding is added with its holding: close this and use the link on
          the row.
        </p>
      ) : (
        <CategoryPicker
          type={draft.type}
          categories={categories}
          value={draft.categoryId}
          onChange={(categoryId) => onEdit({ categoryId })}
          suggested={suggestedCategories(categories, draft.type, recent, suggested.categoryId)}
          expanded={desktop || expanded}
          onExpandedChange={setExpanded}
          search={desktop}
        />
      )}
      {foreign ? (
        <OtherAmount
          key={other!.id}
          label={`${row.amount > 0 ? 'Sent from' : 'Received in'} ${other!.name}`}
          currency={foreign}
          minor={draft.otherAmount}
          onChange={(minor) => onEdit({ otherAmount: minor })}
        />
      ) : null}
      {isTransfer || isTrade ? null : (
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-merchant`}>Merchant</Label>
          <Input
            id={`${uid}-merchant`}
            maxLength={100}
            autoComplete="off"
            value={draft.merchant ?? ''}
            onChange={(e) => onEdit({ merchant: e.target.value || null })}
          />
        </div>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-date`}>Date</Label>
        <Input
          id={`${uid}-date`}
          type="date"
          value={date}
          aria-invalid={dateProblem !== null}
          aria-describedby={dateProblem ? `${uid}-date-error` : undefined}
          onChange={(e) => {
            const picked = e.target.value;
            setDate(picked);
            if (review.dateProblem(picked) === null) onEdit({ date: picked });
          }}
        />
        <FieldError id={`${uid}-date-error`}>
          {dateProblem ? `${dateProblem}. The row keeps its date.` : null}
        </FieldError>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${uid}-note`}>Note</Label>
        <Textarea
          id={`${uid}-note`}
          maxLength={500}
          value={draft.note ?? ''}
          onChange={(e) => onEdit({ note: e.target.value || null })}
        />
      </div>
      {/* The note starts as the bank's text: not shown twice. */}
      {draft.note !== row.description || row.refs[0] ? (
        <div className="space-y-1 rounded-xl bg-muted/50 px-4 py-3">
          <p className="text-footnote font-medium text-muted-foreground">On the statement</p>
          {draft.note !== row.description ? (
            <p className="text-subhead break-words">{row.description}</p>
          ) : null}
          {row.refs[0] ? (
            <p className="text-footnote break-all text-muted-foreground">Reference {row.refs[0]}</p>
          ) : null}
        </div>
      ) : null}
      <Button size="lg" className="w-full shrink-0" onClick={onDone}>
        Done
      </Button>
      <OtherAccountSheet
        open={picking}
        onOpenChange={setPicking}
        v={v}
        review={review}
        onEdit={onEdit}
      />
    </>
  );
}

/** A transfer between currencies: what the other account's bank recorded. */
function OtherAmount({
  label,
  currency,
  minor,
  onChange,
}: {
  label: string;
  currency: string;
  minor: number | null;
  onChange: (minor: number | null) => void;
}) {
  const id = useId();
  const [text, setText] = useState(() => (minor === null ? '' : toDecimalString(minor, currency)));
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <MoneyInput
        id={id}
        currency={currency}
        value={text}
        onValueChange={(value) => {
          setText(value);
          const parsed = parseAmount(value, currency);
          onChange(parsed.ok && parsed.minor > 0 ? parsed.minor : null);
        }}
      />
    </div>
  );
}

/** The other own account of a transfer: any that was open and shown on the row's day. */
export function OtherAccountSheet({
  open,
  onOpenChange,
  v,
  review,
  onEdit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  v: ViewRow;
  review: Review;
  onEdit: (patch: Partial<StatementDraft>) => void;
}) {
  const date = v.draft?.date ?? v.r.row.date;
  return (
    <AccountSheet
      open={open}
      onOpenChange={onOpenChange}
      title={v.r.row.amount > 0 ? 'From' : 'To'}
      accounts={review.accounts.filter(
        (a) =>
          a.id !== review.account.id &&
          a.status === 'active' &&
          !a.hideBalance &&
          a.openingDate <= date,
      )}
      value={v.draft?.otherAccountId ?? ''}
      onSelect={(otherAccountId) => onEdit({ otherAccountId, otherAmount: null })}
    />
  );
}
