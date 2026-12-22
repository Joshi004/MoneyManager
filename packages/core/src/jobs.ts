/**
 * Job states on System status (SPEC §7.6 v0.48, UX_PLAN U15): each job's state in words, from its
 * last run, its last success and the time now. Pure; computed in the browser (R19).
 */
import type { JobInfo, JobName } from './schemas';

const HOUR = 3_600_000;

/** How often a job should succeed, and the grace before it reads as Late. null = on demand. */
export const JOB_EXPECTED: Record<JobName, { everyMs: number | null; graceMs: number }> = {
  'fx-rates': { everyMs: 24 * HOUR, graceMs: 6 * HOUR },
  'stock-prices': { everyMs: null, graceMs: 0 },
  'mf-navs': { everyMs: null, graceMs: 0 },
};

/** A run still `running` after this long didn't finish (a Worker stopped mid-run). */
export const JOB_STUCK_MS = 15 * 60_000;

export type JobState = 'ok' | 'late' | 'failed' | 'never' | 'running';

export const JOB_STATE_LABEL: Record<JobState, string> = {
  ok: 'OK',
  late: 'Late',
  failed: 'Failed',
  never: 'No runs yet',
  running: 'Running',
};

/** Sort order on System status: problems first. */
export const JOB_STATE_RANK: Record<JobState, number> = {
  failed: 0,
  late: 1,
  running: 2,
  never: 3,
  ok: 4,
};

export interface JobStateInfo {
  state: JobState;
  /** True when the last run is still `running` after `JOB_STUCK_MS` (shown "Didn't finish"). */
  stuck: boolean;
  /** When the next success was due (ISO), for a scheduled job that has succeeded; else null. */
  dueAt: string | null;
}

type JobLike = Pick<JobInfo, 'name' | 'lastRun' | 'lastSuccessAt'>;

/**
 * A job's state now: Failed (the last run failed, or is stuck) beats Running, which beats Late;
 * on-demand jobs are never Late.
 */
export function jobState(job: JobLike, now: number): JobStateInfo {
  const expected = JOB_EXPECTED[job.name];
  const success = job.lastSuccessAt ? Date.parse(job.lastSuccessAt) : null;
  const dueAt =
    expected?.everyMs != null && success !== null
      ? new Date(success + expected.everyMs + expected.graceMs).toISOString()
      : null;
  const run = job.lastRun;
  if (!run) return { state: 'never', stuck: false, dueAt };
  if (run.status === 'failed') return { state: 'failed', stuck: false, dueAt };
  if (run.status === 'running') {
    // A run in progress shows as Running, even past its due time; one that never finished failed.
    const stuck = now - Date.parse(run.startedAt) > JOB_STUCK_MS;
    return { state: stuck ? 'failed' : 'running', stuck, dueAt };
  }
  if (dueAt !== null && now > Date.parse(dueAt)) return { state: 'late', stuck: false, dueAt };
  return { state: 'ok', stuck: false, dueAt };
}

export interface JobsOverview<J> {
  /** Failed and Late jobs. */
  problems: number;
  /** "All good" · "1 problem" · "N problems" · "No runs yet" (every job never ran). */
  line: string;
  /** The jobs, problems first (by `JOB_STATE_RANK`), otherwise in their given order. */
  ordered: (J & { status: JobStateInfo })[];
}

/** The overall line and the jobs in the order System status lists them. */
export function jobsOverview<J extends JobLike>(jobs: readonly J[], now: number): JobsOverview<J> {
  const withState = jobs.map((job, i) => ({ job, i, status: jobState(job, now) }));
  const problems = withState.filter(
    (j) => j.status.state === 'failed' || j.status.state === 'late',
  ).length;
  const allNever = jobs.length > 0 && withState.every((j) => j.status.state === 'never');
  const line =
    problems === 1
      ? '1 problem'
      : problems > 1
        ? `${problems} problems`
        : allNever
          ? 'No runs yet'
          : 'All good';
  const ordered = withState
    .sort((a, b) => JOB_STATE_RANK[a.status.state] - JOB_STATE_RANK[b.status.state] || a.i - b.i)
    .map(({ job, status }) => ({ ...job, status }));
  return { problems, line, ordered };
}
