import {
  buildPortfolio,
  type TradeInput,
  financialYear,
  yearToDate,
  type InstrumentDetail,
  type InstrumentInput,
  type KiteCheckRow,
  type MonthEndPriceView,
  type PortfolioView,
} from '@mm/core';
import { Case } from '@/dev/case';
import { HoldingsList } from './holdings-list';
import { HoldingsTable } from './holdings-table';
import { InstrumentSummary } from './instrument-summary';
import { InvestmentsFigures, NeedsAttention, PricesRow } from './investments-header';
import { KiteRow, KiteRows } from './kite-row';
import { MonthEndPrices } from './month-end-prices';

export const title = 'Investments';

// Made-up holdings (R10): quantities × 1000, prices × 10⁴, money in minor units.
const TODAY = '2026-12-22';
const opening = (id: string, quantity: number, price: number, date = '2026-06-10'): TradeInput => ({
  id,
  date,
  kind: 'opening' as const,
  adjustmentKind: null,
  quantity,
  price,
  amount: Math.round((quantity / 1000) * (price / 10_000) * 100),
  charges: null,
});
const sell = (id: string, quantity: number, price: number, date: string): TradeInput => ({
  ...opening(id, quantity, price, date),
  kind: 'sell' as const,
});

const input = (
  id: string,
  type: 'equity' | 'mf',
  name: string,
  sector: string | null,
  price: number | null,
  trades: TradeInput[],
  extra: Partial<InstrumentInput> = {},
): InstrumentInput => ({
  instrumentId: id,
  type,
  name,
  sector,
  currency: 'INR',
  price,
  folios: [
    { folioId: `${id}-f`, platform: type === 'mf' ? 'Coin' : 'Zerodha', status: 'active', trades },
  ],
  monthEndPrice: price,
  ...extra,
});

const INPUTS: InstrumentInput[] = [
  input(
    'nw',
    'equity',
    'Northwind Industries',
    'Capital goods',
    212_0000,
    [opening('t1', 120_000, 180_0000), sell('t2', 20_000, 205_0000, '2026-09-15')],
    { monthEndPrice: 200_0000 },
  ),
  input('cp', 'equity', 'Contoso Power', 'Power', 141_5000, [opening('t3', 80_000, 150_0000)], {
    monthEndPrice: 149_0000,
  }),
  input('fm', 'equity', 'Fabrikam Metals', 'Metals', 96_2000, [opening('t4', 300_000, 88_0000)], {
    monthEndPrice: null,
  }),
  input('cl', 'equity', 'Costly Labs', null, null, [opening('t5', 50_000, 410_0000)]),
  input(
    'ff',
    'mf',
    'Example Flexi Cap Fund',
    'Flexi Cap',
    62_1000,
    [opening('t6', 1_234_567, 45_2000)],
    { monthEndPrice: 60_4000 },
  ),
  input('gf', 'mf', 'Sample Gilt Fund', 'Gilt', null, [opening('t7', 5_000_000, 21_0000)], {
    fallback: { price: 22_4000, date: '2026-11-30', month: '2026-11' },
  }),
];

const built = buildPortfolio(INPUTS, 'INR', {
  monthEnd: { month: '2026-11', date: '2026-11-30' },
  periods: { fy: financialYear(TODAY), ytd: yearToDate(TODAY) },
});
const META: Record<string, { symbol: string | null; priceDate: string | null }> = {
  nw: { symbol: 'NWIND', priceDate: '2026-12-21' },
  cp: { symbol: 'CPOWER', priceDate: '2026-12-11' },
  fm: { symbol: 'FABMET', priceDate: '2026-12-21' },
  cl: { symbol: 'COSTLY', priceDate: null },
  ff: { symbol: null, priceDate: '2026-12-19' },
  gf: { symbol: null, priceDate: null },
};
const P: PortfolioView = {
  ...built,
  holdings: built.holdings.map((h) => ({
    ...h,
    symbol: META[h.instrumentId]!.symbol,
    amfiCode: h.type === 'mf' ? '100001' : null,
    archived: false,
    priceDate: META[h.instrumentId]!.priceDate,
    priceSource: META[h.instrumentId]!.priceDate ? 'api' : null,
    dividends: 0,
  })),
};
const STALE = new Map([['cp', '2026-12-11']]);
const groups = (['equity', 'mf'] as const).map((type) => ({
  key: type,
  title: type === 'equity' ? 'Stocks' : 'Mutual funds',
  holdings: P.holdings.filter((h) => h.type === type),
}));

