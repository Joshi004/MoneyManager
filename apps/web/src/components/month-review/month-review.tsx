import { reviewSentence, type LiveMonthDetail } from '@mm/core';
import { LockIcon } from 'lucide-react';
import { CardSkeleton, ErrorState } from '@/components/states';
import { useCategories } from '@/data';
// Not through '@/data': the barrel is part of the main chunk, so the review (core's
// `monthReview` and the bridge) would be too. It belongs to this page's lazy chunk.
import { useMonthReview } from '@/data/month-review';
import { shortDate } from '@/lib/dates';
import { useMoney } from '@/lib/format';
import { ReviewKeyFigures } from './key-figures';
import { MonthDetails, MonthNotes } from './month-details';
import { BridgeCard, BudgetsCard, ChangesCard, TrackingCard, UnusualCard } from './review-cards';

/**
 * A locked month's review (UX_PLAN U14.3, SPEC §6.4 v0.45): when it was locked, one neutral
 * sentence, the key figures against the month before and the 12-month average, why net worth
 * changed (U11's waterfall), budgets (U5), the biggest changes, unusual items and how well it was
 * tracked; the notes, then the tables in **Details**. On the Mac the cards sit in two columns.
 */
export function MonthReviewView({ detail }: { detail: LiveMonthDetail }) {
  const money = useMoney();
  const base = detail.tally.baseCurrency;
  const r = useMonthReview(detail.month, { enabled: true });
  const categories = useCategories().data ?? [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 px-1">
        <p className="flex items-center gap-2 text-subhead text-muted-foreground">
          <LockIcon aria-hidden className="size-4 shrink-0" />
          <span>
            Locked{detail.lockedAt ? ` on ${shortDate(detail.lockedAt.slice(0, 10))}` : ''}
          </span>
        </p>
        {r.review ? (
          <p
            className="text-headline leading-snug font-semibold md:text-title"
            data-testid="review-headline"
          >
            {reviewSentence(r.review.headline, (minor) => money(minor, base, { whole: true }))}
          </p>
        ) : null}
      </div>

      {r.review ? (
        <>
          <ReviewKeyFigures figures={r.review.figures} base={base} />
          <MonthNotes notes={detail.notes} />
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <BridgeCard review={r.review} base={base} />
            <BudgetsCard
              review={r.review}
              base={base}
              categories={categories}
              error={r.budgetError}
              onRetry={() => void r.retryBudget()}
            />
            <ChangesCard review={r.review} base={base} categories={categories} />
            <UnusualCard review={r.review} base={base} categories={categories} />
            <TrackingCard review={r.review} base={base} className="lg:col-span-2" />
          </div>
        </>
      ) : r.error ? (
        <>
          <ErrorState error={r.error} onRetry={() => void r.retry()} />
          <MonthNotes notes={detail.notes} />
        </>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2" aria-busy="true">
          <CardSkeleton className="lg:col-span-2" />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      )}

      <MonthDetails detail={detail} tally={detail.tally} />
    </div>
  );
}
