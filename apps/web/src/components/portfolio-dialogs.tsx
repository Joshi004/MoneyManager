/**
 * The portfolio's dialogs (SPEC §6.6 "Portfolio screen", v0.13): add or edit an instrument,
 * add or edit a folio, enter a price, and add or edit a trade without a transaction (opening,
 * split or bonus, correction). Amounts and prices are parsed by packages/core (R13). On U3's
 * parts (UX_PLAN U12.6): a sheet on the phone and a dialog from 640 px, the type as a segmented
 * control, a trade's kind as chips, optional fields marked, a full-width primary button.
 */
import {
  EQUITY_SECTORS,
  formatPrice,
  formatQuantity,
  parseAmount,
  parsePrice,
  parseQuantity,
  parseRatioNote,
  quantityValue,
  todayLocal,
  toDecimalString,
  type InstrumentDetail,
  type InstrumentType,
  type ManualTradeCreate,
  type TradeView,
} from '@mm/core';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { FieldError } from '@/components/states';
import { Button } from '@/components/ui/button';
import { RadioChips } from '@/components/ui/chip';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  ApiError,
  useCreateFolio,
  useCreateInstrument,
  useCreateTrade,
  useSetPrice,
  useUpdateFolio,
  useUpdateInstrument,
  useUpdateTrade,
} from '@/data';
import { useUnits } from '@/lib/format';
import { useDirty } from '@/lib/use-dirty';

type Errors = Record<string, string | undefined>;

/** Field errors from the API go next to their field; anything else is a toast. */
function showError(err: unknown, fields: readonly string[], setErrors: (e: Errors) => void) {
  if (err instanceof ApiError && err.field && fields.includes(err.field)) {
    setErrors({ [err.field]: err.message });
  } else {
    toast.error(err instanceof Error ? err.message : 'Could not save');
  }
}

const FUND_CATEGORIES = [
  'Flexi Cap',
  'Large Cap',
  'Large & Mid Cap',
  'Mid Cap',
  'Small Cap',
  'Multi Cap',
  'Focused',
  'Value',
  'ELSS',
  'Index',
  'Sectoral',
  'Hybrid',
  'Debt',
];

function Field({
  id,
  label,
  optional = false,
  error,
  children,
}: {
  id: string;
  label: string;
  /** "(optional)", muted, after the label. */
  optional?: boolean;
  error?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {optional ? <span className="font-normal text-muted-foreground"> (optional)</span> : null}
      </Label>
      {children}
      <FieldError>{error}</FieldError>
    </div>
  );
}

// ── Instrument ────────────────────────────────────────────────────────────────────────────────