const MONTH_END: MonthEndPriceView[] = [
  ['2026-04', 171_0000],
  ['2026-05', 176_5000],
  ['2026-06', 169_2000],
  ['2026-07', 183_0000],
  ['2026-08', 190_4000],
  ['2026-09', 204_0000],
  ['2026-10', 197_5000],
  ['2026-11', 200_0000],
].map(([month, price], i) => ({
  month: month as string,
  price: price as number,
  priceDate: i === 7 ? null : `${month as string}-28`,
  source: i === 7 ? 'owner' : 'fetched',
}));

/** An instrument's page data for a holding of the made-up portfolio. */
function detailOf(id: string, price: InstrumentDetail['price']): InstrumentDetail {
  const h = built.holdings.find((x) => x.instrumentId === id)!;
  return {
    instrument: {
      id,
      type: h.type,
      name: h.name,
      symbol: META[id]!.symbol,
      amfiCode: h.type === 'mf' ? '100001' : null,
      isin: null,
      sector: h.sector,
      currency: 'INR',
      notes: null,
      archivedAt: null,
      imported: false,
    },
    holding: h,
    folioNumbers: {},
    price,
    trades: [],
    dividends: [],
    dividendsTotal: 1_250_00,
    monthEndPrices: id === 'nw' ? MONTH_END : [],
    monthEnd: built.monthEnd,
    periods: built.periods,
  };
}

const KITE: KiteCheckRow[] = [
  { symbol: 'CPOWER', name: 'Contoso Power', status: 'differs', condition: null },
  { symbol: 'NEWCO', name: null, status: 'agent', condition: null },
  { symbol: 'NWIND', name: 'Northwind Industries', status: 'match', condition: null },
].map((r, i) => ({
  ...r,
  status: r.status as KiteCheckRow['status'],
  instrumentId: r.name ? `k${i}` : null,
  folioId: r.name ? `k${i}-f` : null,
  isin: null,
  exchange: 'NSE',
  kite: { quantity: r.status === 'match' ? 80_000 : 82_000 + i * 1000, cost: 12_000_00 },
  app: r.name ? { quantity: 80_000, cost: 12_000_00 } : null,
}));

export default function InvestmentsGallery() {
  const figures = { totals: P.totals.all, currency: 'INR', since: '30 Nov', periods: P.periods };
  return (
    <>
      <Case name="Figures: phone, partial since month-end (≈)">
        <div className="max-w-md">
          <InvestmentsFigures figures={figures} wide={false} onRealised={() => {}} />
          <PricesRow asOf="2026-12-21" stale={1} estimated={2} onShowStale={() => {}} />
        </div>
      </Case>
      <Case name="Figures: Mac">
        <div className="overflow-x-auto">
          <div className="min-w-[960px]">
            <InvestmentsFigures figures={figures} wide onRealised={() => {}} />
          </div>
        </div>
      </Case>
      <Case name="Needs attention">
        <NeedsAttention holdings={P.holdings} />
      </Case>
      <Case name="Phone rows: current, stale, no month-end price, at cost, month-end price">
        <div className="max-w-md">
          <HoldingsList groups={groups} stale={STALE} sort="value" onSort={() => {}} />
        </div>
      </Case>
      <Case name="A holding: the hero and its month-end prices">
        <div className="flex max-w-xl flex-col gap-4">
          <InstrumentSummary
            detail={detailOf('nw', { date: '2026-12-21', price: 212_0000, source: 'api' })}
            onEditPrice={() => {}}
            today={TODAY}
          />
          <MonthEndPrices prices={MONTH_END} currency="INR" />
        </div>
      </Case>
      <Case name="A holding: stale price; at cost">
        <div className="flex max-w-xl flex-col gap-4">
          <InstrumentSummary
            detail={detailOf('cp', { date: '2026-12-11', price: 141_5000, source: 'manual' })}
            onEditPrice={() => {}}
            today={TODAY}
          />
          <InstrumentSummary detail={detailOf('cl', null)} onEditPrice={() => {}} today={TODAY} />
        </div>
      </Case>
      <Case name="Kite check rows: differs, needs an agent, matches">
        <div className="max-w-xl">
          <KiteRows>
            {KITE.map((r) => (
              <KiteRow key={r.symbol} row={r} />
            ))}
          </KiteRows>
        </div>
      </Case>
      <Case name="Mac table">
        <HoldingsTable
          groups={groups}
          totals={P.totals.all}
          segment="all"
          currency="INR"
          sinceLabel="Since 30 Nov"
          sort="pnl"
          dir="desc"
          onSort={() => {}}
          stale={STALE}
        />
      </Case>
    </>
  );
}
