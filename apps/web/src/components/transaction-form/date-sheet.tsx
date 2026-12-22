import { useId } from 'react';
import { monthOf, todayLocal } from '@mm/core';
import { CalendarIcon, CheckIcon, ChevronDownIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import { Input, Label } from '@/components/ui/input';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import { dayLabel, monthLabel } from '@/lib/dates';
import { cn } from '@/lib/utils';

function yesterday(today: string): string {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  return todayLocal(new Date(y, m - 1, d - 1));
}

/** The date as a chip ("Date: Today"); it opens the DateSheet (UX_PLAN U7). */
export function DateChip({
  value,
  time,
  onClick,
  invalid = false,
  describedBy,
  disabled,
}: {
  value: string;
  /** The event's time from the message ("14:32"), shown after the day. */
  time?: string | null;
  onClick: () => void;
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
}) {
  const text = value ? `${dayLabel(value)}${time ? `, ${time}` : ''}` : 'Choose';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-invalid={invalid}
      aria-describedby={describedBy}
      aria-haspopup="dialog"
      className={cn(
        'flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border bg-card pr-3 pl-3 text-subhead outline-none transition-colors duration-fast hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 pointer-fine:h-9',
        invalid && 'border-destructive',
      )}
    >
      <CalendarIcon aria-hidden className="size-4 text-muted-foreground" />
      <span className="flex flex-col items-start leading-tight">
        <span className="text-caption text-muted-foreground">
          Date
          <span className="sr-only">:</span>
        </span>
        <span className="font-medium whitespace-nowrap">{text}</span>
      </span>
      <ChevronDownIcon aria-hidden className="size-4 text-muted-foreground" />
    </button>
  );
}

/**
 * Pick the date (UX_PLAN U7.2): Today, Yesterday, or any day in the native date picker; the
 * event's time from the message, if any. Says so when the day is in a locked month.
 */
export function DateSheet({
  open,
  onOpenChange,
  value,
  onChange,
  time,
  isLocked,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  onChange: (date: string) => void;
  time?: string | null;
  isLocked: (date: string) => boolean;
}) {
  const uid = useId();
  const today = todayLocal();
  const quick = [today, yesterday(today)];

  return (
    <ResponsivePanel open={open} onOpenChange={onOpenChange}>
      <PanelContent>
        <PanelHeader>
          <PanelTitle>Date</PanelTitle>
          <PanelDescription className="sr-only">Pick the day of this transaction.</PanelDescription>
        </PanelHeader>
        <GroupedList>
          {quick.map((d) => (
            <Row
              key={d}
              title={dayLabel(d, today)}
              chevron={false}
              onClick={() => {
                onChange(d);
                onOpenChange(false);
              }}
              value={
                d === value ? (
                  <CheckIcon aria-label="Selected" className="size-5 text-primary" />
                ) : null
              }
            />
          ))}
        </GroupedList>
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-date`}>Date</Label>
          <Input
            id={`${uid}-date`}
            type="date"
            value={value}
            max="9999-12-31"
            onChange={(e) => {
              if (e.target.value) onChange(e.target.value);
            }}
          />
          {time ? (
            <p className="text-sm text-muted-foreground" data-testid="event-time">
              at {time}, from the message
            </p>
          ) : null}
          {value && isLocked(value) ? (
            <p className="text-sm text-muted-foreground">
              {monthLabel(monthOf(value))} is locked: unlock it to save this.
            </p>
          ) : null}
        </div>
        <Button type="button" size="lg" onClick={() => onOpenChange(false)}>
          Done
        </Button>
      </PanelContent>
    </ResponsivePanel>
  );
}
