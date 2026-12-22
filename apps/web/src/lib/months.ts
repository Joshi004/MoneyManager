/**
 * The months list (UX_PLAN U14.4): one calm row per month with its month-end net worth and its
 * change, a status only when it needs attention, older years and imported months grouped.
 */
import { addMonths, bridgeOpeningMonth, monthOf, type MonthListItem } from '@mm/core';

/** Ready to close: ended, open, live. Open: an imported month unlocked, or one not ended yet. */
export type MonthRowStatus = 'ready' | 'open';

export interface MonthRow {
  item: MonthListItem;
  /** The month-end net worth (Total Cash + Asset Value); null without stored figures. */
  netWorth: number | null;
  /** Against the previous month-end (combined months skipped); null without both. */
  change: number | null;
  status: MonthRowStatus | null;
}

export interface MonthGroups {
  /** Live months of the last 12 months (and the current one), newest first. */
  recent: MonthRow[];
  /** Older live months by year, newest year first. */
  years: { year: string; months: MonthRow[] }[];
  /** Every imported month in one group; null when there are none. */
  imported: { label: string; months: MonthRow[]; open: number } | null;
}

export const isImported = (item: Pick<MonthListItem, 'kind'>) => item.kind === 'snapshot_only';

/** The month-end net worth a row shows (the stored CashAsset Eq, as reports and Net worth). */
export function monthNetWorth(item: MonthListItem): number | null {
  return item.headline?.cashAssetEq ?? null;
}

/** The status chip a month needs, if any; `today` is the local date (YYYY-MM-DD). */
export function monthStatus(item: MonthListItem, today: string): MonthRowStatus | null {
  if (item.status !== 'open') return null;
  const ended = item.month < monthOf(today);
  if (isImported(item) || !ended) return 'open';
  return 'ready';
}

/** The months list grouped (newest first in every group). */
export function groupMonths(items: readonly MonthListItem[], today: string): MonthGroups {
  const byMonth = new Map(items.map((i) => [i.month, i]));
  const sorted = [...items].sort((a, b) => b.month.localeCompare(a.month));
  const toRow = (item: MonthListItem): MonthRow => {
    const netWorth = monthNetWorth(item);
    const before = byMonth.get(bridgeOpeningMonth(items, item.month));
    const previous = before ? monthNetWorth(before) : null;
    return {
      item,
      netWorth,
      change: netWorth === null || previous === null ? null : netWorth - previous,
      status: monthStatus(item, today),
    };
  };

  const since = addMonths(monthOf(today), -12);
  const recent: MonthRow[] = [];
  const years = new Map<string, MonthRow[]>();
  const imported: MonthRow[] = [];
  for (const item of sorted) {
    if (isImported(item)) imported.push(toRow(item));
    else if (item.month >= since) recent.push(toRow(item));
    else {
      const year = item.month.slice(0, 4);
      years.set(year, [...(years.get(year) ?? []), toRow(item)]);
    }
  }

  let importedGroup: MonthGroups['imported'] = null;
  if (imported.length > 0) {
    const first = imported.at(-1)!.item.month.slice(0, 4);
    const last = imported[0]!.item.month.slice(0, 4);
    importedGroup = {
      label: `${first === last ? first : `${first}–${last}`} · imported`,
      months: imported,
      open: imported.filter((r) => r.item.status === 'open').length,
    };
  }
  return {
    recent,
    years: [...years.entries()].map(([year, months]) => ({ year, months })),
    imported: importedGroup,
  };
}

/** A folded group's summary: "12 months", "1 month", "8 months · 1 open". */
export function groupSummary(rows: readonly MonthRow[]): string {
  const open = rows.filter((r) => r.item.status === 'open').length;
  const count = `${rows.length} ${rows.length === 1 ? 'month' : 'months'}`;
  return open > 0 ? `${count} · ${open} open` : count;
}
