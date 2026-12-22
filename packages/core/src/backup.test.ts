import { describe, expect, it } from 'vitest';
import { BACKUP_STALE_DAYS, backupFreshness } from './backup';

const DAY = 86_400_000;
const now = Date.parse('2026-12-23T10:00:00.000Z');
const ago = (ms: number) => new Date(now - ms).toISOString();

describe('backupFreshness (SPEC §6.10, v0.48)', () => {
  it('is never without a recorded backup or with an unreadable time', () => {
    expect(backupFreshness(null, now)).toBe('never');
    expect(backupFreshness('soon', now)).toBe('never');
  });

  it('is fresh up to 30 days and stale after', () => {
    expect(BACKUP_STALE_DAYS).toBe(30);
    expect(backupFreshness(ago(0), now)).toBe('fresh');
    expect(backupFreshness(ago(30 * DAY), now)).toBe('fresh');
    expect(backupFreshness(ago(30 * DAY + 60_000), now)).toBe('stale');
  });
});
