import { DEFAULT_SETTINGS, formatMoney, type Settings } from '@mm/core';
import { toast } from 'sonner';
import { LargeTitleHeader, SectionTitle } from '@/components/page-header';
import { ErrorState } from '@/components/states';
import { Card } from '@/components/ui/misc';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { useSettings, useUpdateSettings, type ThemePref } from '@/data';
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

export function SettingsPage() {
  const theme = useTheme();
  const settings = useSettings();
  const update = useUpdateSettings();
  const current = settings.data?.digitGrouping ?? DEFAULT_SETTINGS.digitGrouping;

  async function setGrouping(value: Settings['digitGrouping']) {
    try {
      await update.mutateAsync({ digitGrouping: value });
      toast.success('Saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save');
    }
  }

  return (
    <div>
      <LargeTitleHeader title="Settings" back="/more" />
      {settings.isLoadingError ? (
        <ErrorState error={settings.error} onRetry={() => settings.refetch()} />
      ) : null}

      <SectionTitle>Number format</SectionTitle>
      <div role="radiogroup" aria-label="Number format" className="grid gap-2 sm:grid-cols-2">
        {GROUPINGS.map((g) => (
          <button
            key={g.value}
            type="button"
            role="radio"
            aria-checked={current === g.value}
            disabled={update.isPending}
            onClick={() => setGrouping(g.value)}
            className={cn(
              'flex min-h-16 cursor-pointer flex-col items-start justify-center rounded-xl border bg-card px-4 py-2 text-left',
              current === g.value && 'border-primary ring-2 ring-primary/30',
            )}
          >
            <span className="font-medium">{g.label}</span>
            <span className="text-sm text-muted-foreground tabular-nums">
              {formatMoney(123456789, 'INR', { grouping: g.value })}
            </span>
          </button>
        ))}
      </div>

      <SectionTitle>Theme</SectionTitle>
      {/* Per device (D11): stored in this browser, not on the server. */}
      <SegmentedControl
        aria-label="Theme"
        value={theme.pref}
        onChange={theme.setTheme}
        options={THEMES}
        className="w-full sm:w-auto"
      />
      <p className="mt-2 text-sm text-muted-foreground">
        {THEME_DETAIL[theme.pref]} Applies to this device only.
      </p>

      <SectionTitle>Base currency</SectionTitle>
      <Card className="p-4">
        <p className="font-medium">{settings.data?.baseCurrency ?? 'INR'}</p>
        <p className="text-sm text-muted-foreground">
          Totals across currencies are converted to this currency.
        </p>
      </Card>
    </div>
  );
}
