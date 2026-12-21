/** Pasting into the Inbox (Phase 9b). */

/** One message per blank-line-separated block. */
export function splitMessages(text: string): string[] {
  return text
    .split(/\r?\n\s*\r?\n/)
    .map((m) => m.trim())
    .filter(Boolean);
}
