/**
 * An instrument's page (SPEC §6.6 "Portfolio screen", v0.13): its holding combined and per
 * folio, trades (with their source), pending fund units, dividends and prices, and the actions:
 * Invest, Redeem, Record dividend, Add trade, Edit price, Add or edit a folio, Edit, Archive.
 */
import { DIVIDEND_ID, parseQuantity, type InstrumentDetail, type TradeView } from '@mm/core';
import {
  ArchiveIcon,
  CoinsIcon,
  PencilIcon,
  PlusIcon,
  TrendingDownIcon,
  TrendingUpIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { PageHeader, SectionTitle } from '@/components/page-header';
import {
  FolioDialog,
  InstrumentDialog,
  PriceDialog,
  TradeDialog,
  type FolioEdit,
} from '@/components/portfolio-dialogs';
import { ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import { Input } from '@/components/ui/input';
import { Badge, Card } from '@/components/ui/misc';
import { useDeleteTrade, useEnterUnits, useInstrument, useSetInstrumentArchived } from '@/data';
import { shortDate } from '@/lib/dates';
import { useMoney, useUnits } from '@/lib/format';
import { pnlClass, signedPercent } from '@/lib/portfolio';
import { cn } from '@/lib/utils';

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

export function InstrumentPage() {
  const { id } = useParams();
  const detail = useInstrument(id);

  if (detail.isPending)
    return (
      <div>
        <PageHeader title="Holding" back="/portfolio" />
        <LoadingList rows={5} />
      </div>
    );
  if (detail.isError)
    return (
      <div>
        <PageHeader title="Holding" back="/portfolio" />
        <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
      </div>
    );
  return <InstrumentView detail={detail.data} />;
}

type Dialog =
  | { kind: 'edit' }
  | { kind: 'price' }
  | { kind: 'folio'; folio?: FolioEdit }
  | { kind: 'trade'; trade?: TradeView };

function InstrumentView({ detail }: { detail: InstrumentDetail }) {
  const money = useMoney();
  const units = useUnits();
  const archive = useSetInstrumentArchived();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = (open: boolean) => (open ? undefined : setDialog(null));
  const { instrument: i, holding: h } = detail;
  const here = `/portfolio/${i.id}`;
  const back = `returnTo=${encodeURIComponent(here)}`;
  const activeFolio = h.folios.find((f) => f.status === 'active');
  const heldFolio = h.folios.find((f) => f.position.quantity > 0);
  const nothingHeld = h.position.quantity === 0 && h.position.pendingBuys === 0;
  const archived = i.archivedAt !== null;
  const platformOf = new Map(h.folios.map((f) => [f.folioId, f.platform]));

  async function setArchived(value: boolean) {
    try {
      await archive.mutateAsync({ id: i.id, archived: value });
      toast.success(value ? `${i.name} archived` : `${i.name} unarchived`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update');
    }
  }

  return (
    <div>
      <PageHeader
        title={i.name}
        back="/portfolio"
        actions={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Edit instrument"
            onClick={() => setDialog({ kind: 'edit' })}
          >
            <PencilIcon />
          </Button>
        }
      />
      <p className="-mt-2 mb-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span>{i.type === 'equity' ? `NSE: ${i.symbol}` : `AMFI ${i.amfiCode}`}</span>
        {i.sector ? (
          <>
            <span aria-hidden>·</span>
            <span>{i.sector}</span>
          </>
        ) : null}
        {h.active ? null : <Badge>Inactive</Badge>}
        {archived ? <Badge>Archived</Badge> : null}
      </p>

      {archived ? (
        <Card className="mb-3 flex items-center gap-3 p-4 text-sm">
          <span className="flex-1">Archived: hidden from the portfolio and the pickers.</span>
          <Button variant="outline" onClick={() => setArchived(false)} disabled={archive.isPending}>
            Unarchive
          </Button>
        </Card>
      ) : null}

      <Card className="p-4" data-testid="instrument-summary">
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <p className="text-sm text-muted-foreground">Current value</p>
            <p className="text-3xl font-semibold tabular-nums">
              {h.valuation.currentValue === null
                ? 'No price'
                : money(h.valuation.currentValue, i.currency)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-sm text-muted-foreground">Price</p>
            <p className="font-medium tabular-nums" data-testid="instrument-price">
              {detail.price ? units.price(detail.price.price, i.currency) : '–'}
            </p>
            {detail.price ? (
              <p className="text-xs text-muted-foreground">
                {shortDate(detail.price.date)} · {detail.price.source}
              </p>
            ) : null}
            <Button
              variant="link"
              size="sm"
              className="h-9 px-0"
              onClick={() => setDialog({ kind: 'price' })}
            >
              Edit price
            </Button>
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
          <Stat label={i.type === 'equity' ? 'Shares' : 'Units'} testId="instrument-quantity">
            {units.quantity(h.position.quantity)}
            {h.position.pendingBuys > 0 ? (
              <span className="block text-xs text-muted-foreground">
                + {h.position.pendingBuys} pending
              </span>
            ) : null}
          </Stat>
          <Stat label="Avg price" testId="instrument-average">
            {h.valuation.averagePrice === null
              ? '–'
              : units.price(h.valuation.averagePrice, i.currency)}
          </Stat>
          <Stat label="Invested">{money(h.valuation.invested, i.currency)}</Stat>
          <Stat label="Unrealized P&L" className={pnlClass(h.valuation.unrealizedPnl)}>
            {h.valuation.unrealizedPnl === null
              ? '–'
              : `${money(h.valuation.unrealizedPnl, i.currency, { signed: true })} (${signedPercent(h.valuation.growthBp)})`}
          </Stat>
          <Stat label="Realized P&L" className={pnlClass(h.position.realizedPnl)}>
            {money(h.position.realizedPnl, i.currency, { signed: true })}
          </Stat>
          <Stat label="Dividends">{money(detail.dividendsTotal, i.currency)}</Stat>
          <Stat label="Charges">{money(h.position.charges, i.currency)}</Stat>
        </dl>
      </Card>

      {archived ? null : (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {activeFolio ? (
            <Button asChild variant="outline">
              <Link to={`/add?type=investment&folioId=${activeFolio.folioId}&${back}`}>
                <TrendingUpIcon /> Invest
              </Link>
            </Button>
          ) : (
            <Button
              variant="outline"
              disabled
              title="Every folio is inactive: add or reactivate one"
            >
              <TrendingUpIcon /> Invest
            </Button>
          )}
          <Button asChild variant="outline">
            <Link to={`/add?type=redemption&folioId=${heldFolio?.folioId ?? ''}&${back}`}>
              <TrendingDownIcon /> Redeem
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to={`/add?type=income&categoryId=${DIVIDEND_ID}&instrumentId=${i.id}&${back}`}>
              <CoinsIcon /> Dividend
            </Link>
          </Button>
          <Button variant="outline" onClick={() => setDialog({ kind: 'trade' })}>
            <PlusIcon /> Add trade
          </Button>
        </div>
      )}

      <SectionTitle
        action={
          archived ? null : (
            <Button
              variant="ghost"
              size="sm"
              className="h-11"
              onClick={() => setDialog({ kind: 'folio' })}
            >
              <PlusIcon /> Add folio
            </Button>
          )
        }
      >
        Folios
      </SectionTitle>
      <Card className="divide-y">
        {h.folios.map((f) => (
          <div
            key={f.folioId}
            className="flex min-h-16 items-center gap-3 px-4 py-2"
            data-testid="folio-row"
          >
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 font-medium">
                {f.platform}
                {f.status === 'inactive' ? <Badge>Inactive</Badge> : null}
              </span>
              <span className="block text-xs text-muted-foreground tabular-nums">
                {units.quantity(f.position.quantity)}
                {f.position.pendingBuys > 0 ? ` + ${f.position.pendingBuys} pending` : ''} ·
                invested {money(f.valuation.invested, i.currency)}
                {detail.folioNumbers[f.folioId] ? ` · ${detail.folioNumbers[f.folioId]}` : ''}
              </span>
            </span>
            <span className="text-right text-sm tabular-nums">
              {f.valuation.currentValue === null
                ? '–'
                : money(f.valuation.currentValue, i.currency)}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Edit ${f.platform} folio`}
              onClick={() =>
                setDialog({
                  kind: 'folio',
                  folio: {
                    id: f.folioId,
                    platform: f.platform,
                    folioNumber: detail.folioNumbers[f.folioId] ?? null,
                    status: f.status,
                  },
                })
              }
            >
              <PencilIcon />
            </Button>
          </div>
        ))}
      </Card>

      <SectionTitle>Trades</SectionTitle>
      {detail.trades.length === 0 ? (
        <p className="text-sm text-muted-foreground">No trades yet.</p>
      ) : (
        <Card className="divide-y">
          {detail.trades.map((t) => (
            <TradeRow
              key={t.id}
              trade={t}
              detail={detail}
              platform={platformOf.get(t.folioId) ?? ''}
              showPlatform={h.folios.length > 1}
              onEdit={() => setDialog({ kind: 'trade', trade: t })}
            />
          ))}
        </Card>
      )}

      {detail.dividends.length > 0 ? (
        <>
          <SectionTitle>Dividends</SectionTitle>
          <Card className="divide-y">
            {detail.dividends.map((d) => (
              <Link
                key={d.id}
                to={`/transactions/${d.id}`}
                className="flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-accent/60"
              >
                <span className="flex-1">
                  <span className="block">{shortDate(d.date)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {d.accountName}
                    {d.status !== 'confirmed' ? ` · ${d.status}` : ''}
                  </span>
                </span>
                <span className="text-income tabular-nums">{money(d.amount, d.currency)}</span>
              </Link>
            ))}
          </Card>
        </>
      ) : null}

      {detail.prices.length > 1 ? (
        <>
          <SectionTitle>Recent prices</SectionTitle>
          <Card className="divide-y text-sm">
            {detail.prices.map((p) => (
              <div key={p.date} className="flex items-center gap-3 px-4 py-2">
                <span className="flex-1">{shortDate(p.date)}</span>
                <span className="text-xs text-muted-foreground">{p.source}</span>
                <span className="tabular-nums">{units.price(p.price, i.currency)}</span>
              </div>
            ))}
          </Card>
        </>
      ) : null}

      {!archived ? (
        <div className="mt-6">
          <Button
            variant="ghost"
            className="w-full text-muted-foreground"
            disabled={!nothingHeld || archive.isPending}
            onClick={() => setArchived(true)}
          >
            <ArchiveIcon /> Archive
          </Button>
          {nothingHeld ? null : (
            <p className="text-center text-xs text-muted-foreground">
              It can be archived once nothing is held.
            </p>
          )}
        </div>
      ) : null}

      {dialog?.kind === 'edit' ? (
        <InstrumentDialog instrument={i} open onOpenChange={close} />
      ) : null}
      {dialog?.kind === 'price' ? (
        <PriceDialog
          instrumentId={i.id}
          currency={i.currency}
          current={detail.price?.price ?? null}
          open
          onOpenChange={close}
        />
      ) : null}
      {dialog?.kind === 'folio' ? (
        <FolioDialog instrumentId={i.id} folio={dialog.folio} open onOpenChange={close} />
      ) : null}
      {dialog?.kind === 'trade' ? (
        <TradeDialog detail={detail} trade={dialog.trade} open onOpenChange={close} />
      ) : null}
    </div>
  );
}

function Stat({
  label,
  className,
  testId,
  children,
}: {
  label: string;
  className?: string;
  testId?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn('tabular-nums', className)} data-testid={testId}>
        {children}
      </dd>
    </div>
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
    <div className={cn('px-4 py-2', t.counted ? null : 'opacity-60')} data-testid="trade-row">
      <div className="flex min-h-12 items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{label}</span>
            <Badge className="font-normal">{SOURCE_LABEL[t.source]}</Badge>
            {t.counted ? null : <Badge className="font-normal">{t.transactionStatus}</Badge>}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {shortDate(t.date)}
            {showPlatform ? ` · ${platform}` : ''}
            {t.notes ? ` · ${t.notes}` : ''}
          </span>
        </span>
        <span className="text-right text-sm tabular-nums">
          <span className="block">{quantity}</span>
          <span className="block text-xs text-muted-foreground">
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
              to={`/transactions/${t.transactionId}?returnTo=${encodeURIComponent(`/portfolio/${detail.instrument.id}`)}`}
            >
              <PencilIcon />
            </Link>
          </Button>
        ) : t.source === 'manual' ? (
          <Button variant="ghost" size="icon" aria-label="Edit trade" onClick={onEdit}>
            <PencilIcon />
          </Button>
        ) : (
          <span className="size-11" />
        )}
      </div>
      {pendingUnits ? <EnterUnits trade={t} /> : null}
      {t.source === 'manual' ? (
        <div className="flex justify-end">
          <Button
            variant="link"
            size="sm"
            className="h-9 px-0 text-destructive"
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
    </div>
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
    <form onSubmit={save} className="mt-1 mb-2 flex items-start gap-2" noValidate>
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
