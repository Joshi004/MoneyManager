import { CircleAlertIcon, CloudOffIcon, RefreshCwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useOutboxStatus, useSyncStatus } from '@/data';
import { setSyncSheet } from '@/lib/sync';
import type { SyncBlock } from '@/lib/sync-first';
import { cn } from '@/lib/utils';

/**
 * Why a statement can't be added, a balance reset or a month locked right now (SPEC §7.4; Phase
 * 13e), beside the button it disables: Sync now, or Review for a refused entry. It goes by itself
 * once everything is sent. `block` is from `useSyncFirst`.
 */
export function SyncFirst({ block, needs }: { block: SyncBlock | null; needs: string }) {
  const { sending } = useOutboxStatus();
  const { fetching, refresh } = useSyncStatus();
  if (!block) return null;
  const { action } = block;
  const busy = sending || fetching;
  const Icon =
    action === 'review' ? CircleAlertIcon : action === 'sync' ? RefreshCwIcon : CloudOffIcon;
  return (
    <div
      role="status"
      data-testid="sync-first"
      className={cn(
        'flex min-h-11 items-center gap-2 rounded-xl px-3 py-1 text-left text-sm',
        action === 'review' ? 'bg-warning-fill/15 text-warning' : 'bg-secondary text-foreground',
      )}
    >
      <Icon
        aria-hidden
        className={cn('size-4 shrink-0', action === 'sync' && busy && 'animate-spin')}
      />
      <span className="min-w-0 flex-1">{block.text(needs)}</span>
      {action ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-mr-2 shrink-0"
          disabled={action === 'sync' && busy}
          onClick={() => (action === 'review' ? setSyncSheet(true) : void refresh())}
        >
          {action === 'review' ? 'Review' : 'Sync now'}
        </Button>
      ) : null}
    </div>
  );
}
