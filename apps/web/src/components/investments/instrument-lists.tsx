import { clsx } from 'clsx';
import { parseQuantity, type InstrumentDetail, type TradeView } from '@mm/core';
import { PencilIcon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import type { FolioEdit } from '@/components/portfolio-dialogs';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import { GroupedList, Row, rowItemClass } from '@/components/ui/grouped-list';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/misc';
import { useDeleteTrade, useEnterUnits } from '@/data';
import { shortDate } from '@/lib/dates';
import { useMoney, useUnits } from '@/lib/format';

const TRADE_LABEL: Record<string, string> = {
  buy: 'Buy',
  sell: 'Sell',
  opening: 'Opening',
  split: 'Split',
  bonus: 'Bonus',
  demerger: 'Demerger',
  correction: 'Correction',
};

const SOURCE_LABEL: Record<TradeView['source'], string> = {
  imported: 'Imported',
  transaction: 'Transaction',
  manual: 'Added here',
};

/**
 * A holding's folios, its "lots" (UX_PLAN U12 decision 10): per platform the units, the cost and
 * the value, with Edit ‹platform› folio; Add folio beside the heading.
 */
export function FoliosList({
  detail,
  onAdd,
  onEdit,
}: {
  detail: InstrumentDetail;
  /** Null when archived: no new folio. */
  onAdd: (() => void) | null;
  onEdit: (folio: FolioEdit) => void;
}) {
  const money = useMoney();
  const units = useUnits();
  const { instrument: i, holding: h } = detail;
  return (
    <GroupedList
      title="Folios"
      action={
        onAdd ? (
          <Button variant="ghost" size="sm" className="-my-2 h-11" onClick={onAdd}>
            <PlusIcon /> Add folio
          </Button>
        ) : null
      }
    >
      {h.folios.map((f) => {
        const number = detail.folioNumbers[f.folioId];
        return (
          <li key={f.folioId} className={rowItemClass(false)} data-testid="folio-row">
            <div className="flex min-h-14 items-center gap-3 py-1.5 pr-1 pl-4 pointer-fine:min-h-11 pointer-fine:pl-3">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 font-medium">
                  <span className="truncate">{f.platform}</span>
                  {f.status === 'inactive' ? <Badge>Inactive</Badge> : null}
                </span>
                <span className="block truncate text-subhead text-muted-foreground tabular-nums">
                  {units.quantity(f.position.quantity)}
                  {f.position.pendingBuys > 0 ? ` + ${f.position.pendingBuys} pending` : ''} · cost{' '}
                  {money(f.valuation.invested, i.currency)}
                  {number ? ` · ${number}` : ''}
                </span>
              </span>
              <span className="shrink-0 text-right whitespace-nowrap tabular-nums">
                {f.valuation.currentValue === null
                  ? '–'
                  : money(f.valuation.currentValue, i.currency)}
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Edit ${f.platform} folio`}
                onClick={() =>
                  onEdit({
                    id: f.folioId,
                    platform: f.platform,
                    folioNumber: number ?? null,
                    status: f.status,
                  })
                }
              >
                <PencilIcon />
              </Button>
            </div>
          </li>
        );
      })}
    </GroupedList>
  );
}

/** Its trades, newest first, each with its source; a pending fund buy takes its units here. */
export function TradesList({
  detail,
  onEdit,
}: {
  detail: InstrumentDetail;
  onEdit: (trade: TradeView) => void;
}) {
  const { holding: h } = detail;
  const platformOf = new Map(h.folios.map((f) => [f.folioId, f.platform]));
  if (detail.trades.length === 0)
    return (
      <GroupedList title="Trades">
        <li className="px-4 py-3 text-subhead text-muted-foreground">No trades yet.</li>
      </GroupedList>
    );
  return (
    <GroupedList title="Trades">
      {detail.trades.map((t) => (
        <TradeRow
          key={t.id}
          trade={t}
          detail={detail}
          platform={platformOf.get(t.folioId) ?? ''}
          showPlatform={h.folios.length > 1}
          onEdit={() => onEdit(t)}
        />
      ))}
    </GroupedList>
  );
}

function TradeRow({
  trade: t,
  detail,
  platform,
  showPlatform,
  onEdit,
}: {
  trade: TradeView;
  detail: InstrumentDetail;
  platform: string;
  showPlatform: boolean;
  onEdit: () => void;
}) {
  const money = useMoney();
  const units = useUnits();
  const remove = useDeleteTrade();
  const [confirm, setConfirm] = useState(false);
  const currency = detail.instrument.currency;
  const label = TRADE_LABEL[t.adjustmentKind ?? t.kind] ?? t.kind;
  const pendingUnits = t.kind === 'buy' && t.quantity === null && t.transactionId !== null;
  const quantity =
    t.quantity === null
      ? 'units pending'
      : `${t.kind === 'adjustment' && t.quantity > 0 ? '+' : ''}${units.quantity(t.quantity)}`;

  async function del() {
    try {
      await remove.mutateAsync(t.id);
      toast.success('Trade deleted');
      setConfirm(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete');
    }
  }

  return (
    <li
      className={clsx(rowItemClass(false), 'py-1.5 pr-1 pl-4 pointer-fine:pl-3')}
      data-testid="trade-row"
    >
      <div className={clsx('flex min-h-12 items-center gap-3', t.counted ? null : 'opacity-60')}>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="font-medium">{label}</span>
            <Badge className="font-normal">{SOURCE_LABEL[t.source]}</Badge>
            {t.counted ? null : <Badge className="font-normal">{t.transactionStatus}</Badge>}
          </span>
          <span className="block truncate text-subhead text-muted-foreground">
            {shortDate(t.date)}
            {showPlatform ? ` · ${platform}` : ''}
            {t.notes ? ` · ${t.notes}` : ''}
          </span>
        </span>
        <span className="shrink-0 text-right tabular-nums">
          <span className="block">{quantity}</span>
          <span className="block text-footnote text-muted-foreground">
            {t.kind === 'adjustment'
              ? t.amount === 0
                ? 'cost unchanged'
                : `cost ${money(t.amount, currency, { signed: true })}`
              : `${money(t.amount, currency)}${t.price ? ` @ ${units.price(t.price, currency)}` : ''}`}
            {t.charges ? ` + ${money(t.charges, currency)}` : ''}
          </span>
        </span>
        {t.source === 'transaction' ? (
          <Button asChild variant="ghost" size="icon" aria-label="Open its transaction">
            <Link
              to={`/transactions/${t.transactionId}?returnTo=${encodeURIComponent(`/investments/${detail.instrument.id}`)}`}
            >
              <PencilIcon />
            </Link>
          </Button>
        ) : t.source === 'manual' ? (
          <Button variant="ghost" size="icon" aria-label="Edit trade" onClick={onEdit}>
            <PencilIcon />
          </Button>
        ) : (
          <span className="size-11 shrink-0" />
        )}
      </div>
      {pendingUnits ? <EnterUnits trade={t} /> : null}
      {t.source === 'manual' ? (
        <div className="flex justify-end pr-3">
          <Button
            variant="link"
            size="sm"
            className="h-9 px-0 text-destructive pointer-coarse:min-w-11"
            onClick={() => setConfirm(true)}
          >
            Delete
          </Button>
          <Confirm
            open={confirm}
            onOpenChange={setConfirm}
            title="Delete this trade?"
            description="The holding is recalculated without it."
            confirmLabel="Delete"
            destructive
            pending={remove.isPending}
            onConfirm={del}
          />
        </div>
      ) : null}
    </li>
  );
}

/** The units of a pending fund buy, entered from the fund platform (allowed in a locked month). */
function EnterUnits({ trade }: { trade: TradeView }) {
  const enter = useEnterUnits();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseQuantity(text);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    try {
      await enter.mutateAsync({ transactionId: trade.transactionId!, quantity: parsed.quantity });
      toast.success('Units saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save');
    }
  }

  return (
    <form onSubmit={save} className="mt-1 mb-2 flex items-start gap-2 pr-3" noValidate>
      <div className="flex-1">
        <Input
          aria-label="Units allotted"
          placeholder="Units allotted"
          inputMode="decimal"
          value={text}
          aria-invalid={Boolean(error)}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
        />
        {error ? <p className="mt-1 text-sm text-destructive">{error}</p> : null}
      </div>
      <Button type="submit" disabled={enter.isPending}>
        Enter units
      </Button>
    </form>
  );
}

/** Dividends received, newest first; each opens its transaction. */
export function DividendsList({ detail }: { detail: InstrumentDetail }) {
  const money = useMoney();
  if (detail.dividends.length === 0) return null;
  return (
    <GroupedList title="Dividends">
      {detail.dividends.map((d) => (
        <Row
          key={d.id}
          to={`/transactions/${d.id}`}
          title={shortDate(d.date)}
          detail={`${d.accountName}${d.status !== 'confirmed' ? ` · ${d.status}` : ''}`}
          value={
            <span className="text-income-strong tabular-nums">{money(d.amount, d.currency)}</span>
          }
        />
      ))}
    </GroupedList>
  );
}
