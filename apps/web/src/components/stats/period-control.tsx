import {
  STATS_PERIOD_LABEL,
  spanLabel,
  type MonthSpan,
  type StatsPeriod,
  type StatsRange,
} from '@mm/core';
import { XIcon } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Input } from '@/components/ui/input';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { afterPanelEntry } from '@/lib/use-back-to-close';

const PRESETS: readonly Exclude<StatsPeriod, 'custom'>[] = ['1m', '3m', '12m', 'ytd', 'fy', 'all'];

/**
 * Stats' period (UX_PLAN U13.3, D15): 1M · 3M · 12M · YTD · FY · All as one control, and Custom
 * as a chip beside it, which opens From and To months; set, it reads the months with a ✕ back to
 * 12M. The months apply once the panel has closed (its history entry popped first).
 */
export function PeriodControl({
  period,
  range,
  current,
  onPeriod,
  onCustom,
}: {
  period: StatsPeriod;
  range: StatsRange;
  /** The current month: the latest month Custom can pick. */
  current: string;
  onPeriod: (period: StatsPeriod) => void;
  onCustom: (span: MonthSpan) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<MonthSpan>({ from: range.from ?? range.to, to: range.to });
  const custom = period === 'custom';

  const openPanel = () => {
    setDraft({ from: range.from ?? range.to, to: range.to });
    setOpen(true);
  };
  const apply = () => {
    const { from, to } = draft;
    if (!from || !to) return;
    afterPanelEntry(() => onCustom(from <= to ? { from, to } : { from: to, to: from }));
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <SegmentedControl
        aria-label="Period"
        value={period}
        onChange={onPeriod}
        options={PRESETS.map((p) => ({ value: p, label: STATS_PERIOD_LABEL[p] }))}
        className="w-full sm:w-auto"
      />
      {custom ? (
        <span className="inline-flex shrink-0 items-center rounded-full border border-primary bg-primary text-primary-foreground">
          <Chip
            selected
            onClick={openPanel}
            aria-haspopup="dialog"
            className="border-0 bg-transparent pr-1 pointer-fine:pr-1"
          >
            {spanLabel({ from: range.from ?? range.to, to: range.to })}
          </Chip>
          <button
            type="button"
            aria-label="Clear custom period"
            onClick={() => onPeriod('12m')}
            className="relative inline-flex h-9 cursor-pointer items-center rounded-full px-2 outline-none hover:bg-black/10 focus-visible:ring-[3px] focus-visible:ring-ring/50 tap-target pointer-fine:h-7 pointer-fine:px-1.5 [&_svg]:size-4"
          >
            <XIcon aria-hidden />
          </button>
        </span>
      ) : (
        <Chip onClick={openPanel} aria-haspopup="dialog">
          Custom
        </Chip>
      )}

      <ResponsivePanel open={open} onOpenChange={setOpen} onClosed={apply}>
        <PanelContent>
          <PanelHeader>
            <PanelTitle>Custom period</PanelTitle>
            <PanelDescription>Whole months, up to this one.</PanelDescription>
          </PanelHeader>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid gap-1 text-footnote text-muted-foreground">
              From month
              <Input
                type="month"
                value={draft.from}
                max={current}
                onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
              />
            </label>
            <label className="grid gap-1 text-footnote text-muted-foreground">
              To month
              <Input
                type="month"
                value={draft.to}
                max={current}
                onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
              />
            </label>
          </div>
          <Button className="mt-2 w-full" onClick={() => setOpen(false)}>
            Show
          </Button>
        </PanelContent>
      </ResponsivePanel>
    </div>
  );
}
