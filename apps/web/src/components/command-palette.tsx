import { Autocomplete } from '@base-ui/react/autocomplete';
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { startKiteCheck, useOutboxStatus, useSyncStatus } from '@/data';
import { buildCommands, filterCommands, type Command, type CommandAction } from '@/lib/commands';
import { setSyncSheet } from '@/lib/sync';
import { afterPanelEntry } from '@/lib/use-back-to-close';
import { useDownloadBackup } from '@/lib/use-download-backup';
import { useRunPriceUpdate } from '@/lib/use-price-update';

const COMMANDS = buildCommands();

const KIND_LABEL: Record<Command['kind'], string> = {
  page: 'Page',
  action: 'Action',
  search: 'Search',
};

/**
 * ⌘K (UX_PLAN U4.6, §5.3): one field that opens any page, runs an action, or searches the
 * transactions for what was typed. Base UI's Autocomplete with its list inline, in the app's
 * dialog; loaded the first time it opens (app-shell.tsx).
 */
export default function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [query, setQuery] = useState('');
  const items = useMemo(() => filterCommands(COMMANDS, query), [query]);
  const highlighted = useRef<Command | undefined>(undefined);
  const navigate = useNavigate();
  const prices = useRunPriceUpdate();
  const { online, refresh } = useSyncStatus();
  const { attention } = useOutboxStatus();
  const backup = useDownloadBackup();

  const actions: Record<CommandAction, () => void> = {
    'update-prices': () => {
      toast('Updating prices…');
      void prices.run();
    },
    'kite-check': startKiteCheck,
    'download-backup': () => {
      const id = toast.loading('Preparing the backup…');
      backup().then(
        ({ tables, rows, saved }) =>
          saved
            ? toast.success(`Backup saved: ${tables} tables, ${rows} rows`, { id })
            : toast.dismiss(id),
        (e: unknown) => toast.error(e instanceof Error ? e.message : 'Export failed', { id }),
      );
    },
    // As More's row: the sheet says what waits when a sync alone can't settle it.
    refresh: () => {
      if (online && attention.length === 0) void refresh();
      else afterPanelEntry(() => setSyncSheet(true));
    },
  };

  function close() {
    setQuery('');
    onOpenChange(false);
  }

  async function run(c: Command | undefined) {
    if (!c) return;
    if (c.to) {
      // Replaces the palette's own history entry (Back closes a panel), then closes it: closing
      // first would pop that entry before the router, which navigates asynchronously, replaces
      // it (lib/use-back-to-close.ts). Back from the page returns to where ⌘K was pressed.
      await navigate(c.to, { replace: true });
      close();
    } else if (c.action) {
      close();
      actions[c.action]();
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Go to</DialogTitle>
        </DialogHeader>
        <Autocomplete.Root
          inline
          open
          items={items}
          filteredItems={items}
          value={query}
          onValueChange={(v, details) => {
            // Picking an item would write its label into the field; the item runs instead.
            if (details.reason === 'input-change' || details.reason === 'input-clear') setQuery(v);
          }}
          onItemHighlighted={(c) => (highlighted.current = c)}
          itemToStringValue={(c: Command) => c.label}
          autoHighlight="always"
        >
          <Autocomplete.Input
            render={<Input />}
            aria-label="Go to"
            placeholder="A page, an action, or a payee to search"
            autoComplete="off"
            autoFocus
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
              // The palette runs the highlighted item itself, once.
              e.preventDefault();
              (e as { preventBaseUIHandler?: () => void }).preventBaseUIHandler?.();
              void run(highlighted.current ?? items[0]);
            }}
          />
          <Autocomplete.List className="-mx-2 mt-2 max-h-[min(24rem,60dvh)] overflow-y-auto overscroll-contain">
            {(c: Command) => (
              <Autocomplete.Item
                key={c.id}
                value={c}
                onClick={() => void run(c)}
                className="flex min-h-11 cursor-default items-center gap-3 rounded-lg px-2 text-base outline-none select-none data-highlighted:bg-accent pointer-fine:min-h-9 pointer-fine:text-sm"
              >
                <c.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="flex-1 truncate">{c.label}</span>
                <span className="text-xs text-muted-foreground">{KIND_LABEL[c.kind]}</span>
              </Autocomplete.Item>
            )}
          </Autocomplete.List>
        </Autocomplete.Root>
      </DialogContent>
    </Dialog>
  );
}
