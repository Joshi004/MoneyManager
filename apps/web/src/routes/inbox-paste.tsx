/**
 * Paste bank messages into the Inbox (SPEC §6.7, Phase 9b; UX_PLAN U8.8): a sheet over the Inbox
 * (a dialog on the Mac). Messages are separated by a blank line; the same text within 24 hours
 * is stored once. `/inbox/paste` is its own route, so the address still works: opened directly,
 * the Inbox is shown underneath (app-shell.tsx).
 */
import { useRef, useState } from 'react';
import { NavigationType, useBlocker, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import { Label, Textarea } from '@/components/ui/input';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import { usePasteMessages } from '@/data';
import { useFormBackgroundPath } from '@/lib/form-background';
import { splitMessages } from '@/lib/inbox';

const MAX_LENGTH = 2000;
const PER_REQUEST = 100;

export function InboxPastePage() {
  const navigate = useNavigate();
  const underneath = useFormBackgroundPath();
  const paste = usePasteMessages();
  const [open, setOpen] = useState(true);
  const [text, setText] = useState('');
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  // Set once the sheet is leaving on purpose (added, discarded): Back doesn't ask then.
  const leaving = useRef(false);
  const all = splitMessages(text);
  const messages = all.filter((m) => m.length <= MAX_LENGTH);
  const tooLong = all.length - messages.length;
  const dirty = text.trim() !== '';

  // Set once messages were added: closing then goes to the Inbox, wherever Paste opened from.
  const didAdd = useRef(false);

  // Back to the page underneath; opened directly, to the Inbox (shown underneath).
  function goBack() {
    leaving.current = true;
    if (underneath !== null && (underneath === '/inbox' || !didAdd.current)) void navigate(-1);
    else void navigate('/inbox', { replace: true });
  }
  function close() {
    leaving.current = true;
    setOpen(false);
  }

  // The browser's Back with text in the field asks first, as the Add form does.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation, historyAction }) =>
      dirty &&
      !leaving.current &&
      historyAction === NavigationType.Pop &&
      nextLocation.key !== currentLocation.key,
  );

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
    didAdd.current = true;
    close();
  }

  const count = messages.length === 1 ? '1 message' : `${messages.length} messages`;
  return (
    <>
      <ResponsivePanel
        open={open}
        onOpenChange={(o) => {
          if (!o) close();
        }}
        dirty={dirty}
        history={false}
        onClosed={goBack}
      >
        <PanelContent initialFocus={fieldRef}>
          <PanelHeader>
            <PanelTitle className="text-title">Paste messages</PanelTitle>
            <PanelDescription>
              Each money movement waits in the Inbox for you to confirm it.
            </PanelDescription>
          </PanelHeader>
          <form onSubmit={submit} className="flex flex-col gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="messages">Bank messages</Label>
              <Textarea
                ref={fieldRef}
                id="messages"
                className="min-h-48 text-sm pointer-fine:min-h-64"
                placeholder="Paste one or more SMS. Leave a blank line between messages."
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <p className="text-footnote text-muted-foreground" data-testid="paste-count">
                {count}
                {tooLong > 0 ? ` · ${tooLong} over ${MAX_LENGTH} characters left out` : ''}
              </p>
            </div>
            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={messages.length === 0 || paste.isPending}
            >
              {paste.isPending ? 'Adding…' : `Add ${count}`}
            </Button>
          </form>
        </PanelContent>
      </ResponsivePanel>
      <Confirm
        open={blocker.state === 'blocked'}
        onOpenChange={(o) => {
          if (!o) blocker.reset?.();
        }}
        title="Discard changes?"
        description="What you've entered here will be lost."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => {
          leaving.current = true;
          blocker.proceed?.();
        }}
      />
    </>
  );
}
