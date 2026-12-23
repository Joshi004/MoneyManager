import { ArrowUpRightIcon, ChevronRightIcon } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';

/**
 * An iOS-style inset group (UX_PLAN U3.3): an optional heading, rounded cells on the grey page
 * with inset separators, an optional footer. With a fine pointer the group is flatter and
 * denser, with a hairline border.
 */
export function GroupedList({
  title,
  action,
  footer,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<'section'>, 'title'> & {
  title?: React.ReactNode;
  /** Trailing the heading, outside it: a subtotal or a "See all" link. */
  action?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const id = React.useId();
  return (
    <section
      aria-labelledby={title ? id : undefined}
      className={cn('flex flex-col gap-1.5', className)}
      {...props}
    >
      {title ? <GroupHeading id={id} title={title} action={action} /> : null}
      <ul
        role="list"
        className="overflow-hidden rounded-2xl bg-card text-card-foreground in-data-panel:border pointer-fine:rounded-xl pointer-fine:border"
      >
        {children}
      </ul>
      {footer ? (
        <div className="px-4 text-footnote text-muted-foreground pointer-fine:px-3">{footer}</div>
      ) : null}
    </section>
  );
}

interface RowProps {
  /** A leading tile: an icon, a category icon or a logo (32 px). */
  icon?: React.ReactNode;
  title: React.ReactNode;
  /** A second line under the title. */
  detail?: React.ReactNode;
  /** Trailing text, usually an amount. */
  value?: React.ReactNode;
  /** Defaults to shown when the row is a link or a button. */
  chevron?: boolean;
  /** A link to a page. */
  to?: string;
  /** A link outside the app, opened in a new tab (an arrow instead of the chevron). */
  href?: string;
  onClick?: () => void;
  className?: string;
  'aria-label'?: string;
  /** The page it links to is the one shown beside the list (`aria-current="page"`, highlighted). */
  current?: boolean;
  /** Without its list item, inside a wrapper that is one (e.g. a `SwipeRow`). */
  bare?: boolean;
}

/** A group's heading (small caps, muted) with an optional trailing action outside the `h2`. */
export function GroupHeading({
  id,
  title,
  action,
  className,
}: {
  id?: string;
  title: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  const heading = (
    <h2
      id={id}
      className={cn(
        'min-w-0 truncate px-4 text-footnote font-medium text-muted-foreground uppercase pointer-fine:px-3',
        !action && className,
      )}
    >
      {title}
    </h2>
  );
  if (action === undefined || action === null) return heading;
  return (
    <div className={cn('flex min-h-6 items-end justify-between gap-3', className)}>
      {heading}
      <div className="shrink-0 px-4 pointer-fine:px-3">{action}</div>
    </div>
  );
}

/** A row of a `GroupedList`: ≥ 44 px with touch, 36 px with a fine pointer. */
export function Row({
  icon,
  title,
  detail,
  value,
  chevron,
  to,
  href,
  onClick,
  className,
  'aria-label': ariaLabel,
  current = false,
  bare = false,
}: RowProps) {
  const interactive = Boolean(to ?? href ?? onClick);
  const showChevron = chevron ?? interactive;
  const body = (
    <>
      {icon ? (
        <span className="flex size-8 shrink-0 items-center justify-center pointer-fine:size-7">
          {icon}
        </span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{title}</span>
        {detail ? (
          <span className="truncate text-subhead text-muted-foreground">{detail}</span>
        ) : null}
      </span>
      {value !== undefined && value !== null ? (
        <span className="shrink-0 text-right">{value}</span>
      ) : null}
      {showChevron ? (
        href ? (
          <ArrowUpRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground/70" />
        ) : (
          <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground/70" />
        )
      ) : null}
    </>
  );
  const cls = cn(
    'flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left text-body pointer-fine:min-h-9 pointer-fine:px-3 pointer-fine:py-1.5',
    interactive &&
      'cursor-pointer outline-none transition-colors duration-fast hover:bg-accent/60 focus-visible:bg-accent active:bg-accent',
    current && 'bg-accent hover:bg-accent',
    className,
  );
  const content = to ? (
    <Link
      to={to}
      className={cls}
      aria-label={ariaLabel}
      aria-current={current ? 'page' : undefined}
    >
      {body}
    </Link>
  ) : href ? (
    <a href={href} target="_blank" rel="noreferrer" className={cls} aria-label={ariaLabel}>
      {body}
    </a>
  ) : onClick ? (
    <button type="button" onClick={onClick} className={cls} aria-label={ariaLabel}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
  if (bare) return content;
  return <li className={rowItemClass(Boolean(icon))}>{content}</li>;
}

/** A `GroupedList` item with its inset separator (from the text, not the screen edge). */
export function rowItemClass(withIcon: boolean): string {
  return cn(
    "relative not-first:before:absolute not-first:before:top-0 not-first:before:right-0 not-first:before:border-t not-first:before:border-border not-first:before:content-['']",
    withIcon
      ? 'not-first:before:left-15 pointer-fine:not-first:before:left-13'
      : 'not-first:before:left-4',
  );
}