export function InstrumentDialog({
  instrument,
  open,
  onOpenChange,
}: {
  /** Editing; omitted to add one. */
  instrument?: InstrumentDetail['instrument'];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const create = useCreateInstrument();
  const update = useUpdateInstrument();
  const [errors, setErrors] = useState<Errors>({});
  const [form, setForm] = useState(() => ({
    type: (instrument?.type ?? 'equity') as InstrumentType,
    name: instrument?.name ?? '',
    symbol: instrument?.symbol ?? '',
    amfiCode: instrument?.amfiCode ?? '',
    sector: instrument?.sector ?? '',
    platform: '',
    notes: instrument?.notes ?? '',
  }));
  const dirty = useDirty(form);
  const set = (key: keyof typeof form, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const equity = form.type === 'equity';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: Errors = {};
    if (!form.name.trim()) next.name = 'Name is required';
    if (equity && !form.symbol.trim()) next.symbol = 'Enter the NSE symbol';
    if (!equity && !/^\d{3,8}$/.test(form.amfiCode.trim()))
      next.amfiCode = 'Use the AMFI scheme code, e.g. 122639';
    if (!form.sector.trim()) next.sector = equity ? 'Choose a sector' : 'Enter the fund category';
    if (!instrument && !form.platform.trim()) next.platform = 'Enter the platform, e.g. Zerodha';
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    const ids = equity ? { symbol: form.symbol } : { amfiCode: form.amfiCode };
    try {
      if (instrument) {
        await update.mutateAsync({
          id: instrument.id,
          name: form.name,
          sector: form.sector,
          notes: form.notes,
          ...ids,
        });
        toast.success('Saved');
        onOpenChange(false);
      } else {
        const created = await create.mutateAsync({
          type: form.type,
          name: form.name,
          sector: form.sector,
          notes: form.notes,
          platform: form.platform,
          ...ids,
        });
        toast.success(`${created.instrument.name} added`);
        // Replaces the dialog's own history entry (Back closes a dialog), so Back from the new
        // instrument's page returns to the list. The dialog stays open until the route change
        // unmounts it: closing it first would pop the entry before the router replaces it.
        navigate(`/investments/${created.instrument.id}`, { replace: true });
      }
    } catch (err) {
      showError(err, ['name', 'symbol', 'amfiCode', 'sector', 'platform'], setErrors);
    }
  }

  return (
    <Dialog open={open} dirty={dirty} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{instrument ? 'Edit instrument' : 'Add instrument'}</DialogTitle>
          {instrument?.imported ? (
            <DialogDescription>
              From the portfolio import: a re-run of the import before go-live replaces these
              details.
            </DialogDescription>
          ) : null}
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          {instrument ? null : (
            <SegmentedControl
              aria-label="Type"
              className="w-full"
              value={form.type}
              onChange={(t) => {
                set('type', t);
                set('sector', '');
              }}
              options={[
                { value: 'equity', label: 'Stock' },
                { value: 'mf', label: 'Mutual fund' },
              ]}
            />
          )}
          <Field id="ins-name" label="Name" error={errors.name}>
            <Input
              id="ins-name"
              value={form.name}
              maxLength={80}
              placeholder={equity ? 'e.g. Reliance Industries' : 'e.g. Parag Parikh Flexi Cap'}
              aria-invalid={Boolean(errors.name)}
              onChange={(e) => set('name', e.target.value)}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            {equity ? (
              <Field id="ins-symbol" label="NSE symbol" error={errors.symbol}>
                <Input
                  id="ins-symbol"
                  value={form.symbol}
                  maxLength={20}
                  autoCapitalize="characters"
                  className="uppercase"
                  aria-invalid={Boolean(errors.symbol)}
                  onChange={(e) => set('symbol', e.target.value.toUpperCase())}
                />
              </Field>
            ) : (
              <Field id="ins-amfi" label="AMFI code" error={errors.amfiCode}>
                <Input
                  id="ins-amfi"
                  value={form.amfiCode}
                  inputMode="numeric"
                  maxLength={8}
                  aria-invalid={Boolean(errors.amfiCode)}
                  onChange={(e) => set('amfiCode', e.target.value)}
                />
              </Field>
            )}
            {equity ? (
              <Field id="ins-sector" label="Sector" error={errors.sector}>
                <NativeSelect
                  id="ins-sector"
                  value={form.sector}
                  aria-invalid={Boolean(errors.sector)}
                  onChange={(e) => set('sector', e.target.value)}
                >
                  <option value="">Choose…</option>
                  {EQUITY_SECTORS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            ) : (
              <Field id="ins-category" label="Category" error={errors.sector}>
                <Input
                  id="ins-category"
                  list="fund-categories"
                  value={form.sector}
                  maxLength={40}
                  aria-invalid={Boolean(errors.sector)}
                  onChange={(e) => set('sector', e.target.value)}
                />
                <datalist id="fund-categories">
                  {FUND_CATEGORIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </Field>
            )}
          </div>
          {instrument ? null : (
            <Field id="ins-platform" label="Held on (platform)" error={errors.platform}>
              <Input
                id="ins-platform"
                value={form.platform}
                maxLength={40}
                placeholder="e.g. Zerodha, Groww"
                aria-invalid={Boolean(errors.platform)}
                onChange={(e) => set('platform', e.target.value)}
              />
            </Field>
          )}
          <Field id="ins-notes" label="Notes" optional error={errors.notes}>
            <Textarea
              id="ins-notes"
              value={form.notes}
              maxLength={500}
              rows={2}
              onChange={(e) => set('notes', e.target.value)}
            />
          </Field>
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={create.isPending || update.isPending}
          >
            {instrument ? 'Save' : 'Add instrument'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── Folio ─────────────────────────────────────────────────────────────────────────────────────

export interface FolioEdit {
  id: string;
  platform: string;
  folioNumber: string | null;
  status: 'active' | 'inactive';
}

export function FolioDialog({
  instrumentId,
  folio,
  open,
  onOpenChange,
}: {
  instrumentId: string;
  folio?: FolioEdit | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const create = useCreateFolio();
  const update = useUpdateFolio();
  const [errors, setErrors] = useState<Errors>({});
  const [form, setForm] = useState({
    platform: folio?.platform ?? '',
    folioNumber: folio?.folioNumber ?? '',
    status: folio?.status ?? ('active' as 'active' | 'inactive'),
  });
  const dirty = useDirty(form);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.platform.trim()) {
      setErrors({ platform: 'Enter the platform, e.g. Zerodha' });
      return;
    }
    try {
      if (folio) await update.mutateAsync({ id: folio.id, ...form });
      else await create.mutateAsync({ instrumentId, ...form });
      toast.success(folio ? 'Folio saved' : `${form.platform.trim()} folio added`);
      onOpenChange(false);
    } catch (err) {
      showError(err, ['platform', 'folioNumber'], setErrors);
    }
  }

  return (
    <Dialog open={open} dirty={dirty} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{folio ? 'Edit folio' : 'Add folio'}</DialogTitle>
          <DialogDescription>
            Where it is held. An inactive folio stays held and counted, but takes no new money.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field id="folio-platform" label="Platform" error={errors.platform}>
            <Input
              id="folio-platform"
              value={form.platform}
              maxLength={40}
              aria-invalid={Boolean(errors.platform)}
              onChange={(e) => {
                setForm((f) => ({ ...f, platform: e.target.value }));
                setErrors({});
              }}
            />
          </Field>
          <Field id="folio-number" label="Folio number" optional error={errors.folioNumber}>
            <Input
              id="folio-number"
              value={form.folioNumber}
              maxLength={40}
              onChange={(e) => setForm((f) => ({ ...f, folioNumber: e.target.value }))}
            />
          </Field>
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              className="size-5"
              checked={form.status === 'active'}
              onChange={(e) =>
                setForm((f) => ({ ...f, status: e.target.checked ? 'active' : 'inactive' }))
              }
            />
            Active: takes new money
          </label>
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={create.isPending || update.isPending}
          >
            {folio ? 'Save' : 'Add folio'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── Price ─────────────────────────────────────────────────────────────────────────────────────

export function PriceDialog({
  instrumentId,
  currency,
  current,
  open,
  onOpenChange,
}: {
  instrumentId: string;
  currency: string;
  current: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const setPrice = useSetPrice();
  const [date, setDate] = useState(todayLocal());
  const [price, setPriceText] = useState(current === null ? '' : formatPrice(current));
  const dirty = useDirty({ date, price });
  const [errors, setErrors] = useState<Errors>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parsePrice(price);
    if (!parsed.ok) {
      setErrors({ price: parsed.error });
      return;
    }
    try {
      await setPrice.mutateAsync({ instrumentId, date, price: parsed.price });
      toast.success('Price saved');
      onOpenChange(false);
    } catch (err) {
      showError(err, ['price', 'date'], setErrors);
    }
  }

  return (
    <Dialog open={open} dirty={dirty} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit price</DialogTitle>
          <DialogDescription>
            The price on a day, in {currency}. It replaces any price for that day; the latest price
            values the holding.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="grid grid-cols-2 gap-3">
            <Field id="price-value" label={`Price (${currency})`} error={errors.price}>
              <Input
                id="price-value"
                inputMode="decimal"
                value={price}
                aria-invalid={Boolean(errors.price)}
                onChange={(e) => {
                  setPriceText(e.target.value);
                  setErrors({});
                }}
              />
            </Field>
            <Field id="price-date" label="Date" error={errors.date}>
              <Input
                id="price-date"
                type="date"
                value={date}
                max={todayLocal()}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
          </div>
          <Button type="submit" size="lg" className="w-full" disabled={setPrice.isPending}>
            Save price
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── Trade without a transaction ───────────────────────────────────────────────────────────────

type TradeKindChoice = 'opening' | 'split' | 'bonus' | 'correction' | 'set';

const KIND_LABEL: Record<TradeKindChoice, string> = {
  opening: 'Opening',
  split: 'Split',
  bonus: 'Bonus',
  correction: 'Correction',
  set: 'Set to',
};

const KIND_HINT: Record<TradeKindChoice, string> = {
  opening: 'Units already held when the records start, at their average price.',
  split: 'Every “from” units become “to” units (1 → 5). The cost stays the same.',
  bonus: '“Get” new units for every “held” units (1 for 1 doubles the holding).',
  correction: 'Change the units or the cost by an amount (negative to reduce), with a reason.',
  set: 'The folio’s quantity and average price on the date (e.g. from Kite). The app records the change.',
};

/** Parse a signed decimal quantity, e.g. "-0.5". */
function parseSignedQuantity(text: string) {
  const t = text.trim();
  if (t === '' || t === '0') return { ok: true as const, quantity: 0 };
  const negative = t.startsWith('-');
  const parsed = parseQuantity(negative ? t.slice(1) : t);
  return parsed.ok
    ? { ok: true as const, quantity: negative ? -parsed.quantity : parsed.quantity }
    : parsed;
}

export function TradeDialog({
  detail,
  trade,
  open,
  onOpenChange,
}: {
  detail: InstrumentDetail;
  /** Editing a trade entered here; omitted to add one. */
  trade?: TradeView | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const create = useCreateTrade();
  const update = useUpdateTrade();
  const units = useUnits();
  const { instrument, holding } = detail;
  const folios = holding.folios;
  const unitWord = instrument.type === 'equity' ? 'shares' : 'units';
  // A demerger entered here is a correction marked as one (SPEC v0.18).
  const editKind: TradeKindChoice | undefined = trade
    ? trade.kind === 'opening'
      ? 'opening'
      : trade.adjustmentKind === 'demerger'
        ? 'correction'
        : ((trade.adjustmentKind ?? 'correction') as TradeKindChoice)
    : undefined;
  const [errors, setErrors] = useState<Errors>({});
  const ratioNote =
    trade && (editKind === 'split' || editKind === 'bonus') ? parseRatioNote(trade.notes) : null;
  const [form, setForm] = useState(() => ({
    kind: editKind ?? ('opening' as TradeKindChoice),
    folioId: trade?.folioId ?? folios.find((f) => f.status === 'active')?.folioId ?? '',
    date: trade?.date ?? todayLocal(),
    quantity:
      trade?.quantity !== undefined && trade.quantity !== null && editKind !== 'split'
        ? formatQuantity(trade.quantity)
        : '',
    price: trade?.price ? formatPrice(trade.price) : '',
    amount:
      trade && editKind === 'correction' ? toDecimalString(trade.amount, instrument.currency) : '',
    ratioFrom: String(ratioNote?.ratioFrom ?? 1),
    ratioTo: String(ratioNote?.ratioTo ?? (editKind === 'bonus' ? 1 : 2)),
    notes: ratioNote ? ratioNote.note : (trade?.notes ?? ''),
    demerger: trade?.adjustmentKind === 'demerger',
  }));
  const dirty = useDirty(form);
  const set = (key: Exclude<keyof typeof form, 'demerger'>, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const ratio = form.kind === 'split' || form.kind === 'bonus';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: Errors = {};
    if (!form.folioId) next.folioId = 'Choose the folio';
    if (!form.date) next.date = 'Choose a date';
    let body: ManualTradeCreate | undefined;
    const base = { folioId: form.folioId, date: form.date, notes: form.notes };
    if (form.kind === 'opening' || form.kind === 'set') {
      const q = parseQuantity(form.quantity);
      const p = parsePrice(form.price);
      if (!q.ok) next.quantity = q.error;
      if (!p.ok) next.price = p.error;
      if (q.ok && p.ok)
        body =
          form.kind === 'opening'
            ? { ...base, kind: 'opening', quantity: q.quantity, price: p.price }
            : {
                ...base,
                kind: 'set',
                quantity: q.quantity,
                cost: quantityValue(q.quantity, p.price, instrument.currency),
              };
    } else if (ratio) {
      const from = Number(form.ratioFrom);
      const to = Number(form.ratioTo);
      if (!Number.isInteger(from) || from < 1 || from > 1000)
        next.ratioFrom = 'A whole number, 1–1000';
      if (!Number.isInteger(to) || to < 1 || to > 1000) next.ratioTo = 'A whole number, 1–1000';
      if (!next.ratioFrom && !next.ratioTo)
        body = { ...base, kind: form.kind as 'split' | 'bonus', ratioFrom: from, ratioTo: to };
    } else {
      const q = parseSignedQuantity(form.quantity);
      const a = form.amount.trim()
        ? parseAmount(form.amount, instrument.currency, { allowNegative: true, allowZero: true })
        : ({ ok: true, minor: 0 } as const);
      if (!q.ok) next.quantity = q.error;
      if (!a.ok) next.amount = a.error;
      if (!form.notes.trim()) next.notes = 'Say what the correction is for';
      if (q.ok && a.ok && !next.notes)
        body = {
          ...base,
          kind: 'correction',
          quantity: q.quantity,
          amount: a.minor,
          demerger: form.demerger,
          notes: form.notes,
        };
    }
    setErrors(next);
    if (!body || Object.values(next).some(Boolean)) return;
    try {
      if (trade) await update.mutateAsync({ id: trade.id, ...body });
      else await create.mutateAsync(body);
      toast.success(
        trade
          ? 'Trade saved'
          : form.kind === 'set'
            ? 'Holding set'
            : `${KIND_LABEL[form.kind]} added`,
      );
      onOpenChange(false);
    } catch (err) {
      showError(
        err,
        ['folioId', 'date', 'quantity', 'price', 'amount', 'ratioFrom', 'ratioTo', 'notes'],
        setErrors,
      );
    }
  }

  return (
    <Dialog open={open} dirty={dirty} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{trade ? 'Edit trade' : 'Add trade'}</DialogTitle>
          <DialogDescription>
            For a buy or a sell, use Invest or Redeem: they move the money too.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          {trade ? null : (
            <RadioChips
              aria-label="Kind"
              value={form.kind}
              onChange={(k) => set('kind', k)}
              options={(Object.keys(KIND_LABEL) as TradeKindChoice[]).map((k) => ({
                value: k,
                label: KIND_LABEL[k],
              }))}
            />
          )}
          <p className="text-footnote text-muted-foreground">{KIND_HINT[form.kind]}</p>
          <div className="grid grid-cols-2 gap-3">
            <Field id="trade-folio" label="Folio" error={errors.folioId}>
              <NativeSelect
                id="trade-folio"
                value={form.folioId}
                disabled={Boolean(trade)}
                onChange={(e) => set('folioId', e.target.value)}
              >
                {folios.map((f) => (
                  <option key={f.folioId} value={f.folioId}>
                    {f.platform}
                    {f.status === 'inactive' ? ' (inactive)' : ''} ·{' '}
                    {units.quantity(f.position.quantity)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field id="trade-date" label={ratio ? 'Ex-date' : 'Date'} error={errors.date}>
              <Input
                id="trade-date"
                type="date"
                value={form.date}
                onChange={(e) => set('date', e.target.value)}
              />
            </Field>
          </div>
          {form.kind === 'opening' || form.kind === 'set' ? (
            <div className="grid grid-cols-2 gap-3">
              <Field
                id="trade-qty"
                label={
                  form.kind === 'set' ? `New quantity (${unitWord})` : `Quantity (${unitWord})`
                }
                error={errors.quantity}
              >
                <Input
                  id="trade-qty"
                  inputMode="decimal"
                  value={form.quantity}
                  aria-invalid={Boolean(errors.quantity)}
                  onChange={(e) => set('quantity', e.target.value)}
                />
              </Field>
              <Field
                id="trade-price"
                label={form.kind === 'set' ? 'New average price' : 'Average price'}
                error={errors.price}
              >
                <Input
                  id="trade-price"
                  inputMode="decimal"
                  value={form.price}
                  aria-invalid={Boolean(errors.price)}
                  onChange={(e) => set('price', e.target.value)}
                />
              </Field>
            </div>
          ) : null}
          {ratio ? (
            <div className="grid grid-cols-2 gap-3">
              <Field
                id="trade-from"
                label={form.kind === 'split' ? 'From' : 'Get'}
                error={errors.ratioFrom}
              >
                <Input
                  id="trade-from"
                  inputMode="numeric"
                  value={form.ratioFrom}
                  onChange={(e) => set('ratioFrom', e.target.value)}
                />
              </Field>
              <Field
                id="trade-to"
                label={form.kind === 'split' ? 'To' : 'For every … held'}
                error={errors.ratioTo}
              >
                <Input
                  id="trade-to"
                  inputMode="numeric"
                  value={form.ratioTo}
                  onChange={(e) => set('ratioTo', e.target.value)}
                />
              </Field>
            </div>
          ) : null}
          {form.kind === 'correction' ? (
            <div className="grid grid-cols-2 gap-3">
              <Field id="trade-qty" label={`Change in ${unitWord}`} error={errors.quantity}>
                <Input
                  id="trade-qty"
                  inputMode="decimal"
                  placeholder="e.g. -2"
                  value={form.quantity}
                  aria-invalid={Boolean(errors.quantity)}
                  onChange={(e) => set('quantity', e.target.value)}
                />
              </Field>
              <Field
                id="trade-amount"
                label={`Change in cost (${instrument.currency})`}
                error={errors.amount}
              >
                <Input
                  id="trade-amount"
                  inputMode="decimal"
                  placeholder="0"
                  value={form.amount}
                  aria-invalid={Boolean(errors.amount)}
                  onChange={(e) => set('amount', e.target.value)}
                />
              </Field>
              <label className="col-span-2 flex min-h-11 items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={form.demerger}
                  onChange={(e) => setForm((f) => ({ ...f, demerger: e.target.checked }))}
                />
                Part of a demerger (the Kite check keeps this cost split)
              </label>
            </div>
          ) : null}
          <Field
            id="trade-notes"
            label={form.kind === 'correction' ? 'Reason' : 'Note'}
            optional={form.kind !== 'correction'}
            error={errors.notes}
          >
            <Input
              id="trade-notes"
              value={form.notes}
              maxLength={200}
              aria-invalid={Boolean(errors.notes)}
              onChange={(e) => set('notes', e.target.value)}
            />
          </Field>
          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={create.isPending || update.isPending}
          >
            {trade
              ? 'Save trade'
              : form.kind === 'set'
                ? 'Set holding'
                : `Add ${KIND_LABEL[form.kind].toLowerCase()}`}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
