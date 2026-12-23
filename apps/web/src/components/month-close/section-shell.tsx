import type { CloseSection } from '@mm/core';
import type * as React from 'react';
import { useId } from 'react';
import { sectionId } from '@/lib/month-close';
import { SectionTitle } from '@/components/ui/misc';

/**
 * A section of the month-close checklist (UX_PLAN U14.2): a heading the progress bar's links
 * scroll to (below the phone's fixed bar), an optional action beside it and a line saying what
 * it asks for.
 */
export function CloseSectionShell({
  section,
  title,
  description,
  action,
  children,
}: {
  section: CloseSection;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section
      id={sectionId(section)}
      aria-labelledby={id}
      className="scroll-mt-[calc(env(safe-area-inset-top)+4rem)] space-y-2"
    >
      <div className="flex min-h-11 items-center justify-between gap-3 px-1">
        <SectionTitle id={id}>{title}</SectionTitle>
        {action}
      </div>
      {description ? (
        <p className="px-1 text-subhead text-muted-foreground">{description}</p>
      ) : null}
      {children}
    </section>
  );
}
