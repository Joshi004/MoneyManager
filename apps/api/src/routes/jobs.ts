import {
  JOB_NAMES,
  JobNameSchema,
  validationError,
  type JobInfo,
  type JobRun,
  type JobsResponse,
} from '@mm/core';
import { and, desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { jobRuns, type JobRunRow } from '../db/schema';
import type { AppEnv } from '../env';
import { JOBS, runJob } from '../jobs/registry';
import { getDb } from '../lib/db';

export const jobsRoute = new Hono<AppEnv>();

const toRun = ({ createdAt: _createdAt, ...run }: JobRunRow): JobRun => run;

/** Each job's last run and last success, plus the most recent runs (System status). */
jobsRoute.get('/', async (c) => {
  const db = getDb(c.env.DB);
  const jobs: JobInfo[] = await Promise.all(
    JOB_NAMES.map(async (name) => {
      const [last, lastSuccess] = await Promise.all([
        db.query.jobRuns.findFirst({
          where: eq(jobRuns.job, name),
          orderBy: desc(jobRuns.startedAt),
        }),
        db.query.jobRuns.findFirst({
          where: and(eq(jobRuns.job, name), eq(jobRuns.status, 'success')),
          orderBy: desc(jobRuns.startedAt),
        }),
      ]);
      return {
        name,
        label: JOBS[name].label,
        schedule: JOBS[name].schedule,
        lastRun: last ? toRun(last) : null,
        lastSuccessAt: lastSuccess?.finishedAt ?? null,
      };
    }),
  );
  const recent = await db.select().from(jobRuns).orderBy(desc(jobRuns.startedAt)).limit(20);
  const body: JobsResponse = { jobs, recent: recent.map(toRun) };
  return c.json(body);
});

/** Run a job now ("Run now"). Returns the finished run, successful or not. */
jobsRoute.post('/:job/run', async (c) => {
  const parsed = JobNameSchema.safeParse(c.req.param('job'));
  if (!parsed.success) throw validationError('Unknown job', 'job');
  return c.json(await runJob(c.env, parsed.data));
});
