/**
 * What the owner sees of offline entry (SPEC §7.4; Phase 13d): the banner's line, why an entry was
 * refused, and the sync sheet's open state. The outbox itself is in data/outbox.ts; the sheet's
 * list is in sync-items.ts, which loads with the sheet.
 */
import { isGone, isHandledElsewhere, type OutboxOp } from '@mm/core';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { isSessionExpired } from '@/data/session';

/** "1 entry", "2 entries". */
export const entryCount = (n: number) => (n === 1 ? '1 entry' : `${n} entries`);

/** How many transactions some operations are about. */
export const countOf = (ops: readonly OutboxOp[]) => new Set(ops.map((op) => op.entityId)).size;

export const attentionText = (n: number) =>
  `${entryCount(n)} ${n === 1 ? 'needs' : 'need'} attention`;

/** The toast of something only this device has yet: "Saved on this device · sends when connected". */
export const hereText = (done: string) =>
  `${done} on this device · sends ${isSessionExpired() ? 'after you log in again' : 'when connected'}`;

/** Why an entry needs attention, in the owner's words. */
export function reasonFor(op: OutboxOp): string {
  if (isGone(op)) return 'Deleted on another device';
  if (isHandledElsewhere(op)) return 'Already handled on another device';
  if (op.state !== 'rejected') return "The server can't save it right now. The app keeps trying.";
  return op.error?.message ?? 'Could not save';
}

// ---------- The banner ----------

export interface SyncLine {
  text: string;
  /** What tapping does: open the sheet (Review, or the whole line), Sync now, or Retry. */
  action: 'review' | 'open' | 'sync' | 'retry' | null;
}

/** The pages whose figures come from the server as they are, without waiting entries. */
const SERVER_FIGURES = /^\/(stats|net-worth|investments|months)(\/|$)/;

/** The one line under the page title, or null when all is well. The most pressing thing wins. */
export function syncLine(s: {
  online: boolean;
  /** A refresh failed. */
  failed: boolean;
  /** This page was never loaded on this device and waits for the connection. */
  unloaded: boolean;
  /** "5 min ago", or null when nothing is loaded. */
  ago: string | null;
  count: number;
  attention: number;
  sending: boolean;
  /** The entries have waited long enough to be worth a line (see `useWaitsLong`). */
  late: boolean;
  pathname: string;
}): SyncLine | null {
  const offline = s.online ? [] : ['Offline'];
  const line = (action: SyncLine['action'], ...parts: string[]): SyncLine => ({
    text: [...offline, ...parts].join(' · '),
    action,
  });
  if (s.attention > 0) return line('review', attentionText(s.attention));
  const waiting = `${s.count} waiting`;
  const figures = SERVER_FIGURES.test(s.pathname) ? ['not in these figures yet'] : [];
  if (!s.online) {
    const unloaded = s.unloaded ? ['this page loads when you’re back online'] : [];
    if (s.count > 0) return line('open', waiting, ...(s.unloaded ? unloaded : figures));
    return line(null, ...(s.unloaded ? unloaded : s.ago ? [`updated ${s.ago}`] : []));
  }
  if (s.count > 0 && s.late) {
    if (s.sending) return line('open', `Sending ${s.count}…`);
    return line('sync', ...(s.failed ? ["Couldn't refresh"] : []), waiting, ...figures);
  }
  return s.failed ? line('retry', "Couldn't refresh") : null;
}

const LATE_MS = 1_000;
/** When entries began to wait, across pages: a new page's banner doesn't start over. 0: none do. */
let waitingSince = 0;

/**
 * Whether entries have been waiting for over a second. Those sent faster (the app opening, a quick
 * retry) never show a banner, so the page doesn't jump for them.
 */
export function useWaitsLong(waits: boolean): boolean {
  const [late, setLate] = useState(() => waitingSince > 0 && Date.now() - waitingSince >= LATE_MS);
  useEffect(() => {
    if (!waits) {
      waitingSince = 0;
      return;
    }
    waitingSince ||= Date.now();
    const left = Math.max(0, waitingSince + LATE_MS - Date.now());
    const id = setTimeout(() => setLate(true), left);
    return () => {
      clearTimeout(id);
      setLate(false);
    };
  }, [waits]);
  return waits && late;
}

// ---------- The sheet ----------

let sheetOpen = false;
const listeners = new Set<() => void>();

/** One sheet for the whole app: the banner that opened it may go while it is open. */
export function setSyncSheet(open: boolean): void {
  sheetOpen = open;
  listeners.forEach((listener) => listener());
}

export function useSyncSheetOpen(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => sheetOpen,
  );
}
