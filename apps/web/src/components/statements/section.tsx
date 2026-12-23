import { useId, useState } from 'react';
import type * as React from 'react';
import { Disclosure } from '@/components/ui/disclosure';
import { SectionTitle } from '@/components/ui/misc';

/** A group of the review: its title and count, one action beside it, and its rows in one card. */
export function ReviewSection({
  title,
  count,
  action,
  description,
  testId,
  children,
}: {
  title: string;
  count: number;
  action?: React.ReactNode;
  description?: string;
  testId: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} data-testid={testId} className="space-y-2">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 px-1 pointer-fine:min-h-9">
        <SectionTitle id={id}>
          {title} <span className="font-normal text-muted-foreground tabular-nums">{count}</span>
        </SectionTitle>
        {action}
      </div>
      {description ? (
        <p className="px-1 text-subhead text-muted-foreground">{description}</p>
      ) : null}
      <ul role="list" className="divide-y overflow-hidden rounded-2xl bg-card pointer-fine:border">
        {children}
      </ul>
    </section>
  );
}

/** A collapsed group, for information. Its rows are drawn once it is opened (there may be many). */
export function QuietSection({
  title,
  summary,
  testId,
  children,
}: {
  title: string;
  summary?: string;
  testId: string;
  children: () => React.ReactNode;
}) {
  const [opened, setOpened] = useState(false);
  return (
    <Disclosure
      className="pointer-fine:border"
      title={title}
      summary={summary}
      data-testid={testId}
      onToggle={(e) => {
        if (e.currentTarget.open) setOpened(true);
      }}
    >
      {opened ? (
        <ul role="list" className="-mx-2 divide-y">
          {children()}
        </ul>
      ) : null}
    </Disclosure>
  );
}
