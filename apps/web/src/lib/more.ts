import { jobsOverview, type JobInfo } from '@mm/core';

/**
 * System status's line in More (UX_PLAN §5.2, U15; SPEC §7.6 v0.48): core's overall line, with a
 * single problem named ("Exchange rates is late", "Fund NAVs failed"), so it shows without
 * opening the page. A job running with no problem reads "A job is running".
 */
export function jobsSummary(
  jobs: readonly Pick<JobInfo, 'name' | 'label' | 'lastRun' | 'lastSuccessAt'>[],
  now: number,
): string {
  const { problems, line, ordered } = jobsOverview(jobs, now);
  if (problems === 1) {
    const job = ordered[0]!;
    if (job.status.state === 'late') return `${job.label} is late`;
    return job.status.stuck ? `${job.label} didn’t finish` : `${job.label} failed`;
  }
  if (problems === 0 && ordered.some((j) => j.status.state === 'running')) {
    return 'A job is running';
  }
  return line;
}
