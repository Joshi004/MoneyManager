import type { RawMessage } from '@mm/core';
import { ArchiveXIcon } from 'lucide-react';
import { SwipeRow } from '@/components/swipe-row';
import { Button } from '@/components/ui/button';
import { Disclosure } from '@/components/ui/disclosure';
import { formatDateTime } from '@/lib/dates';
import { CHANNEL_LABEL } from '@/lib/channel-label';

/**
 * Messages no template reads (SPEC §6.7; UX_PLAN U8.8): promotions, OTPs and new formats,
 * collapsed under the items. Each can still become a transaction through the form, or be
 * ignored (a button, or a swipe to the left); Ignore all clears them at once.
 */
export function OtherMessages({
  messages,
  busy,
  onAdd,
  onIgnore,
  onIgnoreAll,
}: {
  messages: readonly RawMessage[];
  busy: boolean;
  onAdd: (m: RawMessage) => void;
  onIgnore: (m: RawMessage) => void;
  onIgnoreAll: () => void;
}) {
  return (
    <Disclosure
      data-testid="inbox-others"
      className="mt-6 pointer-fine:border"
      title={`Other messages (${messages.length})`}
      summary="Promotions, OTPs and formats no template reads"
    >
      <div className="flex items-center justify-between gap-3 pb-2">
        <p className="text-footnote text-muted-foreground">Nothing to record in these?</p>
        <Button variant="outline" size="sm" disabled={busy} onClick={onIgnoreAll}>
          Ignore all
        </Button>
      </div>
      <ul className="-mx-4 flex flex-col divide-y border-t">
        {messages.map((m) => (
          <li key={m.id} data-testid="inbox-other">
            <SwipeRow
              label={m.sender ?? 'message'}
              fullSwipe
              menu={false}
              actions={[
                {
                  label: 'Ignore',
                  icon: <ArchiveXIcon />,
                  destructive: true,
                  onAction: () => onIgnore(m),
                },
              ]}
            >
              <div className="flex flex-col gap-2 bg-card px-4 py-3">
                <p className="text-subhead whitespace-pre-wrap">{m.body}</p>
                <p className="text-footnote text-muted-foreground">
                  {[m.sender, CHANNEL_LABEL[m.channel], formatDateTime(m.receivedAt)]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => onIgnore(m)}>
                    Ignore
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => onAdd(m)}>
                    Add as transaction
                  </Button>
                </div>
              </div>
            </SwipeRow>
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}
