import {
  bridgeFromHeadlines,
  bridgeOpeningMonth,
  firstStoredMonth,
  type BridgePart,
  type MonthListItem,
  type NetWorthBridge,
} from '@mm/core';
import { ChevronLeftIcon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Money } from '@/components/money';
import { CardSkeleton } from '@/components/states';
import { Button } from '@/components/ui/button';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  ResponsivePanel,
} from '@/components/ui/responsive-panel';
import { monthLabel } from '@/lib/dates';
import { PART_LABEL, monthEndLabel } from '@/lib/net-worth';
import { NetWorthBridgeView } from './bridge-card';
import { BridgePartDetail } from './part-detail';

/**
 * A month's waterfall in a sheet, or a side panel on the Mac (SPEC §6.6, v0.41; UX_PLAN U11.5,
 * decisions 12–13), opened by `?month=YYYY-MM` from History, the month table, Stats (U13) or the
 * month review (U14). A month with a stored figure shows its bridge from the months list; the
 * current month the page's live one; an ended month without a figure "Not closed yet" with its
 * close. A bar replaces the content with its part (`&part=`) and a back chevron: sheets never
 * stack.
 */
export function MonthSheet({
  month,
  part,
  items,
  base,
  current,
  live,
  liveCloseMonth,
  onPart,
  onClose,
}: {
  /** The month shown; null closes the sheet. */
  month: string | null;
  part: BridgePart | null;
  items: readonly MonthListItem[];
  base: string;
  current: string;
  /** The current month's bridge (to today), null while it loads. */
  live: NetWorthBridge | null;
  /** The current month without a stored opening: the month to close first. */
  liveCloseMonth: string | null;
  onPart: (part: BridgePart | null) => void;
  onClose: () => void;
}) {
  // Keep the last month while the sheet slides away.
  const [shown, setShown] = useState<{ month: string; part: BridgePart | null } | null>(
    month ? { month, part } : null,
  );
  if (month !== null && (month !== shown?.month || part !== shown.part)) {
    setShown({ month, part });
  }

  return (
    <ResponsivePanel
      open={month !== null}
      onOpenChange={(open) => !open && onClose()}
      history={false}
      desktop="side"
      detents="medium-large"
    >
      <PanelContent>
        {shown ? (
          <MonthSheetBody
            month={shown.month}
            part={shown.part}
            items={items}
            base={base}
            current={current}
            live={live}
            liveCloseMonth={liveCloseMonth}
            onPart={onPart}
          />
        ) : null}
      </PanelContent>
    </ResponsivePanel>
  );
}

function MonthSheetBody({
  month,
  part,
  items,
  base,
  current,
  live,
  liveCloseMonth,
  onPart,
}: {
  month: string;
  part: BridgePart | null;
  items: readonly MonthListItem[];
  base: string;
  current: string;
  live: NetWorthBridge | null;
  liveCloseMonth: string | null;
  onPart: (part: BridgePart | null) => void;
}) {
  const label = monthLabel(month);
  const name = label.split(' ')[0]!;
  const isCurrent = month === current;
  const item = items.find((i) => i.month === month);
  const bridge = isCurrent ? live : item?.headline ? bridgeFromHeadlines(items, month) : null;
  const opening = bridgeOpeningMonth(items, month);

  if (part && bridge) {
    return (
      <>
        <PanelHeader>
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2 self-start text-primary"
            onClick={() => onPart(null)}
          >
            <ChevronLeftIcon /> {label}
          </Button>
          <PanelTitle>{PART_LABEL[part]}</PanelTitle>
          <PanelDescription>{isCurrent ? `${name} so far` : label}</PanelDescription>
        </PanelHeader>
        <BridgePartDetail part={part} month={month} bridge={bridge} base={base} items={items} />
      </>
    );
  }

  let body;
  if (isCurrent) {
    body = live ? (
      <NetWorthBridgeView
        bridge={live}
        base={base}
        openingMonth={opening}
        closingLabel="Today"
        closeMonth={liveCloseMonth}
        onPart={onPart}
      />
    ) : (
      <CardSkeleton className="border-0 p-0" />
    );
  } else if (!bridge || !item?.headline) {
    body = (
      <div className="flex flex-col gap-3" data-testid="nw-month-not-closed">
        <p className="text-body">
          {label} isn’t closed yet: its month-end figure and why it changed come when you close it.
        </p>
        <Button asChild variant="outline" className="self-start">
          <Link to={`/months/${month}/close`}>Close {name}</Link>
        </Button>
      </div>
    );
  } else if (bridge.opening === null && firstStoredMonth(items) === month) {
    body = (
      <p className="text-body" data-testid="nw-month-first">
        Your first month-end figure:{' '}
        <Money minor={item.headline.cashAssetEq} currency={base} format="whole" />. There’s no
        earlier one to compare it with.
      </p>
    );
  } else {
    body = (
      <NetWorthBridgeView
        bridge={bridge}
        base={base}
        openingMonth={opening}
        closingLabel={monthEndLabel(month)}
        closeMonth={opening}
        onPart={onPart}
      />
    );
  }

  return (
    <>
      <PanelHeader>
        <PanelTitle>{label}</PanelTitle>
        <PanelDescription>
          {isCurrent
            ? `${name} so far`
            : item?.kind === 'snapshot_only'
              ? 'Imported from your sheet'
              : item?.status === 'locked'
                ? 'Closed'
                : 'Not closed'}
        </PanelDescription>
      </PanelHeader>
      {body}
      <Button asChild variant="outline" className="self-start">
        <Link to={`/months/${month}`}>Open {name}</Link>
      </Button>
    </>
  );
}
