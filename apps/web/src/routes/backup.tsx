/**
 * More → Backup & export (SPEC §6.10, Phase 6; UX_PLAN U15): when a backup was last downloaded
 * from the app, then a full backup file built in the browser from paged API reads, CSV exports of
 * every transaction and of the monthly summaries, and the Message dataset (U2), each with what it
 * holds and leaves out; How to restore.
 */
import { currentMonth, todayLocal } from '@mm/core';
import {
  AlertTriangleIcon,
  ArchiveIcon,
  CalendarRangeIcon,
  CheckCircle2Icon,
  DownloadIcon,
  Loader2Icon,
  MessageSquareTextIcon,
  TableIcon,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { LargeTitleHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Disclosure } from '@/components/ui/disclosure';
import { GroupedList, rowItemClass } from '@/components/ui/grouped-list';
import { Card } from '@/components/ui/misc';
import {
  fetchMessageDataset,
  fetchReport,
  fetchTransactionsForExport,
  rangeToNow,
  useAccounts,
  useCategories,
  useInstruments,
  useNow,
  useOutboxStatus,
  useReport,
  useSettings,
} from '@/data';
import { formatDateTime, shortMonthLabel } from '@/lib/dates';
import { CSV_TYPE, JSONL_TYPE, saveFile } from '@/lib/download';
import { useDownloadBackup } from '@/lib/use-download-backup';
import { monthsCsv, transactionsCsv } from '@/lib/csv';
import { backupCardText, backupStatus } from '@/lib/setup-pages';
import { cn } from '@/lib/utils';

type Job = 'backup' | 'transactions' | 'months' | 'messages';

/** The README's restore steps (README › Restore from an in-app backup); keep them in sync. */
const RESTORE_STEPS = `cd apps/api
# Check it locally first, in a throwaway folder:
pnpm exec wrangler d1 migrations apply DB --local --persist-to /tmp/mm-restore
pnpm exec wrangler d1 execute DB --local --persist-to /tmp/mm-restore --file ~/Downloads/moneymanager-backup-<date>.sql
pnpm exec wrangler d1 execute DB --local --persist-to /tmp/mm-restore --command "SELECT COUNT(*) FROM transactions"`;

export function BackupPage() {
  const [busy, setBusy] = useState<Job | null>(null);
  const [progress, setProgress] = useState('');
  const accounts = useAccounts();
  const categories = useCategories();
  const instruments = useInstruments();
  const { data: settings, isPlaceholderData: settingsLoading } = useSettings();
  // Every month's figures: the range the transactions file covers (also the Stats page's "All").
  const all = useReport({});
  const downloadBackup = useDownloadBackup();
  const now = useNow(30_000);
  const { count: waiting } = useOutboxStatus();

  const lastBackupAt = settings?.lastBackupAt ?? null;
  const status = backupStatus(lastBackupAt, now);
  const card = backupCardText(status, lastBackupAt ? formatDateTime(lastBackupAt) : null);
  const thisMonth = currentMonth();
  const first = all.data ? (all.data.from <= thisMonth ? all.data.from : thisMonth) : null;
  const rangeText =
    first === null
      ? 'from the first month to this month'
      : first === thisMonth
        ? shortMonthLabel(first)
        : `${shortMonthLabel(first)} – ${shortMonthLabel(thisMonth)}`;

  async function run(job: Job, work: () => Promise<void>) {
    setBusy(job);
    setProgress('');
    try {
      await work();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setBusy(null);
      setProgress('');
    }
  }

  const backup = () =>
    run('backup', async () => {
      const { tables, rows, saved } = await downloadBackup((table, n) =>
        setProgress(`${table}: ${n} rows`),
      );
      if (saved) toast.success(`Backup saved: ${tables} tables, ${rows} rows`);
    });

  const allTransactions = () =>
    run('transactions', async () => {
      const report = await fetchReport({});
      const span = rangeToNow(report.from, currentMonth());
      setProgress('Reading transactions…');
      const txns = await fetchTransactionsForExport(span);
      const csv = transactionsCsv(
        txns,
        accounts.data ?? [],
        categories.data ?? [],
        settings?.baseCurrency ?? 'INR',
        instruments.data ?? [],
      );
      await saveFile(`moneymanager-transactions-${span.from}_${span.to}.csv`, csv, CSV_TYPE);
      toast.success(`${txns.length} transactions exported`);
    });

  const months = () =>
    run('months', async () => {
      const report = await fetchReport({});
      await saveFile(
        `moneymanager-months-${report.from}_${report.to}.csv`,
        monthsCsv(report),
        CSV_TYPE,
      );
      toast.success(`${report.months.length} months exported`);
    });

  const messages = () =>
    run('messages', async () => {
      const { jsonl, lines } = await fetchMessageDataset((table, rows) =>
        setProgress(`${table}: ${rows} rows`),
      );
      await saveFile(`money-manager-messages-${todayLocal()}.jsonl`, jsonl, JSONL_TYPE);
      toast.success(`Message dataset saved: ${lines} message group${lines === 1 ? '' : 's'}`);
    });

  const items: {
    job: Job;
    icon: LucideIcon;
    title: string;
    hint: string;
    action: () => Promise<void>;
  }[] = [
    {
      job: 'backup',
      icon: ArchiveIcon,
      title: 'Download backup',
      hint: 'Every table as SQL, deleted rows included. Leaves out the schema (apply the migrations first) and the job log.',
      action: backup,
    },
    {
      job: 'transactions',
      icon: TableIcon,
      title: 'Transactions (CSV)',
      hint: `Every transaction, ${rangeText}, with its accounts, amounts, base amount, category, merchant, note, labels and instrument. Leaves out deleted ones and the messages; Stats’ Export CSV takes a period or a filter.`,
      action: allTransactions,
    },
    {
      job: 'months',
      icon: CalendarRangeIcon,
      title: 'Monthly summaries (CSV)',
      hint: 'One row per month: income, spending, savings, Unaccounted and Total Cash.',
      action: months,
    },
    {
      job: 'messages',
      icon: MessageSquareTextIcon,
      title: 'Message dataset',
      hint: 'Every bank message, what the app proposed and what you did, as JSON Lines. Save it under data/ on the Mac; never commit it.',
      action: messages,
    },
  ];

  // Until the settings arrive (a first visit without a cached copy) the card says nothing amber.
  const overdue = !settingsLoading && status.overdue;
  const StatusIcon = overdue ? AlertTriangleIcon : CheckCircle2Icon;

  return (
    <div className="space-y-6">
      <LargeTitleHeader title="Backup & export" back="/more" />

      <Card
        aria-label="Last backup"
        data-testid="backup-status"
        data-freshness={settingsLoading ? undefined : status.freshness}
        className={cn('flex gap-3 p-4', overdue && 'bg-warning-fill/10')}
      >
        <StatusIcon
          aria-hidden
          className={cn(
            'mt-0.5 size-5 shrink-0',
            overdue ? 'text-warning' : settingsLoading ? 'invisible' : 'text-income-strong',
          )}
        />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
            {overdue ? (
              <span className="inline-flex h-6 items-center rounded-full bg-warning-fill/20 px-2 text-footnote font-semibold text-warning">
                Overdue
              </span>
            ) : null}
            <span>{settingsLoading ? 'Last backup' : card.title}</span>
          </p>
          {card.detail && !settingsLoading ? (
            <p className="text-subhead text-muted-foreground">{card.detail}</p>
          ) : null}
          <p className="text-footnote text-muted-foreground">
            Counts downloads from this app on any device. The Mac’s weekly backup (
            <code className="font-mono">pnpm db:backup</code>) isn’t counted here.
          </p>
        </div>
      </Card>

      <GroupedList title="Export">
        {items.map((i) => (
          <li key={i.job} className={rowItemClass(true)}>
            {/* Icon, title and Save on one line; what the file holds under them at full width. */}
            <div className="space-y-1 px-4 py-2 pointer-fine:px-3 pointer-fine:py-2">
              <div className="flex items-center gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary pointer-fine:size-7">
                  <i.icon aria-hidden className="size-[18px]" />
                </span>
                <p className="min-w-0 flex-1 font-medium">{i.title}</p>
                <Button
                  variant="outline"
                  disabled={busy !== null}
                  onClick={() => void i.action()}
                  // The name starts with the visible word (WCAG 2.5.3) and says which file.
                  aria-label={`Save: ${i.title}`}
                  className="shrink-0"
                >
                  {busy === i.job ? <Loader2Icon className="animate-spin" /> : <DownloadIcon />}
                  Save
                </Button>
              </div>
              <p className="pl-11 text-subhead text-muted-foreground pointer-fine:pl-10">
                {busy === i.job && progress ? progress : i.hint}
              </p>
              {i.job === 'backup' && waiting > 0 ? (
                <p
                  data-testid="backup-waiting"
                  className="pl-11 text-subhead font-medium text-warning pointer-fine:pl-10"
                >
                  {waiting === 1
                    ? '1 entry is waiting and isn’t in this backup'
                    : `${waiting} entries are waiting and aren’t in this backup`}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </GroupedList>

      <Disclosure
        title="How to restore"
        summary="Apply the migrations to an empty database, then run the file"
        className="overflow-hidden pointer-fine:rounded-xl pointer-fine:border"
      >
        <div className="space-y-3 text-subhead">
          <p>
            The backup holds every row but not the schema. On the Mac, in the repository, check it
            in a throwaway local database first:
          </p>
          <pre className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-footnote break-all whitespace-pre-wrap">
            {RESTORE_STEPS}
          </pre>
          <p className="text-muted-foreground">
            Restoring into production means a new, empty D1 database, the migrations applied to it,
            then the same <code className="font-mono">execute</code> with{' '}
            <code className="font-mono">--remote</code>. Within the last 7 days, D1 Time Travel is
            simpler. The README has the details.
          </p>
        </div>
      </Disclosure>
    </div>
  );
}
