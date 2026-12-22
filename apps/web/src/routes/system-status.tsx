import {
  JOB_STATE_LABEL,
  jobsOverview,
  type JobInfo,
  type JobRun,
  type JobState,
  type JobStateInfo,
} from '@mm/core';
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  CircleDashedIcon,
  ClockIcon,
  Loader2Icon,
  RefreshCwIcon,
  XCircleIcon,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { LargeTitleHeader } from '@/components/page-header';
import { ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Disclosure } from '@/components/ui/disclosure';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import { Badge, Card } from '@/components/ui/misc';
import { formatUpdatedAgo, useJobs, useNow, useRunJob } from '@/data';
import { formatDateTime } from '@/lib/dates';
import { captureRows, scheduleText } from '@/lib/setup-pages';
import { cn } from '@/lib/utils';

/**
 * More → System status (PLAN 3.10; UX_PLAN U15, SPEC §7.6 v0.48): one overall line, the jobs with
 * problems first, each with its state in words, how often it runs, its last run and Run now; when
 * bank messages last arrived per channel; recent runs, collapsed. States are recomputed every
 * minute, so Late shows without a reload.
 */
export function SystemStatusPage() {
  const jobs = useJobs();
  const now = useNow(60_000);
  const overview = jobs.data ? jobsOverview(jobs.data.jobs, now) : null;

  return (
    <div>
      <LargeTitleHeader title="System status" back="/more" />
      {jobs.isPending ? (
        <LoadingList rows={3} />
      ) : jobs.isLoadingError ? (
        <ErrorState error={jobs.error} onRetry={() => jobs.refetch()} />
      ) : (
        <div className="space-y-6">
          <OverallLine problems={overview!.problems} line={overview!.line} />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
            <section aria-labelledby="jobs-heading" className="flex flex-col gap-1.5">
              <h2
                id="jobs-heading"
                className="px-4 text-footnote font-medium text-muted-foreground uppercase pointer-fine:px-3"
              >
                Jobs
              </h2>
              <div className="space-y-3">
                {overview!.ordered.map((job) => (
                  <JobCard key={job.name} job={job} status={job.status} now={now} />
                ))}
              </div>
            </section>
            <div className="space-y-6">
              <GroupedList
                title="Capture"
                footer="When the newest bank message from each channel was received."
              >
                {captureRows(jobs.data.capture).map((row) => (
                  <Row
                    key={row.channel}
                    title={row.label}
                    value={
                      <span className="text-subhead text-muted-foreground">
                        {row.lastReceivedAt ? formatDateTime(row.lastReceivedAt) : 'Never'}
                      </span>
                    }
                  />
                ))}
              </GroupedList>
              {jobs.data.recent.length > 0 ? (
                <Disclosure
                  title={`Recent runs (${jobs.data.recent.length})`}
                  summary="Every run of the last 180 days, newest first"
                  className="overflow-hidden pointer-fine:rounded-xl pointer-fine:border"
                >
                  <ul role="list" className="-mx-4 -mb-4 divide-y border-t">
                    {jobs.data.recent.map((run) => (
                      <RunRow key={run.id} run={run} label={labelOf(jobs.data.jobs, run.job)} />
                    ))}
                  </ul>
                </Disclosure>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function labelOf(jobs: readonly JobInfo[], name: JobRun['job']): string {
  return jobs.find((j) => j.name === name)?.label ?? name;
}

function OverallLine({ problems, line }: { problems: number; line: string }) {
  const Icon =
    problems > 0 ? AlertTriangleIcon : line === 'All good' ? CheckCircle2Icon : CircleDashedIcon;
  return (
    <p
      data-testid="jobs-overview"
      // Sizes stay out of `cn`: tailwind-merge takes `text-headline` for a colour and drops it.
      className={`flex items-center gap-2 px-1 text-headline font-semibold ${problems > 0 ? 'text-destructive' : ''}`}
    >
      <Icon
        aria-hidden
        className={cn(
          'size-6 shrink-0',
          problems > 0
            ? 'text-destructive'
            : line === 'All good'
              ? 'text-income-strong'
              : 'text-muted-foreground',
        )}
      />
      {line}
    </p>
  );
}

const PILL: Record<JobState, { icon: LucideIcon; className: string }> = {
  ok: { icon: CheckCircle2Icon, className: 'bg-income/15 text-income-strong' },
  late: { icon: ClockIcon, className: 'bg-warning-fill/20 text-warning' },
  failed: { icon: XCircleIcon, className: 'bg-destructive/15 text-destructive' },
  running: { icon: Loader2Icon, className: 'bg-primary/12 text-primary' },
  never: { icon: CircleDashedIcon, className: 'bg-secondary text-secondary-foreground' },
};

/** A job's state: an icon and a word, never colour alone (R22). */
function StatePill({ state }: { state: JobState }) {
  const { icon: Icon, className } = PILL[state];
  return (
    <span
      data-testid="job-state"
      data-state={state}
      className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-footnote font-semibold whitespace-nowrap pointer-fine:h-6 ${className}`}
    >
      <Icon aria-hidden className={cn('size-3.5', state === 'running' && 'animate-spin')} />
      {JOB_STATE_LABEL[state]}
    </span>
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

function when(iso: string, now: number): string {
  return `${formatUpdatedAgo(Date.parse(iso), now)} · ${formatDateTime(iso)}`;
}

function JobCard({ job, status, now }: { job: JobInfo; status: JobStateInfo; now: number }) {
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
    <Card aria-label={`${job.label} job`} data-state={status.state} className="space-y-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="font-medium">{job.label}</p>
        <StatePill state={status.state} />
      </div>
      <p className="text-subhead text-muted-foreground">{scheduleText(job.schedule)}</p>
      {status.state === 'late' && status.dueAt ? (
        <p className="text-subhead font-medium text-warning">
          Expected by {formatDateTime(status.dueAt)}
        </p>
      ) : null}
      {status.stuck && last ? (
        <p className="text-subhead font-medium text-destructive">
          Didn’t finish: started {formatUpdatedAgo(Date.parse(last.startedAt), now)}
        </p>
      ) : null}
      {last ? (
        <div className="space-y-1 text-subhead" data-testid="last-run">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-muted-foreground">Last run</span>
            <StatusBadge status={last.status} />
            <span className="text-muted-foreground">{when(last.startedAt, now)}</span>
          </p>
          {last.message ? (
            <p
              className={cn(
                last.status === 'failed' ? 'text-destructive' : 'text-muted-foreground',
              )}
            >
              {last.message}
            </p>
          ) : null}
          {last.status !== 'success' && job.lastSuccessAt ? (
            <p className="text-footnote text-muted-foreground">
              Last success: {when(job.lastSuccessAt, now)}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="text-subhead text-muted-foreground">It hasn’t run yet.</p>
      )}
      <div className="pt-1">
        <Button variant="outline" onClick={runNow} disabled={run.isPending}>
          <RefreshCwIcon className={cn(run.isPending && 'animate-spin')} />
          {run.isPending ? 'Running…' : 'Run now'}
        </Button>
      </div>
    </Card>
  );
}

function RunRow({ run, label }: { run: JobRun; label: string }) {
  return (
    <li className="space-y-0.5 px-4 py-2 text-subhead">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <StatusBadge status={run.status} />
        <span className="text-muted-foreground">
          {label} · {formatDateTime(run.startedAt)}
        </span>
      </p>
      {run.message ? <p className="text-footnote text-muted-foreground">{run.message}</p> : null}
    </li>
  );
}
