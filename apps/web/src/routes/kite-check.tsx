/**
 * The Kite check (SPEC §6.6 "Stock check against Kite", v0.19–v0.20; PLAN 8.8, 8.8.1). Kite is
 * the source of truth for quantities and costs: a plain difference can be matched (a set-holding
 * correction on the check's date, confirmed by the owner); a corporate action or anything else
 * the app can't resolve is listed with its condition under Needs an agent session, and Copy for
 * the agent copies them for the `/kite-fix` skill. Kite's figures arrive in the URL fragment from
 * the API's callback; the comparison comes from the API and refreshes after every match.
 */
import { kiteAgentReport, kiteConditionText, type KiteCheck, type KiteCheckRow } from '@mm/core';
import { AlertTriangleIcon, CheckIcon, CopyIcon, ScaleIcon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { LargeTitleHeader, SectionTitle } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import { Card } from '@/components/ui/misc';
import { readKiteFragment, startKiteCheck, useCreateTrade, useKiteCompare } from '@/data';
import { shortDate } from '@/lib/dates';
import { useMoney, useUnits } from '@/lib/format';

export function KiteCheckPage() {
  const [result] = useState(() => readKiteFragment(window.location.hash));
  const header = <LargeTitleHeader title="Kite check" back="/investments" />;
  const again = (
    <Button variant="outline" onClick={startKiteCheck}>
      <ScaleIcon /> Check again
    </Button>
  );

  if (!result)
    return (
      <div>
        {header}
        <EmptyState
          title="Compare with Zerodha"
          action={
            <Button onClick={startKiteCheck}>
              <ScaleIcon /> Check with Kite
            </Button>
          }
        >
          Log in to Kite to compare each stock&apos;s quantity and cost with the app. Kite&apos;s
          figures are the reference.
        </EmptyState>
      </div>
    );
  if ('error' in result)
    return (
      <div>
        {header}
        <Card className="space-y-3 p-4" role="alert">
          <p className="flex gap-2 text-sm">
            <AlertTriangleIcon className="size-4 shrink-0 text-destructive" />
            {result.error}
          </p>
          {again}
        </Card>
      </div>
    );
  return (
    <div>
      {header}
      <Comparison check={result.check} again={again} />
    </div>
  );
}

function Comparison({ check, again }: { check: KiteCheck; again: React.ReactNode }) {
  const compare = useKiteCompare(check.holdings);
  const create = useCreateTrade();
  const [confirmAll, setConfirmAll] = useState(false);
  const [busy, setBusy] = useState(false);

  if (compare.isPending) return <LoadingList rows={6} />;
  if (compare.isError)
    return <ErrorState error={compare.error} onRetry={() => compare.refetch()} />;

  const rows = compare.data.rows;
  // A `differs` row always has its folio and Kite's figures (core `compareWithKite`).
  const differs = rows.filter((r) => r.status === 'differs');
  const agent = rows.filter((r) => r.status === 'agent');
  const explained = rows.filter((r) => r.status === 'explained');
  const matching = rows.filter((r) => r.status === 'match');

  const matchOne = (r: KiteCheckRow) =>
    create.mutateAsync({
      kind: 'set',
      folioId: r.folioId!,
      date: check.date,
      quantity: r.kite!.quantity,
      cost: r.kite!.cost,
      notes: `Matched to Kite (check of ${check.date})`,
    });

  async function match(r: KiteCheckRow) {
    setBusy(true);
    try {
      await matchOne(r);
      toast.success(`${r.symbol} matched to Kite`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Could not match ${r.symbol}`);
    } finally {
      setBusy(false);
    }
  }

  async function copyForAgent() {
    try {
      await navigator.clipboard.writeText(kiteAgentReport(check.date, rows));
      toast.success('Copied for the agent', {
        description: 'Paste it into a Claude Code session after /kite-fix.',
      });
    } catch {
      toast.error('Could not copy: select the items and copy them by hand');
    }
  }

  async function matchAll() {
    setBusy(true);
    let done = 0;
    for (const r of differs) {
      try {
        await matchOne(r);
        done += 1;
      } catch (err) {
        toast.error(`${r.symbol}: ${err instanceof Error ? err.message : 'could not match'}`);
      }
    }
    setBusy(false);
    setConfirmAll(false);
    if (done > 0) toast.success(`${done} ${done === 1 ? 'holding' : 'holdings'} matched to Kite`);
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-1 p-4 text-sm" data-testid="kite-summary">
        <p>
          Kite holdings of {shortDate(check.date)}: {check.holdings.length} stocks.{' '}
          {matching.length} match.
        </p>
        <p className="text-muted-foreground">
          {check.pricesUpdated} current {check.pricesUpdated === 1 ? 'price' : 'prices'} updated
          from Kite.
        </p>
      </Card>

      {differs.length > 0 ? (
        <section>
          <div className="flex items-center justify-between gap-2">
            <SectionTitle>Differences</SectionTitle>
            <Button size="sm" disabled={busy} onClick={() => setConfirmAll(true)}>
              Match all ({differs.length})
            </Button>
          </div>
          <div className="space-y-2">
            {differs.map((r) => (
              <RowCard key={r.symbol} row={r}>
                <Button size="sm" disabled={busy} onClick={() => match(r)}>
                  Match Kite
                </Button>
              </RowCard>
            ))}
          </div>
        </section>
      ) : (
        <Card className="flex items-center gap-2 p-4 text-sm" data-testid="kite-all-match">
          <CheckIcon className="size-4 text-income-strong" />
          No differences to match.
        </Card>
      )}

      {agent.length > 0 ? (
        <section aria-label="Needs an agent session">
          <div className="flex items-center justify-between gap-2">
            <SectionTitle>Needs an agent session</SectionTitle>
            <Button size="sm" variant="outline" onClick={copyForAgent}>
              <CopyIcon /> Copy for the agent
            </Button>
          </div>
          <p className="mb-2 text-sm text-muted-foreground">
            Corporate actions and other changes the app can’t resolve. Copy them, then run{' '}
            <code>/kite-fix</code> in a Claude Code session and paste.
          </p>
          <div className="space-y-2">
            {agent.map((r) => (
              <RowCard key={r.symbol} row={r}>
                <p className="text-sm" data-testid="kite-condition">
                  {kiteConditionText(r)}
                </p>
              </RowCard>
            ))}
          </div>
        </section>
      ) : null}

      {explained.length > 0 ? (
        <section>
          <SectionTitle>Explained</SectionTitle>
          <div className="space-y-2">
            {explained.map((r) => (
              <RowCard key={r.symbol} row={r}>
                <p className="text-sm text-muted-foreground">{kiteConditionText(r)}</p>
              </RowCard>
            ))}
          </div>
        </section>
      ) : null}

      {matching.length > 0 ? (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">
            Matching Kite ({matching.length})
          </summary>
          <div className="space-y-2">
            {matching.map((r) => (
              <RowCard key={r.symbol} row={r}>
                {null}
              </RowCard>
            ))}
          </div>
        </details>
      ) : null}

      <div className="flex justify-end">{again}</div>

      <Confirm
        open={confirmAll}
        onOpenChange={setConfirmAll}
        title={`Match ${differs.length} ${differs.length === 1 ? 'holding' : 'holdings'} to Kite?`}
        description={`Each gets a correction dated ${shortDate(check.date)} that sets its quantity and cost to Kite's.`}
        confirmLabel="Match all"
        pending={busy}
        onConfirm={matchAll}
      />
    </div>
  );
}

function RowCard({ row, children }: { row: KiteCheckRow; children: React.ReactNode }) {
  const money = useMoney();
  const units = useUnits();
  const side = (label: string, v: KiteCheckRow['kite']) => (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      {v ? (
        <div className="tabular-nums">
          {units.quantity(v.quantity)} · {money(v.cost, 'INR')}
        </div>
      ) : (
        <div className="text-muted-foreground">—</div>
      )}
    </div>
  );
  return (
    <Card className="space-y-2 p-4" data-testid="kite-row" data-status={row.status}>
      <div className="flex items-baseline justify-between gap-2">
        {row.instrumentId ? (
          <Link to={`/investments/${row.instrumentId}`} className="font-medium hover:underline">
            {row.name ?? row.symbol}
          </Link>
        ) : (
          <span className="font-medium">{row.symbol}</span>
        )}
        <span className="text-xs text-muted-foreground">{row.symbol}</span>
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm">
        {side('Kite (shares · cost)', row.kite)}
        {side('App', row.app)}
      </div>
      {children}
    </Card>
  );
}
