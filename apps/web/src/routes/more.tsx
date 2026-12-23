import { addMonths, currentMonth } from '@mm/core';
import {
  ActivityIcon,
  ArchiveIcon,
  CalendarCheckIcon,
  FileSpreadsheetIcon,
  LineChartIcon,
  PiggyBankIcon,
  RefreshCwIcon,
  SettingsIcon,
  TagsIcon,
  type LucideIcon,
} from 'lucide-react';
import { LargeTitleHeader } from '@/components/page-header';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import {
  formatUpdatedAgo,
  useJobs,
  useMonths,
  useOutboxStatus,
  useSettings,
  useSyncStatus,
} from '@/data';
import { monthLabel } from '@/lib/dates';
import { jobsSummary } from '@/lib/more';
import { attentionText, countOf, setSyncSheet } from '@/lib/sync';
import { backupShortLine, backupStatus } from '@/lib/setup-pages';
import { cn } from '@/lib/utils';

/** An icon on a tinted tile, as in iOS Settings. */
function Tile({ icon: Icon, spin = false }: { icon: LucideIcon; spin?: boolean }) {
  return (
    <span className="flex size-8 items-center justify-center rounded-lg bg-primary/12 text-primary pointer-fine:size-7">
      <Icon aria-hidden className={cn('size-[18px]', spin && 'animate-spin')} />
    </span>
  );
}

/**
 * More (UX_PLAN §5.2): everything that isn't a tab, in groups. Accounts and Investments are in
 * the Wealth tab; on the desktop every item is also in the sidebar.
 */
export function MorePage() {
  const months = useMonths();
  const jobs = useJobs();
  const settings = useSettings();
  const { updatedAt, now, fetching, online, refresh } = useSyncStatus();
  const { count, attention, sending } = useOutboxStatus();

  const backup = backupStatus(settings.data?.lastBackupAt, now);
  const last = addMonths(currentMonth(), -1);
  const toClose = months.data?.find((m) => m.month === last)?.status === 'open';
  const refused = countOf(attention);
  const waiting = count > 0 ? `${count} waiting` : null;
  const updated = !online
    ? ['Offline', waiting].filter(Boolean).join(' · ')
    : sending && count > 0
      ? `Sending ${count}…`
      : fetching
        ? 'Updating…'
        : (waiting ?? (updatedAt === null ? null : `Updated ${formatUpdatedAgo(updatedAt, now)}`));

  return (
    <div className="space-y-6">
      <LargeTitleHeader title="More" />

      <GroupedList title="Planning">
        <Row
          to="/budgets"
          icon={<Tile icon={PiggyBankIcon} />}
          title="Budgets"
          detail="Monthly limits per category"
        />
        <Row
          to="/stats"
          icon={<Tile icon={LineChartIcon} />}
          title="Stats"
          detail="Trends, savings rate, categories, trips"
        />
        <Row
          to="/months"
          icon={<Tile icon={CalendarCheckIcon} />}
          title="Month close"
          detail={
            toClose ? (
              <span className="font-medium text-foreground">
                {monthLabel(last)} is ready to close
              </span>
            ) : (
              'Check balances, tally and lock a month'
            )
          }
        />
      </GroupedList>

      <GroupedList title="Setup">
        <Row
          to="/more/categories"
          icon={<Tile icon={TagsIcon} />}
          title="Categories"
          detail="Order, icons, colours and limits"
        />
        <Row
          to="/more/settings"
          icon={<Tile icon={SettingsIcon} />}
          title="Settings"
          detail="Theme, number format, guides, version"
        />
      </GroupedList>

      <GroupedList title="Data">
        <Row
          to="/more/backup"
          icon={<Tile icon={ArchiveIcon} />}
          title="Backup & export"
          detail={
            settings.isPlaceholderData ? (
              'Download a backup, export CSV'
            ) : (
              <span className={cn(backup.overdue && 'font-medium text-warning')}>
                {backupShortLine(backup)}
              </span>
            )
          }
        />
        <Row
          to="/statements"
          icon={<Tile icon={FileSpreadsheetIcon} />}
          title="Import statement"
          detail="Add what a bank or card statement has"
        />
        <Row
          to="/more/system"
          icon={<Tile icon={ActivityIcon} />}
          title="System status"
          detail={jobs.data ? jobsSummary(jobs.data.jobs, now) : 'Exchange rates and price jobs'}
        />
        <Row
          onClick={() => {
            // Offline, or with an entry to decide on, the sheet says what waits.
            if (!online || refused > 0) setSyncSheet(true);
            else if (!fetching) void refresh();
          }}
          icon={<Tile icon={RefreshCwIcon} spin={fetching} />}
          title="Sync now"
          detail={
            refused > 0 ? (
              <span className="font-medium text-warning">{attentionText(refused)}</span>
            ) : (
              updated
            )
          }
          chevron={false}
        />
      </GroupedList>

      <p className="text-center text-xs text-muted-foreground">MoneyManager</p>
    </div>
  );
}
