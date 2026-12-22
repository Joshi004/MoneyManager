import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { modKey } from '@/lib/hotkeys';

/** `?` (UX_PLAN U4.6): the keys that exist now. */
export function KeysDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const rows: [string[], string][] = [
    [['N'], 'New transaction'],
    [[modKey(), 'Enter'], 'In the new transaction: save it and add another'],
    [[modKey(), 'K'], 'Go to a page, run an action or search transactions'],
    [['?'], 'This list'],
    [['Esc'], 'Close a sheet or dialog'],
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
        </DialogHeader>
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
      </DialogContent>
    </Dialog>
  );
}
