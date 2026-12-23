import { netWorthBridge, netWorthComposition, type BridgeFigures } from '@mm/core';
import { Case } from '@/dev/case';
import { Card } from '@/components/ui/misc';
import { NetWorthBridgeView } from './bridge-card';
import { Composition } from './composition';
import { NetWorthHero } from './hero';

export const title = 'Net worth';

// Made-up figures (R10), minor units.
const UP: BridgeFigures = {
  month: '2026-12',
  opening: 1_21_60_000_00,
  closing: 1_23_55_000_00,
  income: 1_00_000_00,
  spending: 38_000_00,
  unaccountedSpend: 0,
  fxEffect: -8_000_00,
  marketGain: 1_31_000_00,
  soFar: true,
};
const DOWN: BridgeFigures = {
  month: '2026-10',
  opening: 1_20_00_000_00,
  closing: 1_19_58_000_00,
  income: 1_05_000_00,
  spending: 40_000_00,
  unaccountedSpend: 0,
  fxEffect: -9_000_00,
  marketGain: -98_000_00,
};
const IMPORTED: BridgeFigures = {
  month: '2019-06',
  opening: 42_10_000_00,
  closing: 43_02_500_00,
  income: 1_20_000_00,
  spending: 61_500_00,
  unaccountedSpend: 4_000_00,
  fxEffect: null,
  marketGain: 38_000_00,
  imported: true,
};
const PENDING: BridgeFigures = { ...UP, opening: null };

const acc = (id: string, type: 'bank' | 'credit_card' | 'lent' | 'other', balance: number) => ({
  id,
  type,
  status: 'active' as const,
  hideBalance: false,
  currency: 'INR',
  balance,
});

const COMPOSITION = netWorthComposition(
  [
    acc('a', 'bank', 30_10_000_00),
    acc('b', 'bank', 12_00_000_00),
    acc('c', 'credit_card', -38_500_00),
    acc('d', 'lent', 2_00_000_00),
    acc('e', 'other', 11_20_000_00),
  ],
  'INR',
  { stocks: 38_40_000_00, funds: 30_20_000_00 },
);
const PORTFOLIO = {
  stocks: { invested: 31_00_000_00, unrealizedPnl: 7_40_000_00, growthBp: 2_387 },
  funds: { invested: 28_00_000_00, unrealizedPnl: 2_20_000_00, growthBp: 786 },
};
const OVERDRAWN = netWorthComposition(
  [acc('a', 'bank', -12_000_00), acc('c', 'credit_card', -1_20_000_00)],
  'INR',
  { stocks: 5_00_000_00, funds: 0 },
);

function Bridge(props: Parameters<typeof NetWorthBridgeView>[0]) {
  return (
    <Card className="max-w-xl p-4">
      <NetWorthBridgeView {...props} />
    </Card>
  );
}

export default function NetWorthGallery() {
  return (
    <>
      <Case name="Hero: a rise, a long figure with notes">
        <div className="flex max-w-xl flex-col gap-2">
          <NetWorthHero
            total={1_23_55_000_00}
            base="INR"
            since={{ month: '2026-11', value: 1_21_60_000_00 }}
            asOf="prices and rates as of 20 Dec"
          />
          <NetWorthHero
            total={12_34_56_789_00}
            base="INR"
            since={{ month: '2025-10', value: 12_40_00_000_00 }}
            asOf="prices as of 19 Dec"
            unconverted={1}
            estimated={2}
          />
        </div>
      </Case>
      <Case name="Composition: card debt; an overdrawn account">
        <div className="flex max-w-xl flex-col gap-4">
          <Composition composition={COMPOSITION} base="INR" portfolio={PORTFOLIO} />
          <Composition composition={OVERDRAWN} base="INR" portfolio={PORTFOLIO} />
        </div>
      </Case>
      <Case name="Why it changed: so far, with other changes">
        <Bridge
          bridge={netWorthBridge(UP)}
          base="INR"
          openingMonth="2026-11"
          closingLabel="Today"
          onPart={() => {}}
        />
      </Case>
      <Case name="The first live month: starting balances corrected">
        <Bridge
          bridge={netWorthBridge({ ...UP, closing: 1_24_05_000_00, startCorrected: 50_000_00 })}
          base="INR"
          openingMonth="2026-11"
          closingLabel="Today"
          onPart={() => {}}
        />
      </Case>
      <Case name="Down">
        <Bridge
          bridge={netWorthBridge(DOWN)}
          base="INR"
          openingMonth="2026-09"
          closingLabel="31 Oct"
          onPart={() => {}}
        />
      </Case>
      <Case name="Imported: currency not available">
        <Bridge
          bridge={netWorthBridge(IMPORTED)}
          base="INR"
          openingMonth="2019-05"
          closingLabel="30 Jun 2019"
          onPart={() => {}}
        />
      </Case>
      <Case name="Last month not closed; nothing stored yet">
        <div className="flex flex-col gap-4">
          <Bridge
            bridge={netWorthBridge(PENDING)}
            base="INR"
            openingMonth="2026-11"
            closingLabel="Today"
            closeMonth="2026-11"
            onPart={() => {}}
          />
          <Bridge
            bridge={netWorthBridge(PENDING)}
            base="INR"
            openingMonth="2026-11"
            closingLabel="Today"
            closeMonth={null}
          />
        </div>
      </Case>
    </>
  );
}
