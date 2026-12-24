import type { InboxChannel } from '@mm/core';

/** How a message reached the Inbox ("Last message 13:05 · iPhone Shortcut"). */
export const CHANNEL_LABEL: Record<InboxChannel, string> = {
  paste: 'Pasted',
  shortcut: 'iPhone Shortcut',
  mac: 'Mac sweep',
};
