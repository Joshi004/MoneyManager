/**
 * The Kite check (SPEC §6.6 "Stock check against Kite", v0.19–v0.20; PLAN 8.8, 8.8.1). Kite is
 * the source of truth for quantities and costs: a plain difference can be matched (a set-holding
 * correction on the check's date, confirmed by the owner); a corporate action or anything else
 * the app can't resolve is listed with its condition under Needs an agent session, and Copy for
 * the agent copies them for the `/kite-fix` skill. Rows are grouped Differences, Needs an agent
 * session, Explained and Matching Kite (collapsed), each with a status chip (UX_PLAN U12.6). Kite's figures arrive in the URL fragment from
 * the API's callback; the comparison comes from the API and refreshes after every match.
 */
import { kiteAgentReport, kiteConditionText, type KiteCheck, type KiteCheckRow } from '@mm/core';
import { AlertTriangleIcon, CheckIcon, CopyIcon, ScaleIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { InstitutionLogo } from '@/components/institution-logo';
import { KiteRow, KiteRows } from '@/components/investments/kite-row';
import { LargeTitleHeader } from '@/components/page-header';
import { EmptyState, ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import { Disclosure } from '@/components/ui/disclosure';
import { GroupHeading } from '@/components/ui/grouped-list';
import { Card } from '@/components/ui/misc';
import { startKiteCheck, useCreateTrade, useKiteCompare } from '@/data';
import { readKiteFragment } from '@/lib/kite-fragment';
import { shortDate } from '@/lib/dates';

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
          icon={<InstitutionLogo institution="Zerodha" size={56} />}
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

  const figures: [string, number][] = [
    ['Differences', differs.length],
    ['Needs an agent', agent.length],
    ['Explained', explained.length],
    ['Matching', matching.length],
  ];

  return (
    <div className="flex flex-col gap-5">
      <Card className="p-4" data-testid="kite-summary">
        <div className="flex items-center gap-3">
          <InstitutionLogo institution="Zerodha" size={32} />
          <p className="min-w-0 text-subhead">
            Kite holdings of {shortDate(check.date)}: {check.holdings.length} stocks.{' '}
            {matching.length} match.
          </p>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t pt-3 sm:grid-cols-4">
          {figures.map(([label, n]) => (
            <div key={label}>
              <dt className="text-footnote text-muted-foreground">{label}</dt>
              <dd className="text-headline tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-footnote text-muted-foreground">
          {check.pricesUpdated} current {check.pricesUpdated === 1 ? 'price' : 'prices'} updated
          from Kite.
        </p>
      </Card>

      {differs.length > 0 ? (
        <section className="flex flex-col gap-1.5" aria-label="Differences">
          <GroupHeading
            title="Differences"
            action={
              <Button size="sm" disabled={busy} onClick={() => setConfirmAll(true)}>
                Match all ({differs.length})
              </Button>
            }
          />
          <KiteRows>
            {differs.map((r) => (
              <KiteRow key={r.symbol} row={r}>
                <div className="flex justify-end">
                  <Button size="sm" disabled={busy} onClick={() => match(r)}>
                    Match Kite
                  </Button>
                </div>
              </KiteRow>
            ))}
          </KiteRows>
        </section>
      ) : (
        <Card className="flex items-center gap-2 p-4 text-subhead" data-testid="kite-all-match">
          <CheckIcon className="size-4 text-income-strong" aria-hidden />
          No differences to match.
        </Card>
      )}

      {agent.length > 0 ? (
        <section className="flex flex-col gap-1.5" aria-label="Needs an agent session">
          <GroupHeading
            title="Needs an agent session"
            action={
              <Button size="sm" variant="outline" onClick={copyForAgent}>
                <CopyIcon /> Copy for the agent
              </Button>
            }
          />
          <p className="px-4 text-footnote text-muted-foreground pointer-fine:px-3">
            Corporate actions and other changes the app can’t resolve. Copy them, then run{' '}
            <code>/kite-fix</code> in a Claude Code session and paste.
          </p>
          <KiteRows>
            {agent.map((r) => (
              <KiteRow key={r.symbol} row={r}>
                <p className="text-subhead" data-testid="kite-condition">
                  {kiteConditionText(r)}
                </p>
              </KiteRow>
            ))}
          </KiteRows>
        </section>
      ) : null}

      {explained.length > 0 ? (
        <section className="flex flex-col gap-1.5" aria-label="Explained">
          <GroupHeading title="Explained" />
          <KiteRows>
            {explained.map((r) => (
              <KiteRow key={r.symbol} row={r}>
                <p className="text-subhead text-muted-foreground">{kiteConditionText(r)}</p>
              </KiteRow>
            ))}
          </KiteRows>
        </section>
      ) : null}

      {matching.length > 0 ? (
        <Disclosure
          title={`Matching Kite (${matching.length})`}
          summary="Same shares and cost in both"
          className="pointer-fine:rounded-xl pointer-fine:border"
        >
          <ul role="list" className="-mx-4 -mb-4">
            {matching.map((r) => (
              <KiteRow key={r.symbol} row={r} />
            ))}
          </ul>
        </Disclosure>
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
