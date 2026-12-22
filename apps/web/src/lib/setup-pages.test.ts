import { describe, expect, it } from 'vitest';
import {
  backupCardText,
  backupShortLine,
  backupStatus,
  captureRows,
  scheduleText,
} from './setup-pages';

const NOW = Date.parse('2026-12-23T10:00:00Z');
const DAY = 86_400_000;
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe('backupStatus', () => {
  it('has no backup yet: overdue, without an age', () => {
    for (const at of [null, undefined]) {
      const s = backupStatus(at, NOW);
      expect(s).toEqual({ freshness: 'never', ago: null, overdue: true });
      expect(backupShortLine(s)).toBe('No backup yet');
      expect(backupCardText(s, null).title).toBe('No backup downloaded from the app yet');
    }
  });

  it('reads just now and days ago while fresh', () => {
    const now = backupStatus(ago(10_000), NOW);
    expect(now).toEqual({ freshness: 'fresh', ago: 'just now', overdue: false });
    expect(backupShortLine(now)).toBe('Last backup just now');
    expect(backupCardText(now, 'Today, 15:30')).toEqual({
      title: 'Last backup downloaded just now',
      detail: 'Today, 15:30',
    });
    expect(backupShortLine(backupStatus(ago(3 * DAY), NOW))).toBe('Last backup 3 days ago');
  });

  it('is overdue after 30 days', () => {
    expect(backupStatus(ago(30 * DAY), NOW).overdue).toBe(false);
    const old = backupStatus(ago(31 * DAY), NOW);
    expect(old).toEqual({ freshness: 'stale', ago: '31 days ago', overdue: true });
    expect(backupShortLine(old)).toBe('Overdue: last backup 31 days ago');
    expect(backupCardText(old, 'Sun 22 Nov, 15:30').detail).toBe(
      'Sun 22 Nov, 15:30 · more than 30 days ago',
    );
  });
});

describe('captureRows', () => {
  it('lists every channel in order, Never for a missing one', () => {
    expect(
      captureRows([
        { channel: 'paste', lastReceivedAt: '2026-12-02T08:00:00.000Z' },
        { channel: 'shortcut', lastReceivedAt: null },
      ]),
    ).toEqual([
      { channel: 'shortcut', label: 'iPhone Shortcut', lastReceivedAt: null },
      { channel: 'mac', label: 'Mac sweep', lastReceivedAt: null },
      { channel: 'paste', label: 'Paste', lastReceivedAt: '2026-12-02T08:00:00.000Z' },
    ]);
    expect(captureRows(undefined).map((r) => r.lastReceivedAt)).toEqual([null, null, null]);
  });
});

describe('scheduleText', () => {
  it('says how often a scheduled job runs, and leaves an on-demand line alone', () => {
    expect(scheduleText('Daily at 01:00 UTC (06:30 IST)')).toBe(
      'How often: Daily at 01:00 UTC (06:30 IST)',
    );
    expect(scheduleText('On demand: Investments › Update prices')).toBe(
      'On demand: Investments › Update prices',
    );
  });
});
