import { DEFAULT_SETTINGS, formatMoney, type Settings } from '@mm/core';
import { toast } from 'sonner';
import { PageHeader, SectionTitle } from '@/components/page-header';
import { ErrorState } from '@/components/states';
import { Card } from '@/components/ui/misc';
import { useSettings, useUpdateSettings } from '@/data';
import { cn } from '@/lib/utils';

const GROUPINGS: Array<{ value: Settings['digitGrouping']; label: string }> = [
  { value: 'indian', label: 'Indian' },
  { value: 'international', label: 'International' },
];

export function SettingsPage() {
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
      <PageHeader title="Settings" back="/more" />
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
