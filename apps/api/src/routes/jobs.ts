import {
  JOB_NAMES,
  JobNameSchema,
  validationError,
  type CaptureChannel,
  type InboxChannel,
  type JobInfo,
  type JobRun,
  type JobsResponse,
} from '@mm/core';
import { and, desc, eq, isNull, max } from 'drizzle-orm';
import { Hono } from 'hono';
import { jobRuns, rawMessages, type JobRunRow } from '../db/schema';
import type { AppEnv } from '../env';
import { JOBS, runJob } from '../jobs/registry';
import { getDb } from '../lib/db';

export const jobsRoute = new Hono<AppEnv>();

const toRun = ({ createdAt: _createdAt, ...run }: JobRunRow): JobRun => run;

/** The channels in the order System status lists them (SPEC §7.6, v0.48). */
const CAPTURE_CHANNELS: InboxChannel[] = ['shortcut', 'mac', 'paste'];

/**
 * Each job's last run and last success, the most recent runs, and when the newest message from
 * each capture channel was received (System status).
 */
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
  const [recent, latest] = await Promise.all([
    db.select().from(jobRuns).orderBy(desc(jobRuns.startedAt)).limit(20),
    db
      .select({ channel: rawMessages.channel, lastReceivedAt: max(rawMessages.receivedAt) })
      .from(rawMessages)
      .where(isNull(rawMessages.deletedAt))
      .groupBy(rawMessages.channel),
  ]);
  const capture: CaptureChannel[] = CAPTURE_CHANNELS.map((channel) => ({
    channel,
    lastReceivedAt: latest.find((l) => l.channel === channel)?.lastReceivedAt ?? null,
  }));
  const body: JobsResponse = { jobs, recent: recent.map(toRun), capture };
  return c.json(body);
});

/** Run a job now ("Run now"). Returns the finished run, successful or not. */
jobsRoute.post('/:job/run', async (c) => {
  const parsed = JobNameSchema.safeParse(c.req.param('job'));
  if (!parsed.success) throw validationError('Unknown job', 'job');
  return c.json(await runJob(c.env, parsed.data));
});
