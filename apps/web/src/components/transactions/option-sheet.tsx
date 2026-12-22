import { CheckIcon } from 'lucide-react';
import type * as React from 'react';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';

export interface Option {
  value: string;
  label: string;
  icon?: React.ReactNode;
}

/** The check on the chosen row, or the same space without it, so names line up. */
export function Selected({ on }: { on: boolean }) {
  return on ? (
    <CheckIcon aria-label="Selected" className="size-5 text-primary" />
  ) : (
    <span aria-hidden className="block size-5" />
  );
}

/**
 * Pick one of a few options (UX_PLAN U9.3: the list's Type and Label filters): a sheet on the
 * phone, a dialog elsewhere; the chosen one has a check. Picking closes it.
 */
export function OptionSheet({
  open,
  onOpenChange,
  title,
  description,
  options,
  value,
  onSelect,
  onClosed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  options: readonly Option[];
  value: string;
  onSelect: (value: string) => void;
  onClosed?: () => void;
}) {
  return (
    <ResponsivePanel
      open={open}
      onOpenChange={onOpenChange}
      detents={options.length > 6 ? 'medium-large' : 'fit'}
      {...(onClosed ? { onClosed } : {})}
    >
      <PanelContent>
        <PanelHeader>
          <PanelTitle>{title}</PanelTitle>
          <PanelDescription className="sr-only">{description}</PanelDescription>
        </PanelHeader>
        <GroupedList>
          {options.map((o) => (
            <Row
              key={o.value}
              icon={o.icon}
              title={o.label}
              chevron={false}
              onClick={() => {
                onSelect(o.value);
                onOpenChange(false);
              }}
              value={<Selected on={o.value === value} />}
            />
          ))}
        </GroupedList>
      </PanelContent>
    </ResponsivePanel>
  );
}
