import { DEFAULT_SETTINGS, formatMoney, type Settings } from '@mm/core';
import {
  ActivityIcon,
  ArchiveIcon,
  CheckIcon,
  ClipboardPasteIcon,
  LaptopIcon,
  SmartphoneIcon,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { LargeTitleHeader } from '@/components/page-header';
import { ErrorState } from '@/components/states';
import { GroupedList, Row, rowItemClass } from '@/components/ui/grouped-list';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useJobs, useNow, useSettings, useUpdateSettings, type ThemePref } from '@/data';
import { APP_VERSION, BUILD_DATE, GUIDES_URL } from '@/lib/app-info';
import { formatDateTime } from '@/lib/dates';
import { jobsSummary } from '@/lib/more';
import { backupShortLine, backupStatus } from '@/lib/setup-pages';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';

const GROUPINGS: Array<{ value: Settings['digitGrouping']; label: string }> = [
  { value: 'indian', label: 'Indian' },
  { value: 'international', label: 'International' },
];

const THEMES: Array<{ value: ThemePref; label: string }> = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

const THEME_DETAIL: Record<ThemePref, string> = {
  system: 'Follows this device’s light or dark setting.',
  light: 'Always light.',
  dark: 'Always dark.',
};

/** An icon on a tinted tile, as in More. */
function Tile({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="flex size-8 items-center justify-center rounded-lg bg-primary/12 text-primary pointer-fine:size-7">
      <Icon aria-hidden className="size-[18px]" />
    </span>
  );
}

/**
 * More → Settings (UX_PLAN U15, SPEC §6.12 v0.48): Appearance (Theme per device, Number format),
 * Money (the base currency), Inbox (how messages arrive, with the guides), Data and About.
 */
export function SettingsPage() {
  const theme = useTheme();
  const settings = useSettings();
  const update = useUpdateSettings();
  const jobs = useJobs();
  const now = useNow(30_000);
  const current = settings.data?.digitGrouping ?? DEFAULT_SETTINGS.digitGrouping;
  const base = settings.data?.baseCurrency ?? DEFAULT_SETTINGS.baseCurrency;
  const backup = backupStatus(settings.data?.lastBackupAt, now);

  async function setGrouping(value: Settings['digitGrouping']) {
    if (value === current) return;
    try {
      await update.mutateAsync({ digitGrouping: value });
      toast.success('Saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save');
    }
  }

  return (
    <div className="space-y-6">
      <LargeTitleHeader title="Settings" back="/more" />
      {settings.isLoadingError ? (
        <ErrorState error={settings.error} onRetry={() => settings.refetch()} />
      ) : null}

      <GroupedList title="Appearance">
        {/* Per device (D11): stored in this browser, not on the server. */}
        <li className="flex flex-col gap-2 px-4 py-3 pointer-fine:px-3 pointer-fine:py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <span className="text-body">Theme</span>
            <SegmentedControl
              aria-label="Theme"
              value={theme.pref}
              onChange={theme.setTheme}
              options={THEMES}
              className="w-full sm:w-auto"
            />
          </div>
          <p className="text-subhead text-muted-foreground">
            {THEME_DETAIL[theme.pref]} Applies to this device only.
          </p>
        </li>
        <li className={rowItemClass(false)}>
          <div role="radiogroup" aria-label="Number format">
            <p className="px-4 pt-3 pb-1 text-body pointer-fine:px-3 pointer-fine:pt-2.5">
              Number format
            </p>
            {GROUPINGS.map((g) => {
              const on = current === g.value;
              return (
                <button
                  key={g.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={update.isPending}
                  onClick={() => void setGrouping(g.value)}
                  className="flex min-h-11 w-full cursor-pointer items-center gap-3 px-4 py-2 text-left outline-none transition-colors duration-fast hover:bg-accent/60 focus-visible:bg-accent pointer-fine:min-h-9 pointer-fine:px-3 pointer-fine:py-1.5"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={cn(on && 'font-medium')}>{g.label}</span>
                    <span className="text-subhead text-muted-foreground tabular-nums">
                      {formatMoney(123456789, 'INR', { grouping: g.value })}
                    </span>
                  </span>
                  <CheckIcon
                    aria-hidden
                    className={cn('size-5 shrink-0 text-primary', !on && 'invisible')}
                  />
                </button>
              );
            })}
          </div>
        </li>
      </GroupedList>

      <GroupedList
        title="Money"
        footer={`Amounts in another currency are converted to ${base} when saved, at the day’s rate or the rate you enter. Totals, budgets and net worth are in ${base}.`}
      >
        <Row title="Base currency" value={<span className="font-medium">{base}</span>} />
      </GroupedList>

      <GroupedList
        title="Inbox"
        footer="How bank messages reach the Inbox. The guides open on GitHub."
      >
        <Row
          href={`${GUIDES_URL}iphone-shortcut.md`}
          icon={<Tile icon={SmartphoneIcon} />}
          title="iPhone Shortcut"
          detail="Sends bank SMS as they arrive"
        />
        <Row
          href={`${GUIDES_URL}mac-sms-sweep.md`}
          icon={<Tile icon={LaptopIcon} />}
          title="Mac sweep"
          detail={
            <>
              <code className="font-mono text-[0.9em]">pnpm sms:sweep</code> sends the ones it
              missed
            </>
          }
        />
        <Row
          to="/inbox/paste"
          icon={<Tile icon={ClipboardPasteIcon} />}
          title="Paste messages"
          detail="Bank SMS copied from Messages"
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
          to="/more/system"
          icon={<Tile icon={ActivityIcon} />}
          title="System status"
          detail={jobs.data ? jobsSummary(jobs.data.jobs, now) : 'Exchange rates and price jobs'}
        />
      </GroupedList>

      <GroupedList title="About">
        <Row title="MoneyManager" detail="Accounts, spending and the month-end tally" />
        <Row
          title="Version"
          value={<span className="font-mono text-muted-foreground">{APP_VERSION}</span>}
        />
        {BUILD_DATE ? (
          <Row
            title="Built"
            value={<span className="text-muted-foreground">{formatDateTime(BUILD_DATE)}</span>}
          />
        ) : null}
      </GroupedList>
    </div>
  );
}
