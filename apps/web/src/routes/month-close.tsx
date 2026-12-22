import {
  addMonths,
  closeProgress,
  currentMonth,
  type CloseSection,
  type LiveMonthDetail,
} from '@mm/core';
import { clsx } from 'clsx';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import { BalanceSection } from '@/components/month-close/balance-section';
import { CloseProgressBar } from '@/components/month-close/close-progress';
import { GapsSection } from '@/components/month-close/gaps-section';
import { LiveTally } from '@/components/month-close/live-tally';
import { LockPanel } from '@/components/month-close/lock-panel';
import { PricesSection } from '@/components/month-close/prices-section';
import { RatesSection } from '@/components/month-close/rates-section';
import { LargeTitleHeader } from '@/components/page-header';
import { ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Disclosure } from '@/components/ui/disclosure';
import { Card } from '@/components/ui/misc';
import { useMonth } from '@/data';
import { monthLabel } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { useKeyboardOpen } from '@/lib/keyboard-open';
import { useLayout } from '@/lib/layout';
import { sectionFromParams } from '@/lib/month-close';
import { scrollToSection } from '@/lib/month-close-view';

/** /months/close: the default month to close is last month. */
export function CloseLastMonthRedirect() {
  return <Navigate to={`/months/${addMonths(currentMonth(), -1)}/close`} replace />;
}

/**
 * Closing a month (SPEC §6.4 v0.45, UX_PLAN U14): a checklist in any order, saved as you go and
 * fine to leave half-done: Balances, Exchange rates and Prices (when the month has foreign
 * accounts or holdings), and Gaps; Lock once everything is resolved. Full screen on a phone (a ✕,
 * no tab bar, the Lock button in a bar at the bottom); on the Mac the progress, Lock and the live
 * tally sit in a column beside the sections. `?section=` scrolls to a section (the old wizard's
 * `?step=` still works).
 */
export function MonthClosePage() {
  const { month = '' } = useParams();
  const detail = useMonth(month, { fresh: true });
  const { layout } = useLayout();
  const [locking, setLocking] = useState(false);
  const home = `/months/${month}`;

  // Imported months have no tally (their figures are the sheet's): only live ones are closed here.
  const live: LiveMonthDetail | undefined = detail.data?.tally
    ? { ...detail.data, tally: detail.data.tally }
    : undefined;

  // A locked month's page replaces the checklist, once the server says so: the app's restored
  // cache may still hold it locked just after an unlock elsewhere.
  const lockedNow = live?.status === 'locked' && !locking;
  if (lockedNow && detail.isFetchedAfterMount && !detail.isFetching) {
    return <Navigate to={home} replace />;
  }

  return (
    <div>
      <LargeTitleHeader
        title={`Close ${monthLabel(month)}`}
        {...(layout === 'phone' ? { dismiss: home } : { back: home })}
      />
      {detail.isPending || lockedNow ? (
        <LoadingList rows={5} />
      ) : detail.isLoadingError ? (
        <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
      ) : !live ? (
        <Card className="flex flex-col items-center gap-3 p-6 text-center">
          <p>{monthLabel(month)} was imported from the cash sheet: it keeps the sheet's figures.</p>
          <Button asChild variant="outline">
            <Link to={home}>View the month</Link>
          </Button>
        </Card>
      ) : !live.ended ? (
        <Card className="p-6 text-center text-sm text-muted-foreground">
          {monthLabel(month)} hasn't ended yet. You can close it from the 1st of next month.
        </Card>
      ) : (
        <Checklist key={month} detail={live} onLocking={setLocking} />
      )}
    </div>
  );
}

function Checklist({
  detail,
  onLocking,
}: {
  detail: LiveMonthDetail;
  onLocking: (locking: boolean) => void;
}) {
  const { layout } = useLayout();
  const keyboardOpen = useKeyboardOpen();
  const money = useMoney();
  const [params] = useSearchParams();
  const section = sectionFromParams(params);
  const progress = closeProgress(detail);
  const desktop = layout === 'desktop';
  // The section a progress link just scrolled to (smoothly): the URL change needn't jump there.
  const selected = useRef<CloseSection | null>(null);

  useEffect(() => {
    if (!section || selected.current === section) return;
    // After the shell's scroll restoration has run for the new page.
    const frame = requestAnimationFrame(() => scrollToSection(section, 'auto'));
    return () => cancelAnimationFrame(frame);
  }, [section]);

  const select = (s: CloseSection) => {
    selected.current = s;
    scrollToSection(s);
  };

  const progressBar = (
    <CloseProgressBar month={detail.month} progress={progress} onSelect={select} />
  );
  const lock = <LockPanel detail={detail} progress={progress} onLocking={onLocking} />;
  const sections = (
    <div className="min-w-0 space-y-8">
      {desktop ? null : progressBar}
      <BalanceSection detail={detail} />
      {detail.rates.length > 0 ? <RatesSection detail={detail} /> : null}
      {detail.holdings.length > 0 ? <PricesSection detail={detail} /> : null}
      <GapsSection detail={detail} progress={progress} />
      {desktop ? null : (
        <Disclosure
          className="pointer-fine:border"
          title="Tally"
          summary={`Unaccounted spend ${money(detail.tally.totals.unaccountedSpend, detail.tally.baseCurrency)}`}
        >
          <LiveTally tally={detail.tally} />
        </Disclosure>
      )}
    </div>
  );

  if (desktop) {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)_22rem] items-start gap-8">
        {sections}
        <aside aria-label="Close summary" className="sticky top-4 space-y-4">
          {progressBar}
          {lock}
          <LiveTally tally={detail.tally} />
        </aside>
      </div>
    );
  }
  return (
    <>
      {sections}
      {/* Above the home indicator on a phone (no tab bar here); out of the keyboard's way. */}
      <div
        data-testid="lock-bar"
        className={clsx(
          'sticky bottom-0 z-20 mt-6 border-t border-border/60 bg-background/90 pt-3 backdrop-blur-xl backdrop-saturate-150',
          layout === 'phone'
            ? '-mx-4 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)]'
            : '-mx-8 px-8 pb-3',
          keyboardOpen && 'hidden',
        )}
      >
        {lock}
      </div>
    </>
  );
}
