/**
 * More → Backup & export (SPEC §6.10, Phase 6): a full backup file built in the browser from
 * paged API reads, CSV exports of every transaction and of the monthly summaries, and the
 * Message dataset (U2).
 */
import { currentMonth, todayLocal } from '@mm/core';
import { ArchiveIcon, DownloadIcon, Loader2Icon, MessageSquareTextIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { LargeTitleHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/misc';
import {
  fetchMessageDataset,
  fetchReport,
  fetchTransactionsForExport,
  rangeToNow,
  useAccounts,
  useCategories,
  useInstruments,
  useSettings,
} from '@/data';
import { CSV_TYPE, JSONL_TYPE, saveFile } from '@/lib/download';
import { useDownloadBackup } from '@/lib/use-download-backup';
import { monthsCsv, transactionsCsv } from '@/lib/csv';

type Job = 'backup' | 'transactions' | 'months' | 'messages';

export function BackupPage() {
  const [busy, setBusy] = useState<Job | null>(null);
  const [progress, setProgress] = useState('');
  const accounts = useAccounts();
  const categories = useCategories();
  const instruments = useInstruments();
  const { data: settings } = useSettings();
  const downloadBackup = useDownloadBackup();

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
      const all = await fetchReport({});
      const range = rangeToNow(all.from, currentMonth());
      setProgress('Reading transactions…');
      const txns = await fetchTransactionsForExport(range);
      const csv = transactionsCsv(
        txns,
        accounts.data ?? [],
        categories.data ?? [],
        settings?.baseCurrency ?? 'INR',
        instruments.data ?? [],
      );
      await saveFile(`moneymanager-transactions-${range.from}_${range.to}.csv`, csv, CSV_TYPE);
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

  const items: { job: Job; title: string; hint: string; action: () => Promise<void> }[] = [
    {
      job: 'backup',
      title: 'Download backup',
      hint: 'Every table as an SQL file. Restore it with wrangler (see the README).',
      action: backup,
    },
    {
      job: 'transactions',
      title: 'Export all transactions (CSV)',
      hint: 'Every transaction since the first month, for Numbers or Excel.',
      action: allTransactions,
    },
    {
      job: 'months',
      title: 'Monthly summaries (CSV)',
      hint: 'Income, spending, savings, Unaccounted and Total Cash per month.',
      action: months,
    },
    {
      job: 'messages',
      title: 'Message dataset',
      hint: 'Every bank message, what the app proposed and what you did, as JSON Lines. Save it under data/ on the Mac.',
      action: messages,
    },
  ];

  return (
    <div>
      <LargeTitleHeader title="Backup & export" back="/more" />
      <Card className="divide-y">
        {items.map((i) => (
          <div key={i.job} className="flex items-center gap-3 px-4 py-3">
            {i.job === 'backup' ? (
              <ArchiveIcon className="size-5 shrink-0 text-muted-foreground" />
            ) : i.job === 'messages' ? (
              <MessageSquareTextIcon className="size-5 shrink-0 text-muted-foreground" />
            ) : (
              <DownloadIcon className="size-5 shrink-0 text-muted-foreground" />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-medium">{i.title}</p>
              <p className="text-sm text-muted-foreground">
                {busy === i.job && progress ? progress : i.hint}
              </p>
            </div>
            <Button
              variant="outline"
              disabled={busy !== null}
              onClick={() => void i.action()}
              // The name starts with the visible word (WCAG 2.5.3) and says which file.
              aria-label={`Save: ${i.title}`}
            >
              {busy === i.job ? <Loader2Icon className="animate-spin" /> : <DownloadIcon />}
              Save
            </Button>
          </div>
        ))}
      </Card>
      <p className="mt-4 px-2 text-sm text-muted-foreground">
        The weekly backup on the Mac keeps running; this is an extra copy you can make anywhere,
        including on the iPhone.
      </p>
    </div>
  );
}
