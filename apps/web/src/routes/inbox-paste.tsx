/**
 * Paste bank messages into the Inbox (SPEC §6.7, Phase 9b). Messages are separated by a blank
 * line; the same text within 24 hours is stored once.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { LargeTitleHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Label, Textarea } from '@/components/ui/input';
import { usePasteMessages } from '@/data';
import { splitMessages } from '@/lib/inbox';

const MAX_LENGTH = 2000;
const PER_REQUEST = 100;

export function InboxPastePage() {
  const navigate = useNavigate();
  const paste = usePasteMessages();
  const [text, setText] = useState('');
  const all = splitMessages(text);
  const messages = all.filter((m) => m.length <= MAX_LENGTH);
  const tooLong = all.length - messages.length;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (messages.length === 0) return;
    const receivedAt = new Date().toISOString();
    const utcOffset = -new Date().getTimezoneOffset();
    let added = 0;
    let duplicates = 0;
    try {
      for (let i = 0; i < messages.length; i += PER_REQUEST) {
        const chunk = messages.slice(i, i + PER_REQUEST).map((body) => ({
          body,
          channel: 'paste' as const,
          receivedAt,
          utcOffset,
        }));
        const res = await paste.mutateAsync(chunk);
        added += res.added;
        duplicates += res.duplicates;
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not add the messages');
      return;
    }
    toast.success(`${added} added${duplicates > 0 ? `, ${duplicates} already there` : ''}`);
    navigate('/inbox', { replace: true });
  }

  return (
    <div>
      <LargeTitleHeader title="Paste messages" back="/inbox" />
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="messages">Bank messages</Label>
          <Textarea
            id="messages"
            className="min-h-64 text-sm"
            placeholder="Paste one or more SMS. Leave a blank line between messages."
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <p className="text-sm text-muted-foreground" data-testid="paste-count">
            {messages.length === 1 ? '1 message' : `${messages.length} messages`}
            {tooLong > 0 ? ` · ${tooLong} over ${MAX_LENGTH} characters left out` : ''}
          </p>
        </div>
        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={messages.length === 0 || paste.isPending}
        >
          {paste.isPending
            ? 'Adding…'
            : `Add ${messages.length === 1 ? '1 message' : `${messages.length} messages`}`}
        </Button>
      </form>
    </div>
  );
}
