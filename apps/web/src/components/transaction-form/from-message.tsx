import type { SourceMessage } from '@mm/core';
import { MessageSquareTextIcon } from 'lucide-react';
import { Disclosure } from '@/components/ui/disclosure';
import { formatDateTime } from '@/lib/dates';
import { CHANNEL_LABEL } from '@/lib/channel-label';

/**
 * The bank messages a transaction was confirmed from or merged with, collapsed (U2, U7); open
 * when reviewing an Inbox item (U8).
 */
export function FromMessage({
  messages,
  defaultOpen = false,
}: {
  messages: readonly SourceMessage[];
  defaultOpen?: boolean;
}) {
  const first = messages[0];
  if (!first) return null;
  return (
    <Disclosure
      data-testid="from-message"
      defaultOpen={defaultOpen}
      className="pointer-fine:border"
      title={
        <span className="flex items-center gap-2">
          <MessageSquareTextIcon aria-hidden className="size-4 text-muted-foreground" />
          From message{messages.length > 1 ? `s (${messages.length})` : ''}
        </span>
      }
      summary={[first.sender, formatDateTime(first.receivedAt)].filter(Boolean).join(' · ')}
    >
      <div className="flex flex-col divide-y">
        {messages.map((m) => (
          <div key={m.id} className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0">
            <p className="text-sm whitespace-pre-wrap">{m.body}</p>
            <p className="text-xs text-muted-foreground">
              {[m.sender, CHANNEL_LABEL[m.channel], formatDateTime(m.receivedAt)]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        ))}
      </div>
    </Disclosure>
  );
}
