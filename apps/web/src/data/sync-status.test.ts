import { describe, expect, it } from 'vitest';
import { formatUpdatedAgo } from './sync-status';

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
