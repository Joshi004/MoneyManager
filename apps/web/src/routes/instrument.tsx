/**
 * An instrument's page (SPEC §6.6, v0.13 and v0.42; UX_PLAN U12.6): its value and P&L, the price
 * with its date, the change since month-end and realised P&L for the financial year; the actions
 * Invest, Redeem, Record dividend and Add trade; its month-end prices; its folios, trades and
 * dividends; Edit instrument, Edit price, Add or edit a folio, Archive. Back returns to the list as
 * it was left (segment and sort), through history.
 */
import { DIVIDEND_ID, type InstrumentDetail, type TradeView } from '@mm/core';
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
import { DividendsList, FoliosList, TradesList } from '@/components/investments/instrument-lists';
import { InstitutionLogo } from '@/components/institution-logo';
import { InstrumentSummary } from '@/components/investments/instrument-summary';
import { MonthEndPrices } from '@/components/investments/month-end-prices';
import { LargeTitleHeader } from '@/components/page-header';
import {
  FolioDialog,
  InstrumentDialog,
  PriceDialog,
  TradeDialog,
  type FolioEdit,
} from '@/components/portfolio-dialogs';
import { ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/misc';
import { useInstrument, useSetInstrumentArchived } from '@/data';

export function InstrumentPage() {
  const { id } = useParams();
  const detail = useInstrument(id);

  if (detail.isPending)
    return (
      <div>
        <LargeTitleHeader title="Holding" back="/investments" />
        <LoadingList rows={5} />
      </div>
    );
  if (detail.isError)
    return (
      <div>
        <LargeTitleHeader title="Holding" back="/investments" />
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
  const archive = useSetInstrumentArchived();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = (open: boolean) => (open ? undefined : setDialog(null));
  const { instrument: i, holding: h } = detail;
  const here = `/investments/${i.id}`;
  const back = `returnTo=${encodeURIComponent(here)}`;
  const activeFolio = h.folios.find((f) => f.status === 'active');
  const heldFolio = h.folios.find((f) => f.position.quantity > 0);
  const nothingHeld = h.position.quantity === 0 && h.position.pendingBuys === 0;
  const archived = i.archivedAt !== null;
  const platforms = h.folios.map((f) => f.platform).join(', ');

  async function setArchived(value: boolean) {
    try {
      await archive.mutateAsync({ id: i.id, archived: value });
      toast.success(value ? `${i.name} archived` : `${i.name} unarchived`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update');
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <LargeTitleHeader
          title={i.name}
          back="/investments"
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
        <p className="-mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-subhead text-muted-foreground">
          {i.type === 'mf' ? <InstitutionLogo institution={i.name} size={24} /> : null}
          <span>{i.type === 'equity' ? `NSE: ${i.symbol}` : `AMFI ${i.amfiCode}`}</span>
          {i.sector ? (
            <>
              <span aria-hidden>·</span>
              <span>{i.sector}</span>
            </>
          ) : null}
          {platforms ? (
            <>
              <span aria-hidden>·</span>
              <span>{platforms}</span>
            </>
          ) : null}
          {h.active ? null : <Badge>Inactive</Badge>}
          {archived ? <Badge>Archived</Badge> : null}
        </p>
      </div>

      {archived ? (
        <Card className="flex items-center gap-3 p-4 text-subhead">
          <span className="flex-1">Archived: hidden from Investments and the pickers.</span>
          <Button variant="outline" onClick={() => setArchived(false)} disabled={archive.isPending}>
            Unarchive
          </Button>
        </Card>
      ) : null}

      <InstrumentSummary detail={detail} onEditPrice={() => setDialog({ kind: 'price' })} />

      {archived ? null : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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

      <MonthEndPrices prices={detail.monthEndPrices} currency={i.currency} />

      <FoliosList
        detail={detail}
        onAdd={archived ? null : () => setDialog({ kind: 'folio' })}
        onEdit={(folio) => setDialog({ kind: 'folio', folio })}
      />

      <TradesList detail={detail} onEdit={(trade) => setDialog({ kind: 'trade', trade })} />

      <DividendsList detail={detail} />

      {!archived ? (
        <div className="mt-2">
          <Button
            variant="ghost"
            className="w-full text-muted-foreground"
            disabled={!nothingHeld || archive.isPending}
            onClick={() => setArchived(true)}
          >
            <ArchiveIcon /> Archive
          </Button>
          {nothingHeld ? null : (
            <p className="text-center text-footnote text-muted-foreground">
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
