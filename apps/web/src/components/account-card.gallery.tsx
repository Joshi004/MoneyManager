import { addMonths, currentMonth, type TrendPoint } from '@mm/core';
import { useState } from 'react';
import { Case } from '@/dev/case';
import { AccountCard, type CardAccount } from './account-card';
import AccountTrendChart from './account-trend-chart';
import { GroupedList } from '@/components/ui/grouped-list';

export const title = 'Account card';

// Made-up accounts (R10).
const acc = (over: Partial<CardAccount> & Pick<CardAccount, 'id' | 'name'>): CardAccount => ({
  type: 'bank',
  currency: 'INR',
  status: 'active',
  hideBalance: false,
  institution: null,
  last4: null,
  balance: 0,
  cards: [],
  baseBalance: null,
  closedOn: null,
  ...over,
});

const SAVINGS = acc({
  id: 'savings',
  name: 'Everyday Savings',
  institution: 'HDFC Bank',
  last4: '4821',
  balance: 5_40_000_00,
  cards: [
    { last4: '8891', name: null, closed: false },
    { last4: '7710', name: 'NEO BIZ', closed: false },
  ],
});
const DUBAI = acc({
  id: 'dubai',
  name: 'Dubai Current',
  institution: 'Emirates NBD',
  last4: '0912',
  currency: 'AED',
  balance: 12_400_00,
  baseBalance: 2_81_046_00,
});
const NO_RATE = acc({
  id: 'usd',
  name: 'Travel Dollars',
  institution: 'Wise',
  currency: 'USD',
  balance: 850_00,
});
const CARD = acc({
  id: 'card',
  name: 'Rewards Card',
  type: 'credit_card',
  institution: 'Axis Bank',
  last4: '9034',
  balance: -38_500_00,
});
const IN_CREDIT = acc({
  id: 'credit',
  name: 'Millennia',
  type: 'credit_card',
  institution: 'HDFC',
  last4: '1234',
  balance: 1_250_00,
});
const PAID = acc({
  id: 'paid',
  name: 'Amazon Pay Card',
  type: 'credit_card',
  institution: 'ICICI Bank',
  last4: '9876',
  balance: 0,
});
const WALLET = acc({
  id: 'wallet',
  name: 'Paytm Wallet',
  type: 'wallet',
  institution: 'Paytm',
  balance: 1_820_50,
});
const CASH = acc({ id: 'cash', name: 'Wallet cash', type: 'cash', balance: 3_200_00 });
const LENT = acc({ id: 'lent', name: 'Ravi', type: 'lent', balance: 25_000_00 });
const LENT_AED = acc({
  id: 'lent-aed',
  name: 'Ravi',
  type: 'lent',
  currency: 'AED',
  balance: -50_00,
  baseBalance: -1_165_00,
});
const SETTLED = acc({ id: 'settled', name: 'Test Co', type: 'lent', currency: 'AED' });
const OTHER = acc({ id: 'other', name: 'Gold coins', type: 'other', balance: 1_20_000_00 });
const OVERDRAWN = acc({
  id: 'overdrawn',
  name: 'Overdraft account with a very long name for truncation',
  institution: 'Bank of Nowhere',
  last4: '5555',
  balance: -12_000_00,
});
const CLOSED = acc({
  id: 'closed',
  name: 'Old Salary',
  institution: 'State Bank of India',
  last4: '3164',
  status: 'closed',
  closedOn: '2026-12-03',
  balance: 0,
});
const HIDDEN = acc({
  id: 'hidden',
  name: 'Imported expenses',
  type: 'other',
  hideBalance: true,
  balance: -5_00_000_00,
});

const ROWS = [
  SAVINGS,
  DUBAI,
  NO_RATE,
  CARD,
  IN_CREDIT,
  PAID,
  WALLET,
  CASH,
  LENT,
  LENT_AED,
  SETTLED,
  OTHER,
  OVERDRAWN,
  CLOSED,
  HIDDEN,
];

/** Twelve made-up month-ends: two before opening, closed ones, open ones and today. */
function trend(): TrendPoint[] {
  const now = currentMonth();
  const balances = [
    null,
    null,
    2_10_000_00,
    2_45_000_00,
    2_30_000_00,
    3_05_000_00,
    3_40_000_00,
    3_20_000_00,
    4_10_000_00,
    4_80_000_00,
    5_10_000_00,
    5_40_000_00,
  ];
  return balances.map((balance, i) => ({
    month: addMonths(now, i - 11),
    balance,
    source: balance === null ? null : i === 11 ? 'today' : i < 8 ? 'closed' : 'ledger',
  }));
}

function cardTrend(): TrendPoint[] {
  return trend().map((p, i) => ({
    ...p,
    balance: p.balance === null ? null : i === 6 ? 1_000_00 : -Math.round(p.balance / 14),
  }));
}

export default function AccountCardGallery() {
  const [picked, setPicked] = useState('card');
  return (
    <div className="grid grid-cols-1 gap-6">
      <Case name="Row: every type, foreign with and without a rate, cards owing, in credit and paid off, closed, hidden balance">
        <div className="max-w-md">
          <GroupedList title="Accounts">
            {ROWS.map((a) => (
              <AccountCard
                key={a.id}
                account={a}
                base="INR"
                to="/accounts"
                current={a.id === 'dubai'}
              />
            ))}
          </GroupedList>
        </div>
      </Case>
      <Case name="Row in a picker: Last used with its type, a check on the chosen one">
        <div className="grid max-w-md grid-cols-1 gap-4">
          <GroupedList title="Last used">
            <AccountCard
              account={CARD}
              base="INR"
              showType
              selected={picked === CARD.id}
              onClick={() => setPicked(CARD.id)}
            />
          </GroupedList>
          <GroupedList title="Bank accounts">
            {[SAVINGS, DUBAI].map((a) => (
              <AccountCard
                key={a.id}
                account={a}
                base="INR"
                selected={picked === a.id}
                onClick={() => setPicked(a.id)}
              />
            ))}
          </GroupedList>
        </div>
      </Case>
      <Case name="Tile">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(14rem,100%),1fr))] gap-3">
          {[SAVINGS, DUBAI, CARD, IN_CREDIT, CASH, LENT, SETTLED, OTHER, CLOSED].map((a) => (
            <AccountCard key={a.id} account={a} base="INR" density="tile" to="/accounts" />
          ))}
        </div>
      </Case>
      <Case name="Hero: brand colours, a card-shaped credit card, plain cash, owed and other, a hidden balance, closed">
        <div className="grid max-w-xl grid-cols-1 gap-4">
          {[
            SAVINGS,
            CARD,
            IN_CREDIT,
            DUBAI,
            NO_RATE,
            WALLET,
            OVERDRAWN,
            CASH,
            LENT,
            LENT_AED,
            SETTLED,
            OTHER,
            HIDDEN,
            CLOSED,
          ].map((a) => (
            <AccountCard key={a.id} account={a} base="INR" density="hero" />
          ))}
        </div>
      </Case>
      <Case name="Balance at month-end: gaps before opening, closed and open months, today">
        <div className="grid max-w-xl grid-cols-1 gap-4">
          <AccountTrendChart points={trend()} currency="INR" isCard={false} />
          <AccountTrendChart points={cardTrend()} currency="INR" isCard />
        </div>
      </Case>
    </div>
  );
}
