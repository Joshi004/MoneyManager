import { compareFigure, type StatsSummary } from '@mm/core';
import { Case } from '@/dev/case';
import { ChartReadout } from './chart-parts';
import { KeyFigures } from './key-figures';
import { PeriodControl } from './period-control';
import { Breadcrumbs } from './selection-frame';

export const title = 'Stats';

// Made-up figures (R10), minor units.
const UP: StatsSummary = {
  income: compareFigure({ value: 24_60_000_00, previous: 22_78_000_00, average: null }),
  spending: compareFigure({ value: 14_20_000_00, previous: 14_64_000_00, average: null }),
  saved: compareFigure({ value: 10_40_000_00, previous: 8_14_000_00, average: null }),
  savingsRate: { valueBp: 4_228, previousBp: 3_573, averageBp: null, changePts: 655 },
  netWorth: {
    change: compareFigure({ value: 18_20_000_00, previous: 12_00_000_00, average: null }),
    from: '2025-11',
    to: '2026-11',
    missing: null,
  },
  previous: { from: '2024-12', to: '2025-11' },
  elapsed: { months: 11, partial: { day: 22, days: 31 } },
  partial: true,
  averageShown: false,
};

const DOWN: StatsSummary = {
  income: compareFigure({ value: 1_82_000_00, previous: 2_10_000_00, average: 2_02_000_00 }),
  spending: compareFigure({ value: 1_41_000_00, previous: 1_12_000_00, average: 1_25_000_00 }),
  saved: compareFigure({ value: 38_000_00, previous: 92_000_00, average: 70_000_00 }),
  savingsRate: { valueBp: 2_088, previousBp: 4_381, averageBp: 3_465, changePts: -2_293 },
  netWorth: {
    change: compareFigure({ value: -85_000_00, previous: 1_21_000_00, average: 60_000_00 }),
    from: '2026-10',
    to: '2026-11',
    missing: null,
  },
  previous: { from: '2026-10', to: '2026-10' },
  elapsed: { months: 1, partial: null },
  partial: false,
  averageShown: true,
};

const NONE: StatsSummary = {
  ...UP,
  income: compareFigure({ value: 12_34_56_789_00, previous: null }),
  spending: compareFigure({ value: 4_56_78_900_00, previous: null }),
  saved: compareFigure({ value: null, previous: null }),
  savingsRate: { valueBp: null, previousBp: null, averageBp: null, changePts: null },
  netWorth: null,
  previous: null,
  partial: false,
  elapsed: { months: 96, partial: null },
};

export default function StatsGallery() {
  return (
    <>
      <Case name="Period: 12M; Custom set">
        <div className="flex max-w-xl flex-col gap-3">
          <PeriodControl
            period="12m"
            range={{ from: '2026-01', to: '2026-12' }}
            current="2026-12"
            onPeriod={() => {}}
            onCustom={() => {}}
          />
          <PeriodControl
            period="custom"
            range={{ from: '2019-01', to: '2019-06' }}
            current="2026-12"
            onPeriod={() => {}}
            onCustom={() => {}}
          />
        </div>
      </Case>
      <Case name="Key figures: up, so far">
        <div className="max-w-5xl">
          <KeyFigures
            title="Last 12 months"
            partialNote="includes December so far"
            summary={UP}
            against="vs previous 12 months"
            currency="INR"
            filtered={false}
          />
        </div>
      </Case>
      <Case name="Key figures: down, with the 12-month average">
        <div className="max-w-5xl">
          <KeyFigures
            title="Nov 2026"
            summary={DOWN}
            against="vs Oct 2026"
            currency="INR"
            filtered={false}
          />
        </div>
      </Case>
      <Case name="Key figures: no previous period, a long Indian figure">
        <div className="max-w-[430px]">
          <KeyFigures
            title="All time"
            summary={NONE}
            against={null}
            currency="INR"
            filtered={false}
          />
        </div>
      </Case>
      <Case name="Key figures: filtered">
        <div className="max-w-xl">
          <KeyFigures
            title="Last 3 months"
            summary={DOWN}
            against="vs previous 3 months"
            currency="INR"
            filtered
          />
        </div>
      </Case>
      <Case name="Readouts: live, imported, so far">
        <div className="flex max-w-xl flex-col gap-2">
          <ChartReadout onClick={() => {}}>Aug 2026 · In ₹2.1L · Out ₹1.3L</ChartReadout>
          <ChartReadout onClick={() => {}}>
            Feb 2019 · Imported · totals only · In ₹91.5K · Out ₹4.5K
          </ChartReadout>
          <ChartReadout onClick={() => {}} selected>
            Dec 2026 · so far · In ₹1.8L · Out ₹96K
          </ChartReadout>
        </div>
      </Case>
      <Case name="Breadcrumbs: three deep, over the title">
        <Breadcrumbs
          crumbs={[
            { level: 'stats', label: 'Stats', depth: 0, selection: { explain: false } },
            {
              level: 'month',
              label: 'Aug 2026',
              depth: 1,
              selection: { month: '2026-08', explain: false },
            },
            {
              level: 'cat',
              label: 'Food',
              depth: 2,
              selection: { month: '2026-08', cat: 'food', explain: false },
            },
            {
              level: 'merchant',
              label: 'Swiggy',
              depth: 3,
              selection: { month: '2026-08', cat: 'food', merchant: 'swiggy', explain: false },
            },
          ]}
          onStep={() => {}}
        />
        <p className="text-headline font-semibold">Swiggy</p>
      </Case>
    </>
  );
}
