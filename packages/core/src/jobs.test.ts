import { describe, expect, it } from 'vitest';
import { JOB_STATE_LABEL, jobState, jobsOverview } from './jobs';
import type { JobInfo, JobRun } from './schemas';

const HOUR = 3_600_000;
const now = Date.parse('2026-12-23T10:00:00.000Z');
const ago = (ms: number) => new Date(now - ms).toISOString();

const run = (status: JobRun['status'], startedMsAgo: number): JobRun => ({
  id: `r-${status}-${startedMsAgo}`,
  job: 'fx-rates',
  startedAt: ago(startedMsAgo),
  finishedAt: status === 'running' ? null : ago(startedMsAgo - 1000),
  status,
  message: null,
});
const job = (
  name: JobInfo['name'],
  lastRun: JobRun | null,
  lastSuccessMsAgo: number | null = null,
): JobInfo => ({
  name,
  label: name,
  schedule: '',
  lastRun,
  lastSuccessAt: lastSuccessMsAgo === null ? null : ago(lastSuccessMsAgo),
});

describe('jobState (SPEC §7.6, v0.48)', () => {
  it('is OK after a recent success, with the next success due 30 h after it', () => {
    const s = jobState(job('fx-rates', run('success', 2 * HOUR), 2 * HOUR), now);
    expect(s).toEqual({ state: 'ok', stuck: false, dueAt: ago(2 * HOUR - 30 * HOUR) });
    expect(JOB_STATE_LABEL[s.state]).toBe('OK');
  });

  it('is Late once the last success is older than 24 h + 6 h, not before', () => {
    const late = 30 * HOUR + 60_000;
    expect(jobState(job('fx-rates', run('success', late), late), now).state).toBe('late');
    expect(jobState(job('fx-rates', run('success', 29 * HOUR), 29 * HOUR), now).state).toBe('ok');
  });

  it('is Failed when the last run failed, even with a recent success before it', () => {
    const s = jobState(job('fx-rates', run('failed', HOUR), 3 * HOUR), now);
    expect(s.state).toBe('failed');
    expect(s.stuck).toBe(false);
    // A failure also beats Late.
    expect(jobState(job('fx-rates', run('failed', HOUR), 40 * HOUR), now).state).toBe('failed');
  });

  it('is Failed ("Didn’t finish") when a run is still running after 15 minutes', () => {
    expect(jobState(job('fx-rates', run('running', 16 * 60_000), 2 * HOUR), now)).toMatchObject({
      state: 'failed',
      stuck: true,
    });
    expect(jobState(job('fx-rates', run('running', 5 * 60_000), 2 * HOUR), now)).toMatchObject({
      state: 'running',
      stuck: false,
    });
    // A run in progress isn't Late while it runs.
    expect(jobState(job('fx-rates', run('running', 60_000), 40 * HOUR), now).state).toBe('running');
  });

  it('is No runs yet without a run', () => {
    expect(jobState(job('fx-rates', null), now)).toEqual({
      state: 'never',
      stuck: false,
      dueAt: null,
    });
  });

  it('never calls an on-demand job Late', () => {
    const old = 90 * 24 * HOUR;
    expect(jobState(job('stock-prices', run('success', old), old), now)).toEqual({
      state: 'ok',
      stuck: false,
      dueAt: null,
    });
    expect(jobState(job('mf-navs', run('failed', old), null), now).state).toBe('failed');
  });
});

describe('jobsOverview', () => {
  it('lists problems first and counts them', () => {
    const fx = job('fx-rates', run('success', 31 * HOUR), 31 * HOUR);
    const stocks = job('stock-prices', run('success', HOUR), HOUR);
    const navs = job('mf-navs', run('failed', HOUR));
    const one = jobsOverview([stocks, fx], now);
    expect(one.line).toBe('1 problem');
    expect(one.problems).toBe(1);
    expect(one.ordered.map((j) => [j.name, j.status.state])).toEqual([
      ['fx-rates', 'late'],
      ['stock-prices', 'ok'],
    ]);
    const two = jobsOverview([stocks, fx, navs], now);
    expect(two.line).toBe('2 problems');
    expect(two.ordered.map((j) => j.name)).toEqual(['mf-navs', 'fx-rates', 'stock-prices']);
  });

  it('reads All good, or No runs yet when nothing has run', () => {
    const fx = job('fx-rates', run('success', HOUR), HOUR);
    expect(jobsOverview([fx, job('mf-navs', null)], now).line).toBe('All good');
    expect(jobsOverview([job('fx-rates', null), job('mf-navs', null)], now)).toMatchObject({
      line: 'No runs yet',
      problems: 0,
    });
    // The given order is kept among equal states.
    expect(
      jobsOverview([job('mf-navs', null), job('stock-prices', null)], now).ordered.map(
        (j) => j.name,
      ),
    ).toEqual(['mf-navs', 'stock-prices']);
  });
});
