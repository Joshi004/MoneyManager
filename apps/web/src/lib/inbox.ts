/** Pasting into the Inbox (Phase 9b), and the events of the message decision log (U2). */
import type { InboxDraft, MessageEventIn } from '@mm/core';
import { TEMPLATES_VERSION, missingFields, type InboxItem } from '@mm/parsers';

/** One message per blank-line-separated block. */
export function splitMessages(text: string): string[] {
  return text
    .split(/\r?\n\s*\r?\n/)
    .map((m) => m.trim())
    .filter(Boolean);
}

/**
 * What the app proposed for an item, for the decision log: the item's own draft, before the
 * owner's picks on the card or changes in the form, so the server can tell what changed.
 */
export function itemEvent(item: InboxItem): MessageEventIn {
  return {
    groupKind: item.groupKind,
    templateIds: item.templateIds,
    parserVersion: TEMPLATES_VERSION,
    proposal: {
      draft: item.draft,
      flag: item.flag,
      why: item.why,
      suggestIgnore: item.suggestIgnore,
      recordedAs: item.recordedAs,
      missing: missingFields(item.draft),
      spans: item.spans,
    },
    editorOpened: false,
  };
}

/**
 * Messages no template reads (Other messages): no template ids or spans. With a draft (Add as
 * transaction) that blank draft is the proposal; Ignore proposes nothing.
 */
export function unparsedEvent(messageIds: readonly string[], draft?: InboxDraft): MessageEventIn {
  return {
    groupKind: 'unparsed',
    templateIds: messageIds.map(() => null),
    parserVersion: TEMPLATES_VERSION,
    proposal: draft
      ? {
          draft,
          flag: null,
          why: null,
          suggestIgnore: false,
          recordedAs: null,
          missing: missingFields(draft),
          spans: messageIds.map(() => []),
        }
      : null,
    editorOpened: false,
  };
}

/** Undo of an Ignore: the same messages and grouping, proposing nothing. */
export function undoEvent(event: MessageEventIn): MessageEventIn {
  return { ...event, proposal: null, editorOpened: false, ignoreReason: null };
}
