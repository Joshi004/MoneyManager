import type { JobInfo, JobRun } from '@mm/core';
import { describe, expect, it } from 'vitest';
import { jobsSummary } from './more';

const HOUR = 3_600_000;
const now = Date.parse('2026-12-23T10:00:00.000Z');
const ago = (ms: number) => new Date(now - ms).toISOString();

const run = (status: JobRun['status'], msAgo = HOUR): JobRun => ({
  id: 'r',
  job: 'fx-rates',
  startedAt: ago(msAgo),
  finishedAt: status === 'running' ? null : ago(msAgo),
  status,
  message: null,
});
const job = (
  name: JobInfo['name'],
  label: string,
  lastRun: JobRun | null,
  successMsAgo: number | null = lastRun?.status === 'success' ? HOUR : null,
) => ({
  name,
  label,
  lastRun,
  lastSuccessAt: successMsAgo === null ? null : ago(successMsAgo),
});

describe('jobsSummary (SPEC §7.6, v0.48)', () => {
  it('names a single problem', () => {
    expect(
      jobsSummary(
        [
          job('fx-rates', 'Exchange rates', run('success')),
          job('mf-navs', 'Fund NAVs', run('failed')),
        ],
        now,
      ),
    ).toBe('Fund NAVs failed');
    expect(
      jobsSummary([job('fx-rates', 'Exchange rates', run('success', 31 * HOUR), 31 * HOUR)], now),
    ).toBe('Exchange rates is late');
    expect(jobsSummary([job('fx-rates', 'Exchange rates', run('running', HOUR))], now)).toBe(
      'Exchange rates didn’t finish',
    );
  });

  it('counts several problems', () => {
    expect(
      jobsSummary(
        [
          job('fx-rates', 'Exchange rates', run('failed')),
          job('mf-navs', 'Fund NAVs', run('failed')),
        ],
        now,
      ),
    ).toBe('2 problems');
  });

  it('then a running job, all good, or no runs yet', () => {
    expect(
      jobsSummary(
        [
          job('fx-rates', 'Exchange rates', run('success')),
          job('mf-navs', 'Fund NAVs', run('running', 60_000)),
        ],
        now,
      ),
    ).toBe('A job is running');
    expect(
      jobsSummary(
        [job('fx-rates', 'Exchange rates', run('success')), job('mf-navs', 'Fund NAVs', null)],
        now,
      ),
    ).toBe('All good');
    expect(jobsSummary([job('mf-navs', 'Fund NAVs', null)], now)).toBe('No runs yet');
  });
});
