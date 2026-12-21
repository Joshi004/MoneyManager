import { useLocation, useNavigate } from 'react-router';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useLayout } from '@/lib/layout';
import { cn } from '@/lib/utils';

const SEGMENTS = [
  { value: '/net-worth', label: 'Net worth' },
  { value: '/accounts', label: 'Accounts' },
  { value: '/investments', label: 'Investments' },
] as const;

type Segment = (typeof SEGMENTS)[number]['value'];

/**
 * The Wealth tab's switch, Net worth · Accounts · Investments (UX_PLAN §5.2), at the top of
 * those pages on phones and tablets. The desktop has the three in its sidebar instead.
 * Switching replaces the history entry, so Back leaves Wealth rather than stepping through
 * the segments.
 */
export function WealthSegments({ className }: { className?: string }) {
  const { layout } = useLayout();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  if (layout === 'desktop') return null;
  const current = SEGMENTS.find((s) => pathname === s.value)?.value ?? '/net-worth';
  return (
    <SegmentedControl<Segment>
      aria-label="Wealth"
      value={current}
      onChange={(to) => navigate(to, { replace: true })}
      options={SEGMENTS}
      className={cn('mb-4 w-full', className)}
    />
  );
}
