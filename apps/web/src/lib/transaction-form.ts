/**
 * Pure helpers of the Add and Edit form (UX_PLAN U7). Tested without a browser.
 */

const NOTE_PREVIEW = 24;

/**
 * The Details line's summary (SPEC §6.2): what's filled in ("Swiggy · 1 label"), or what the
 * section holds when nothing is.
 */
export function detailsSummary({
  merchant,
  note,
  labelCount,
  time,
  merchantWord = 'merchant',
}: {
  merchant: string | null;
  note: string;
  labelCount: number;
  /** The event's time from the message ("14:32"), if any. */
  time?: string | null;
  /** "merchant", or "payer" for income; null when the type has none (transfers, trades). */
  merchantWord?: string | null;
}): string {
  const parts: string[] = [];
  const m = merchant?.trim();
  if (m) parts.push(m);
  const n = note.trim();
  if (n) parts.push(n.length > NOTE_PREVIEW ? `${n.slice(0, NOTE_PREVIEW - 1).trimEnd()}…` : n);
  if (labelCount > 0) parts.push(`${labelCount} label${labelCount === 1 ? '' : 's'}`);
  if (time) parts.push(`at ${time}`);
  if (parts.length > 0) return parts.join(' · ');
  return merchantWord ? `Add ${merchantWord}, note, labels` : 'Add note, labels';
}

/** "HDFC ··4321": an account as the form's chips and sheets name it. */
export function accountName(a: { name: string; last4: string | null }): string {
  return a.last4 ? `${a.name} ··${a.last4}` : a.name;
}
