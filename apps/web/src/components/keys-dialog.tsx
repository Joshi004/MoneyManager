import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { modKey } from '@/lib/hotkeys';

type Rows = [string[], string][];

/**
 * `?` (UX_PLAN U4.6): the keys that exist now, everywhere, in the Transactions list (U9.5), the
 * Accounts list on the Mac (U10.3), the Inbox (U8.7) and the statement review (Phase 11).
 */
export function KeysDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const mod = modKey();
  const groups: [string, Rows][] = [
    [
      'Everywhere',
      [
        [['N'], 'New transaction'],
        [[mod, 'Enter'], 'In the new transaction: save it and add another'],
        [[mod, 'K'], 'Go to a page, run an action or search transactions'],
        [['/'], 'Search transactions (on Transactions, its search field)'],
        [['?'], 'This list'],
        [['Esc'], 'Close a sheet, a dialog or the form beside a list'],
      ],
    ],
    [
      'Transactions',
      [
        [['J', '↓'], 'Next row (with the form open, show it there)'],
        [['K', '↑'], 'Previous row'],
        [['Enter'], 'Open the row'],
      ],
    ],
    [
      'Accounts',
      [
        [['J', '↓'], 'Next account'],
        [['K', '↑'], 'Previous account'],
      ],
    ],
    [
      'Inbox',
      [
        [['J', '↓'], 'Next item'],
        [['K', '↑'], 'Previous item'],
        [['Enter'], 'Confirm the selected item'],
        [['I'], 'Ignore the selected item'],
        [[mod, 'Z'], 'Undo the last Confirm or Ignore'],
      ],
    ],
    [
      'Import statement',
      [
        [['J', '↓'], 'Next row'],
        [['K', '↑'], 'Previous row'],
        [['Space'], 'Tick the row, or take its first choice'],
        [['Enter'], 'Open the row'],
        [[mod, 'Enter'], 'Add the ticked rows'],
      ],
    ],
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
        </DialogHeader>
        {groups.map(([group, rows]) => (
          <section key={group} aria-label={group}>
            <h3 className="text-footnote font-semibold tracking-wide text-muted-foreground uppercase">
              {group}
            </h3>
            <dl className="divide-y">
              {rows.map(([keys, what]) => (
                <div key={what} className="flex items-center gap-4 py-2.5 text-sm">
                  <dt className="flex w-20 shrink-0 gap-1">
                    {keys.map((k) => (
                      <kbd
                        key={k}
                        className="min-w-6 rounded-md border bg-muted px-1.5 py-0.5 text-center font-sans text-xs font-medium"
                      >
                        {k}
                      </kbd>
                    ))}
                  </dt>
                  <dd className="text-muted-foreground">{what}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </DialogContent>
    </Dialog>
  );
}
