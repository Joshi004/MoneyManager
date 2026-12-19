import type { JobName, JobRun, JobsResponse } from '@mm/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from './api';
import { keys } from './keys';

/** Scheduled jobs with their last runs (More → System status). */
export function useJobs() {
  return useQuery({
    queryKey: keys.jobs,
    queryFn: () => request<JobsResponse>('GET', '/jobs'),
  });
}

/** "Run now": the job runs within the request and updates the current rates or prices. */
export function useRunJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (job: JobName) => request<JobRun>('POST', `/jobs/${job}/run`),
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: keys.jobs }),
        qc.invalidateQueries({ queryKey: ['fx'] }),
        // Balances in the base currency use the current rates.
        qc.invalidateQueries({ queryKey: ['summary'] }),
        qc.invalidateQueries({ queryKey: ['reports'] }),
        qc.invalidateQueries({ queryKey: keys.accounts }),
        // The price jobs change the portfolio's and each instrument's current value.
        qc.invalidateQueries({ queryKey: keys.portfolio }),
        qc.invalidateQueries({ queryKey: keys.instruments }),
      ]),
  });
}
