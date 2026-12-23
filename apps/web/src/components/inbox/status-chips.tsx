import type { InboxItem, ItemStatus, Missing, Warning } from '@mm/parsers';
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  GlobeIcon,
  LockIcon,
  MessagesSquareIcon,
  BanIcon,
  CircleHelpIcon,
  PencilIcon,
} from 'lucide-react';
import type * as React from 'react';
import type { QuickFix } from '@/lib/inbox-ui';
import { cn } from '@/lib/utils';

const PILL =
  'inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-footnote font-medium whitespace-nowrap [&_svg]:size-3.5 [&_svg]:shrink-0';
// R22: a warning is amber and always says what it is in words; Ready is green.
const TONE = {
  ready: 'bg-income/15 text-income-strong',
  warn: 'bg-warning-fill/15 text-warning',
  info: 'bg-secondary text-secondary-foreground',
} as const;

const MISSING_LABEL: Record<Missing, string> = {
  category: 'Category?',
  account: 'Account?',
  counterAccount: 'To?',
  folio: 'Fund?',
  form: 'Needs review',
};
/** The end of the quick fix's accessible name, after its visible text ("Category? Pick …"). */
const FIX_LABEL: Record<QuickFix, string> = {
  category: 'a category',
  account: 'the account',
  counterAccount: 'the account it went to',
};

function Pill({
  tone,
  icon,
  children,
  ...props
}: React.ComponentProps<'span'> & { tone: keyof typeof TONE; icon?: React.ReactNode }) {
  return (
    <span className={cn(PILL, TONE[tone])} {...props}>
      {icon}
      {children}
    </span>
  );
}

/**
 * What an Inbox item still needs and what's unusual about it (UX_PLAN U8.1), as chips that name
 * the problem. With `onFix`, the one missing field is a button that opens its sheet (U8.2);
 * with `onMerge`, Possible duplicate has a Merge button. `edited`: the open form has changes, so
 * it says what is missing and whether the item is ready, not the card (SPEC §6.7, v0.62).
 */
export function StatusChips({
  item,
  status,
  quickFix,
  edited = false,
  onFix,
  onMerge,
}: {
  item: Pick<InboxItem, 'digits' | 'messages'>;
  status: ItemStatus;
  quickFix: QuickFix | null;
  edited?: boolean;
  onFix?: () => void;
  onMerge?: () => void;
}) {
  const warning = (w: Warning) => {
    switch (w) {
      case 'not_yours':
        return (
          <Pill key={w} tone="warn" icon={<BanIcon aria-hidden />} data-testid="inbox-flag">
            Not your account ··{item.digits}
          </Pill>
        );
      case 'card_closed':
        return (
          <Pill key={w} tone="warn" icon={<BanIcon aria-hidden />} data-testid="inbox-flag">
            Card ··{item.digits} is closed
          </Pill>
        );
      case 'duplicate':
        return onMerge ? (
          <button
            key={w}
            type="button"
            onClick={onMerge}
            className={cn(
              PILL,
              TONE.warn,
              'cursor-pointer outline-none hover:bg-warning-fill/25 focus-visible:ring-[3px] focus-visible:ring-ring/50 relative tap-target',
            )}
          >
            <CopyIcon aria-hidden />
            Possible duplicate · <span className="underline underline-offset-2">Merge</span>
          </button>
        ) : (
          <Pill key={w} tone="warn" icon={<CopyIcon aria-hidden />}>
            Possible duplicate
          </Pill>
        );
      case 'recorded':
        return (
          <Pill key={w} tone="warn" icon={<AlertTriangleIcon aria-hidden />}>
            Partly recorded
          </Pill>
        );
      case 'suggest_ignore':
        return (
          <Pill key={w} tone="warn" icon={<AlertTriangleIcon aria-hidden />}>
            Probably nothing to record
          </Pill>
        );
      case 'foreign_estimate':
        return (
          <Pill key={w} tone="warn" icon={<GlobeIcon aria-hidden />}>
            Foreign amount
          </Pill>
        );
      case 'locked':
        return (
          <Pill key={w} tone="warn" icon={<LockIcon aria-hidden />}>
            Locked month
          </Pill>
        );
    }
  };

  return (
    <div className="flex min-w-0 flex-wrap gap-1.5" data-testid="inbox-status">
      {edited ? (
        <Pill tone="info" icon={<PencilIcon aria-hidden />} data-testid="inbox-edited">
          Edited in the form
        </Pill>
      ) : status.ready ? (
        <Pill tone="ready" icon={<CheckIcon aria-hidden />} data-testid="inbox-ready">
          Ready
        </Pill>
      ) : null}
      {(edited ? [] : status.missing).map((m) =>
        quickFix === m && onFix ? (
          <button
            key={m}
            type="button"
            onClick={onFix}
            aria-label={`${MISSING_LABEL[m]} Pick ${FIX_LABEL[quickFix]}`}
            aria-haspopup="dialog"
            className={cn(
              PILL,
              TONE.warn,
              'cursor-pointer border border-warning-fill/40 outline-none hover:bg-warning-fill/25 focus-visible:ring-[3px] focus-visible:ring-ring/50 relative tap-target',
            )}
          >
            {MISSING_LABEL[m]}
            <span className="font-normal">Pick</span>
            <ChevronDownIcon aria-hidden />
          </button>
        ) : (
          <Pill key={m} tone="warn" icon={<CircleHelpIcon aria-hidden />}>
            {MISSING_LABEL[m]}
          </Pill>
        ),
      )}
      {status.warnings.map(warning)}
      {item.messages.length > 1 ? (
        <Pill tone="info" icon={<MessagesSquareIcon aria-hidden />}>
          {item.messages.length} messages
        </Pill>
      ) : null}
    </div>
  );
}
