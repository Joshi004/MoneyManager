import { describe, expect, it } from 'vitest';
import { formatUpdatedAgo, refreshFailed, waitingForConnection } from './sync-status';

describe('formatUpdatedAgo', () => {
  const now = Date.UTC(2026, 11, 17, 12, 0, 0);
  const ago = (ms: number) => formatUpdatedAgo(now - ms, now);
  const MIN = 60_000;

  it('describes how old the data is', () => {
    expect(ago(0)).toBe('just now');
    expect(ago(59_000)).toBe('just now');
    expect(ago(MIN)).toBe('1 min ago');
    expect(ago(59 * MIN)).toBe('59 min ago');
    expect(ago(60 * MIN)).toBe('1 h ago');
    expect(ago(23 * 60 * MIN)).toBe('23 h ago');
    expect(ago(24 * 60 * MIN)).toBe('1 day ago');
    expect(ago(3 * 24 * 60 * MIN)).toBe('3 days ago');
  });

  it('never shows a negative age (clock skew)', () => {
    expect(formatUpdatedAgo(now + 5 * MIN, now)).toBe('just now');
  });
});

describe('refreshFailed', () => {
  const q = (dataUpdatedAt: number, errorUpdatedAt: number, fetchStatus = 'idle') => ({
    dataUpdatedAt,
    errorUpdatedAt,
    fetchStatus,
  });

  it('is true when a refresh failed after the data on screen was loaded', () => {
    expect(refreshFailed([q(100, 0), q(100, 200)])).toBe(true);
  });
  it('is false when the data is newer than the last error, or a retry is running', () => {
    expect(refreshFailed([q(300, 200)])).toBe(false);
    expect(refreshFailed([q(100, 200, 'fetching')])).toBe(false);
  });
  it("is false for a first load that failed (its page shows the error)", () => {
    expect(refreshFailed([q(0, 200)])).toBe(false);
    expect(refreshFailed([])).toBe(false);
  });
});

describe('waitingForConnection', () => {
  it('is true when a query on screen never loaded and is paused offline', () => {
    expect(waitingForConnection([{ status: 'success', fetchStatus: 'idle' }])).toBe(false);
    expect(
      waitingForConnection([
        { status: 'success', fetchStatus: 'paused' },
        { status: 'pending', fetchStatus: 'paused' },
      ]),
    ).toBe(true);
    expect(waitingForConnection([{ status: 'pending', fetchStatus: 'fetching' }])).toBe(false);
    expect(waitingForConnection([])).toBe(false);
  });
});
