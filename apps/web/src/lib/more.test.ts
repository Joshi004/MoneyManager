import type { JobRun } from '@mm/core';
import { describe, expect, it } from 'vitest';
import { jobsSummary } from './more';

const run = (status: JobRun['status']): JobRun => ({
  id: 'r',
  job: 'fx-rates',
  startedAt: '2026-12-21T00:00:00Z',
  finishedAt: null,
  status,
  message: null,
});
const job = (label: string, status: JobRun['status'] | null) => ({
  label,
  lastRun: status ? run(status) : null,
});

describe('jobsSummary', () => {
  it('names a failed job first', () => {
    expect(jobsSummary([job('Exchange rates', 'failed'), job('Stock prices', 'running')])).toBe(
      'Exchange rates failed',
    );
    expect(jobsSummary([job('A', 'failed'), job('B', 'failed')])).toBe('2 jobs failed');
  });
  it('then a running job, then all good', () => {
    expect(jobsSummary([job('A', 'success'), job('B', 'running')])).toBe('A job is running');
    expect(jobsSummary([job('A', 'success'), job('B', null)])).toBe('All jobs ran');
    expect(jobsSummary([job('A', null)])).toBe('No runs yet');
  });
});
