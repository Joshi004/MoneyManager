import type { DraftMissing } from '@mm/parsers/statements';
import { ChevronDownIcon, ChevronRightIcon, ClockIcon, InboxIcon } from 'lucide-react';
import type * as React from 'react';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';

// The Inbox's pills (components/inbox/status-chips.tsx): amber says what is missing, in words.
const PILL =
  'relative inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-footnote font-medium whitespace-nowrap [&_svg]:size-3.5 [&_svg]:shrink-0';
const FIX = cn(
  PILL,
  'cursor-pointer border border-warning-fill/40 bg-warning-fill/15 text-warning outline-none tap-target hover:bg-warning-fill/25 focus-visible:ring-[3px] focus-visible:ring-ring/50',
);

const FIX_TEXT: Record<Exclude<DraftMissing, 'holding'>, [label: string, action: string]> = {
  category: ['Category?', 'Pick'],
  account: ['Account?', 'Pick'],
  otherAmount: ['Other amount?', 'Enter'],
};

/** The one thing a row still needs: the chip opens where it's given. */
export function MissingChip({
  missing,
  holdingHref,
  inInbox,
  onFix,
}: {
  missing: DraftMissing;
  /** Add (or the Inbox, for an item waiting there), where a trade gets its holding. */
  holdingHref: string;
  inInbox: boolean;
  onFix: () => void;
}) {
  if (missing === 'holding')
    return (
      <Link to={holdingHref} className={FIX}>
        {inInbox ? 'Confirm it in the Inbox' : 'Add with its holding'}
        <ChevronRightIcon aria-hidden />
      </Link>
    );
  const [label, action] = FIX_TEXT[missing];
  return (
    <button type="button" data-tick aria-haspopup="dialog" onClick={onFix} className={FIX}>
      {label} <span className="font-normal">{action}</span>
      <ChevronDownIcon aria-hidden />
    </button>
  );
}

function InfoPill({ children }: { children: React.ReactNode }) {
  return <span className={cn(PILL, 'bg-secondary text-secondary-foreground')}>{children}</span>;
}

export function FromInboxPill() {
  return (
    <InfoPill>
      <InboxIcon aria-hidden /> From the Inbox
    </InfoPill>
  );
}

export function MayPostPill() {
  return (
    <InfoPill>
      <ClockIcon aria-hidden /> May post later
    </InfoPill>
  );
}
