import { bridgeSentence, type BridgePart, type NetWorthBridge } from '@mm/core';
import { clsx } from 'clsx';
import { ChevronRightIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { useCompactMoney, useMoney } from '@/lib/format';
import { monthLabel } from '@/lib/dates';
import { PART_LABEL, keepSignWithAmount, monthEndLabel, signedAmount } from '@/lib/net-worth';
import { Waterfall } from './waterfall';

/** The parts a month without a stored opening still knows (its market figure needs one). */
const KNOWN_WITHOUT_OPENING: BridgePart[] = ['saved', 'currency'];

/**
 * Why net worth changed (SPEC §6.9, v0.41; UX_PLAN U11.4): one sentence, then the waterfall
 * from the opening month-end to the closing figure. Without a stored opening there is no
 * waterfall: the view says which month to close (with its link) and lists the parts it knows;
 * with nothing stored yet, it says when the first figure comes. Shared with Stats (U13) and the
 * month review (U14).
 */
export function NetWorthBridgeView({
  bridge,
  base,
  openingMonth,
  closingLabel,
  closeMonth,
  onPart,
}: {
  bridge: NetWorthBridge;
  base: string;
  /** The month whose month-end figure is the opening ("30 Nov"). */
  openingMonth: string;
  /** "Today" for the current month, else the month's last day. */
  closingLabel: string;
  /**
   * Without a stored opening: the month to close first, or null when no month-end figure is
   * stored at all yet.
   */
  closeMonth?: string | null;
  onPart?: (part: BridgePart) => void;
}) {
  const compact = useCompactMoney();
  const money = useMoney();
  const openingLabel = monthEndLabel(openingMonth);
  const sentence = bridgeSentence(bridge, {
    money: (minor) => compact(minor, base),
    openingLabel,
  });

  if (sentence !== null) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-body" data-testid="nw-bridge-sentence">
          {keepSignWithAmount(sentence)}
        </p>
        <Waterfall
          bridge={bridge}
          base={base}
          openingLabel={openingLabel}
          closingLabel={closingLabel}
          onPart={onPart}
        />
      </div>
    );
  }

  const known = KNOWN_WITHOUT_OPENING.map((part) => ({
    part,
    value: part === 'saved' ? bridge.saved : bridge.fxEffect,
  })).filter(
    (k): k is { part: BridgePart; value: number } =>
      k.value !== null && (k.part === 'saved' || k.value !== 0),
  );

  return (
    <div className="flex flex-col gap-3" data-testid="nw-bridge-pending">
      {closeMonth ? (
        <>
          <p className="text-body">
            {monthLabel(closeMonth)} isn’t closed yet, so the change since{' '}
            {monthEndLabel(closeMonth)} can’t be split.
          </p>
          <Button asChild variant="outline" className="self-start">
            <Link to={`/months/${closeMonth}/close`}>
              Close {monthLabel(closeMonth).split(' ')[0]}
            </Link>
          </Button>
        </>
      ) : (
        <>
          <p className="text-body">Your first month-end figure comes when you close a month.</p>
          <Button asChild variant="outline" className="self-start">
            <Link to="/months">Month close</Link>
          </Button>
        </>
      )}
      {known.length > 0 ? (
        <div className="flex flex-col gap-1">
          <p className="text-subhead text-muted-foreground">
            {bridge.soFar
              ? 'What’s known so far:'
              : `What’s known for ${monthLabel(bridge.month).split(' ')[0]}:`}
          </p>
          <ul role="list" data-testid="nw-bridge-known" className="-mx-2 flex flex-col">
            {known.map(({ part, value }) => {
              const text = signedAmount(value, (m) => money(m, base, { whole: true }));
              const body = (
                <>
                  <span className="flex-1">
                    {PART_LABEL[part]}
                    <span className="sr-only"> </span>
                  </span>
                  <span
                    className={clsx(
                      'whitespace-nowrap tabular-nums',
                      value > 0 ? 'font-medium text-income-strong' : 'font-medium',
                    )}
                  >
                    {text}
                  </span>
                </>
              );
              const cls =
                'flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left text-subhead pointer-fine:min-h-9';
              return (
                <li key={part}>
                  {onPart ? (
                    <button
                      type="button"
                      onClick={() => onPart(part)}
                      className={clsx(
                        cls,
                        'cursor-pointer outline-none hover:bg-accent/60 focus-visible:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 active:bg-accent',
                      )}
                    >
                      {body}
                      <ChevronRightIcon
                        aria-hidden
                        className="size-4 shrink-0 text-muted-foreground/70"
                      />
                    </button>
                  ) : (
                    <div className={cls}>{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
