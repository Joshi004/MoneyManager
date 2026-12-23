import type { Category, MonthReview } from '@mm/core';
import { ChevronRightIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { CategoryIcon } from '@/components/category-icon';
import { NetWorthBridgeView } from '@/components/net-worth/bridge-card';
import { Money } from '@/components/money';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/misc';
import { shortDate, monthName } from '@/lib/dates';
import { budgetsLine, changeArrow, matchedLine, ratioText, shareText } from '@/lib/month-review';
import { monthEndLabel } from '@/lib/net-worth';
import { cn } from '@/lib/utils';

/** A card of the review: a `section` named by its `h2`. */
export function ReviewCard({
  title,
  className,
  children,
  testId,
}: {
  title: string;
  className?: string;
  children: ReactNode;
  testId?: string;
}) {
  const id = useId();
  return (
    <Card
      aria-labelledby={id}
      className={cn('flex min-w-0 flex-col gap-3 p-4 pointer-fine:p-3', className)}
      data-testid={testId}
    >
      <CardTitle id={id}>{title}</CardTitle>
      {children}
    </Card>
  );
}

/** One line of text in a card, muted. */
function Note({ children }: { children: ReactNode }) {
  return <p className="text-subhead text-muted-foreground">{children}</p>;
}

/** A row inside a card: icon, title, a second line, an amount; a link when `to` is given. */
function CardRow({
  icon,
  title,
  detail,
  value,
  to,
}: {
  icon?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  value?: ReactNode;
  to?: string;
}) {
  const body = (
    <>
      {icon ? (
        <span className="flex size-8 shrink-0 items-center justify-center">{icon}</span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{title}</span>
        {detail ? (
          <span className="line-clamp-2 text-footnote text-muted-foreground">{detail}</span>
        ) : null}
      </span>
      {value !== undefined ? (
        <span className="shrink-0 text-right whitespace-nowrap tabular-nums">{value}</span>
      ) : null}
      {to ? (
        <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground/70" />
      ) : null}
    </>
  );
  const cls =
    'flex min-h-11 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-body pointer-fine:min-h-9';
  return (
    <li>
      {to ? (
        <Link
          to={to}
          className={cn(
            cls,
            'outline-none hover:bg-accent/60 focus-visible:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 active:bg-accent',
          )}
        >
          {body}
        </Link>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </li>
  );
}

function Rows({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <ul role="list" aria-label={label} className="-mx-2 flex flex-col">
      {children}
    </ul>
  );
}

/** The category's name, "Uncategorized" without one. */
function categoryName(byId: Map<string, Category>, id: string | null): string {
  return id ? (byId.get(id)?.name ?? 'Unknown category') : 'Uncategorized';
}

/** Why net worth changed: U11's sentence and waterfall for this month (parts open in Net worth). */
export function BridgeCard({ review, base }: { review: MonthReview; base: string }) {
  const navigate = useNavigate();
  const m = review.month;
  if (!review.bridge) return null;
  return (
    <ReviewCard title="Why net worth changed" testId="review-bridge">
      <NetWorthBridgeView
        bridge={review.bridge}
        base={base}
        openingMonth={review.figures.previousMonth}
        closingLabel={monthEndLabel(m)}
        closeMonth={review.figures.previousMonth}
        onPart={(part) => navigate(`/net-worth?month=${m}&part=${part}`)}
      />
    </ReviewCard>
  );
}

/** How the month went against its limits (U5), or that none were set. */
export function BudgetsCard({
  review,
  base,
  categories,
  error,
  onRetry,
}: {
  review: MonthReview;
  base: string;
  categories: Category[];
  error: unknown;
  onRetry: () => void;
}) {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const b = review.budgets;
  const name = monthName(review.month);
  return (
    <ReviewCard title="Budgets" testId="review-budgets">
      {error ? (
        <div role="alert" className="flex items-center gap-3">
          <p className="flex-1 text-subhead text-destructive">Couldn’t load the budget.</p>
          <Button variant="outline" size="sm" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : b === null ? (
        <>
          <Note>No limits were set for {name}.</Note>
          <Link
            className="relative self-start text-subhead font-medium text-primary tap-target"
            to="/budgets"
          >
            Set limits ›
          </Link>
        </>
      ) : (
        <>
          <p className="text-body">{budgetsLine(b)}</p>
          {b.over.length > 0 ? (
            <Rows label="Over their limit">
              {b.over.map((o) => (
                <CardRow
                  key={o.categoryId}
                  icon={
                    <CategoryIcon category={byId.get(o.categoryId)} all={categories} size={32} />
                  }
                  title={categoryName(byId, o.categoryId)}
                  value={
                    <span className="text-over">
                      <Money minor={o.over} currency={base} format="whole" /> over
                    </span>
                  }
                />
              ))}
            </Rows>
          ) : null}
          <Link
            className="self-start text-subhead font-medium text-primary"
            to={`/budgets?month=${review.month}`}
          >
            Budgets for {name} ›
          </Link>
        </>
      )}
    </ReviewCard>
  );
}

/** The three categories that moved most against the month before. */
export function ChangesCard({
  review,
  base,
  categories,
}: {
  review: MonthReview;
  base: string;
  categories: Category[];
}) {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const previous = monthName(review.figures.previousMonth);
  return (
    <ReviewCard title="Biggest changes" testId="review-changes">
      {review.changes.length === 0 ? (
        <Note>
          {review.figures.spending.previous === null
            ? `There are no figures for ${previous} to compare with.`
            : `No category moved by more than 1 % of spending against ${previous}.`}
        </Note>
      ) : (
        <Rows>
          {review.changes.map((c) => {
            const arrow = changeArrow(c.change);
            return (
              <CardRow
                key={c.categoryId ?? 'none'}
                icon={
                  <CategoryIcon
                    category={c.categoryId ? byId.get(c.categoryId) : undefined}
                    all={categories}
                    size={32}
                  />
                }
                title={categoryName(byId, c.categoryId)}
                detail={
                  <>
                    <Money minor={c.amount} currency={base} format="whole" /> vs{' '}
                    <Money minor={c.previous} currency={base} format="whole" />
                  </>
                }
                value={
                  arrow ? (
                    <>
                      <span aria-hidden>{arrow.arrow} </span>
                      <span className="sr-only">{arrow.word} </span>
                      <Money minor={Math.abs(c.change)} currency={base} format="whole" />
                    </>
                  ) : null
                }
                to={
                  c.categoryId
                    ? `/transactions?month=${review.month}&categoryId=${c.categoryId}`
                    : undefined
                }
              />
            );
          })}
        </Rows>
      )}
    </ReviewCard>
  );
}

/** Categories well above their 12-month average and the month's largest expenses. */
export function UnusualCard({
  review,
  base,
  categories,
}: {
  review: MonthReview;
  base: string;
  categories: Category[];
}) {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const { categories: unusual, transactions } = review.unusual;
  return (
    <ReviewCard title="Unusual" testId="review-unusual">
      {unusual.length === 0 ? (
        <Note>
          {review.figures.spending.average === null
            ? 'Not enough months yet to know what’s usual.'
            : 'No category was well above its 12-month average.'}
        </Note>
      ) : (
        <Rows label="Above their average">
          {unusual.map((c) => (
            <CardRow
              key={c.categoryId}
              icon={<CategoryIcon category={byId.get(c.categoryId)} all={categories} size={32} />}
              title={categoryName(byId, c.categoryId)}
              detail={
                c.ratioBp === null ? (
                  'Nothing in the 12 months before'
                ) : (
                  <>
                    {ratioText(c.ratioBp)} your average of{' '}
                    <Money minor={c.average} currency={base} format="whole" />
                  </>
                )
              }
              value={<Money minor={c.amount} currency={base} format="whole" />}
              to={`/transactions?month=${review.month}&categoryId=${c.categoryId}`}
            />
          ))}
        </Rows>
      )}
      {transactions.length > 0 ? (
        <>
          <h3 className="text-footnote font-medium text-muted-foreground uppercase">
            Largest expenses
          </h3>
          <Rows label="Largest expenses">
            {transactions.map((t) => {
              const category = categoryName(byId, t.categoryId);
              const unusualName = t.unusualCategoryId
                ? categoryName(byId, t.unusualCategoryId)
                : null;
              return (
                <CardRow
                  key={t.id}
                  icon={
                    <CategoryIcon
                      category={t.categoryId ? byId.get(t.categoryId) : undefined}
                      all={categories}
                      size={32}
                    />
                  }
                  title={t.merchant ?? category}
                  detail={[
                    shortDate(t.date).replace(/ \d{4}$/, ''),
                    t.merchant ? category : null,
                    unusualName
                      ? t.ratioBp === null
                        ? `new for ${unusualName}`
                        : `${ratioText(t.ratioBp)} the usual for ${unusualName}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  value={<Money minor={t.amount} currency={base} format="whole" />}
                  to={`/transactions/${t.id}`}
                />
              );
            })}
          </Rows>
        </>
      ) : null}
    </ReviewCard>
  );
}

/** How well the month was tracked: what's unaccounted and the accounts that matched. */
export function TrackingCard({
  review,
  base,
  className,
}: {
  review: MonthReview;
  base: string;
  className?: string;
}) {
  const t = review.tracking;
  return (
    <ReviewCard title="Tracking" className={className} testId="review-tracking">
      <p className="text-body">
        Unaccounted <Money minor={t.unaccounted} currency={base} format="whole" />
        {t.shareBp !== null ? ` (${shareText(t.shareBp)} of spending)` : ''}
      </p>
      {t.accounts > 0 ? <p className="text-body">{matchedLine(t)}</p> : null}
    </ReviewCard>
  );
}
