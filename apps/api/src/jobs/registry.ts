/**
 * Jobs (PLAN 3.3, 8.1–8.2): which job runs on which Cron Trigger, and the run log (`job_runs`)
 * shown on More → System status. Cron expressions must match wrangler.jsonc `triggers.crons`.
 * Each scheduled job has its own trigger: the jobs of one trigger run in one invocation and share
 * its ~10 ms of CPU (R19). The free plan allows 5 Cron Triggers per account, so the price jobs
 * have none: they run on demand, from Update prices on the Portfolio page (SPEC v0.16).
 */
import { newId, nowIso, type JobName, type JobRun } from '@mm/core';
import { eq, lt } from 'drizzle-orm';
import { jobRuns } from '../db/schema';
import type { Bindings } from '../env';
import { getDb } from '../lib/db';
import { fxRatesJob } from './fx-rates';
import { mfNavsJob } from './mf-navs';
import { stockPricesJob } from './stock-prices';

export const JOBS: Record<
  JobName,
  { label: string; schedule: string; run: (env: Bindings) => Promise<string> }
> = {
  'fx-rates': {
    label: 'Exchange rates',
    schedule: 'Daily at 01:00 UTC (06:30 IST)',
    run: fxRatesJob,
  },
  'stock-prices': {
    label: 'Stock prices',
    schedule: 'On demand: Investments › Update prices',
    run: stockPricesJob,
  },
  'mf-navs': {
    label: 'Fund NAVs',
    schedule: 'On demand: Investments › Update prices',
    run: mfNavsJob,
  },
};

export const CRON_JOBS: Record<string, JobName[]> = {
  '0 1 * * *': ['fx-rates'],
};

/** Runs are kept this long. */
const KEEP_DAYS = 180;

/** Run a job now, logging start, finish, status and message. Never throws. */
export async function runJob(env: Bindings, name: JobName): Promise<JobRun> {
  const db = getDb(env.DB);
  const startedAt = nowIso();
  const run: JobRun = {
    id: newId(),
    job: name,
    startedAt,
    finishedAt: null,
    status: 'running',
    message: null,
  };
  await db.insert(jobRuns).values({ ...run, createdAt: startedAt });
  try {
    run.message = await JOBS[name].run(env);
    run.status = 'success';
  } catch (e) {
    run.message = e instanceof Error ? e.message : String(e);
    run.status = 'failed';
    console.error(`Job ${name} failed: ${run.message}`);
  }
  run.finishedAt = nowIso();
  await db
    .update(jobRuns)
    .set({ status: run.status, message: run.message, finishedAt: run.finishedAt })
    .where(eq(jobRuns.id, run.id));
  const cutoff = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString();
  await db.delete(jobRuns).where(lt(jobRuns.startedAt, cutoff));
  return run;
}

/** The Cron Trigger handler: run every job registered for this cron expression. */
export async function runScheduled(cron: string, env: Bindings): Promise<void> {
  const names = CRON_JOBS[cron];
  if (!names) {
    console.warn(`No job registered for cron "${cron}"`);
    return;
  }
  await Promise.all(names.map((name) => runJob(env, name)));
}
