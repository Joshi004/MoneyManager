import type { JobInfo, JobRun } from '@mm/core';
import { RefreshCwIcon } from 'lucide-react';
import { toast } from 'sonner';
import { LargeTitleHeader, SectionTitle } from '@/components/page-header';
import { ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/misc';
import { formatUpdatedAgo, useJobs, useRunJob } from '@/data';
import { formatDateTime } from '@/lib/dates';
import { cn } from '@/lib/utils';

/** More → System status: scheduled jobs, their last runs and Run now (PLAN 3.10). */
export function SystemStatusPage() {
  const jobs = useJobs();
  return (
    <div>
      <LargeTitleHeader title="System status" back="/more" />
      <SectionTitle>Scheduled jobs</SectionTitle>
      {jobs.isPending ? (
        <LoadingList rows={2} />
      ) : jobs.isLoadingError ? (
        <ErrorState error={jobs.error} onRetry={() => jobs.refetch()} />
      ) : (
        <div className="space-y-3">
          {jobs.data.jobs.map((job) => (
            <JobCard key={job.name} job={job} />
          ))}
        </div>
      )}

      {jobs.data && jobs.data.recent.length > 0 ? (
        <>
          <SectionTitle>Recent runs</SectionTitle>
          <Card className="divide-y">
            {jobs.data.recent.map((run) => (
              <RunRow key={run.id} run={run} />
            ))}
          </Card>
        </>
      ) : null}
    </div>
  );
}

const STATUS_LABEL: Record<JobRun['status'], string> = {
  success: 'Succeeded',
  failed: 'Failed',
  running: 'Running',
};

function StatusBadge({ status }: { status: JobRun['status'] }) {
  return (
    <Badge
      className={cn(
        status === 'success' && 'bg-income/15 text-income-strong',
        status === 'failed' && 'bg-destructive/15 text-destructive',
      )}
    >
      {STATUS_LABEL[status]}
    </Badge>
  );
}

function when(iso: string): string {
  return `${formatUpdatedAgo(Date.parse(iso), Date.now())} · ${formatDateTime(iso)}`;
}

function JobCard({ job }: { job: JobInfo }) {
  const run = useRunJob();
  async function runNow() {
    try {
      const result = await run.mutateAsync(job.name);
      if (result.status === 'success') toast.success(`${job.label}: done`);
      else toast.error(`${job.label} failed: ${result.message ?? 'unknown error'}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not run the job');
    }
  }
  const last = job.lastRun;
  return (
    <Card aria-label={`${job.label} job`} className="space-y-2 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{job.label}</p>
          <p className="text-sm text-muted-foreground">{job.schedule}</p>
        </div>
        <Button variant="outline" onClick={runNow} disabled={run.isPending}>
          <RefreshCwIcon className={cn(run.isPending && 'animate-spin')} />
          {run.isPending ? 'Running…' : 'Run now'}
        </Button>
      </div>
      {last ? (
        <div className="space-y-1 text-sm" data-testid="last-run">
          <p>
            <StatusBadge status={last.status} />{' '}
            <span className="text-muted-foreground">{when(last.startedAt)}</span>
          </p>
          {last.message ? <p className="text-muted-foreground">{last.message}</p> : null}
          {last.status !== 'success' && job.lastSuccessAt ? (
            <p className="text-xs text-muted-foreground">Last success: {when(job.lastSuccessAt)}</p>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Not run yet.</p>
      )}
    </Card>
  );
}

function RunRow({ run }: { run: JobRun }) {
  return (
    <div className="space-y-0.5 px-4 py-2 text-sm">
      <p>
        <StatusBadge status={run.status} />{' '}
        <span className="text-muted-foreground">
          {run.job} · {when(run.startedAt)}
        </span>
      </p>
      {run.message ? <p className="text-xs text-muted-foreground">{run.message}</p> : null}
    </div>
  );
}
