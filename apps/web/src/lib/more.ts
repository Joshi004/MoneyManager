import type { JobInfo } from '@mm/core';

/**
 * System status's line in More (UX_PLAN §5.2): the worst state among the scheduled jobs' last
 * runs, named, so a failure is visible without opening the page.
 */
export function jobsSummary(jobs: readonly Pick<JobInfo, 'label' | 'lastRun'>[]): string {
  const failed = jobs.filter((j) => j.lastRun?.status === 'failed');
  if (failed.length === 1) return `${failed[0]!.label} failed`;
  if (failed.length > 1) return `${failed.length} jobs failed`;
  if (jobs.some((j) => j.lastRun?.status === 'running')) return 'A job is running';
  if (jobs.length > 0 && jobs.every((j) => j.lastRun === null)) return 'No runs yet';
  return 'All jobs ran';
}
