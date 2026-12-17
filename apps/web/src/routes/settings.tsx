import { formatMoney, type Settings } from '@mm/core';
import { toast } from 'sonner';
import { PageHeader, SectionTitle } from '@/components/page-header';
import { ErrorState } from '@/components/states';
import { Card } from '@/components/ui/misc';
import { useSettings, useUpdateSettings } from '@/data';
import { cn } from '@/lib/utils';

const GROUPINGS: Array<{ value: Settings['digitGrouping']; label: string }> = [
  { value: 'international', label: 'International' },
  { value: 'indian', label: 'Indian' },
];

export function SettingsPage() {
  const settings = useSettings();
  const update = useUpdateSettings();
  const current = settings.data?.digitGrouping ?? 'international';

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

      <SectionTitle>Digit grouping</SectionTitle>
      <div role="radiogroup" aria-label="Digit grouping" className="grid gap-2 sm:grid-cols-2">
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
              {formatMoney(44310600, 'INR', { grouping: g.value })}
            </span>
          </button>
        ))}
      </div>

      <SectionTitle>Base currency</SectionTitle>
      <Card className="p-4">
        <p className="font-medium">{settings.data?.baseCurrency ?? 'INR'}</p>
        <p className="text-sm text-muted-foreground">
          Used to combine currencies in reports once exchange rates arrive (Phase 3). Until then,
          totals are shown separately for each currency.
        </p>
      </Card>
    </div>
  );
}
