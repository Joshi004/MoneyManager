import {
  STARTER_CATEGORIES,
  todayLocal,
  type Category,
  type InboxDraft,
  type RawMessage,
  type Transaction,
} from '@mm/core';
import type { ItemStatus } from '@mm/parsers';
import { useState } from 'react';
import { toast } from 'sonner';
import type { AccountWithBalance } from '@/data';
import { Case } from '@/dev/case';
import { InboxItemCard } from './inbox-item-card';

export const title = 'Inbox cards';

// Synthetic accounts, categories and messages only (R10).
const categories: Category[] = STARTER_CATEGORIES.map((c) => ({
  ...c,
  archivedAt: null,
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
}));
const byName = (name: string) => categories.find((c) => c.name === name)!.id;

const account = (
  id: string,
  name: string,
  type: string,
  institution: string | null,
  last4: string | null,
  currency = 'INR',
) =>
  ({
    id,
    name,
    type,
    institution,
    last4,
    currency,
    status: 'active',
    hideBalance: false,
    balance: 0,
  }) as unknown as AccountWithBalance;
const accounts = [
  account('a1', 'HDFC Savings', 'bank', 'hdfc', '4321'),
  account('a2', 'Axis Card', 'credit_card', 'axis', '9876'),
  account('a3', 'ICICI Savings', 'bank', 'icici', '1111'),
];

const today = todayLocal();
const at = (hhmm: string) => new Date(`${today}T${hhmm}:00`).toISOString();
const draft = (d: Partial<InboxDraft>): InboxDraft => ({
  type: 'expense',
  accountId: 'a1',
  counterAccountId: null,
  amount: 45000,
  currency: 'INR',
  originalAmount: null,
  originalCurrency: null,
  categoryId: null,
  merchant: null,
  note: null,
  refNo: null,
  date: today,
  occurredAt: at('13:05'),
  utcOffset: null,
  latitude: null,
  longitude: null,
  folioId: null,
  quantity: null,
  ...d,
});
const message = (n: number): RawMessage => ({
  id: `m${n}`,
  channel: 'shortcut',
  sender: 'HDFCBK',
  body: 'Synthetic bank message',
  receivedAt: at('13:05'),
  utcOffset: null,
  latitude: null,
  longitude: null,
  status: 'pending',
  transactionId: null,
  decidedAt: null,
});
const item = (messages = 1, extra: { digits?: string; suggestIgnore?: boolean } = {}) => ({
  digits: extra.digits ?? null,
  suggestIgnore: extra.suggestIgnore ?? false,
  messages: Array.from({ length: messages }, (_, i) => message(i)),
});
const status = (s: Partial<ItemStatus>): ItemStatus => ({
  missing: [],
  warnings: [],
  ready: false,
  ...s,
});
const existing = {
  id: 't1',
  date: today,
  type: 'transfer',
  status: 'confirmed',
  source: 'manual',
  accountId: 'a1',
  currency: 'INR',
  amount: 2500000,
  counterAccountId: 'a3',
  counterAmount: null,
  categoryId: null,
  merchant: null,
  note: null,
  refNo: null,
  location: null,
  occurredAt: null,
  utcOffset: null,
  latitude: null,
  longitude: null,
  originalAmount: null,
  originalCurrency: null,
  amountIsEstimate: false,
  baseAmount: null,
  counterBaseAmount: null,
  baseRate: null,
  fxRate: null,
  isAdjustment: false,
  instrumentId: null,
  folioId: null,
  quantity: null,
  charges: null,
  labels: [],
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
} satisfies Transaction;

const CASES: {
  name: string;
  item: ReturnType<typeof item>;
  draft: InboxDraft;
  status: ItemStatus;
  candidates?: Transaction[];
}[] = [
  {
    name: 'Ready: complete, nothing unusual',
    item: item(),
    draft: draft({ merchant: 'Swiggy', categoryId: byName('Food delivery') }),
    status: status({ ready: true }),
  },
  {
    name: 'One field missing: fixed on the card',
    item: item(),
    draft: draft({ merchant: 'UPI 98xxxx@ybl', amount: 120000, occurredAt: at('11:40') }),
    status: status({ missing: ['category'] }),
  },
  {
    name: 'A transfer from two messages that may already be recorded',
    item: item(2),
    draft: draft({ type: 'transfer', counterAccountId: 'a3', amount: 2500000 }),
    status: status({ warnings: ['duplicate'] }),
    candidates: [existing],
  },
  {
    name: 'Not your account: Review opens the form',
    item: item(1, { digits: '4533' }),
    draft: draft({ accountId: null, merchant: 'E-SHOP', amount: 12000 }),
    status: status({ missing: ['account', 'category'], warnings: ['not_yours'] }),
  },
  {
    name: 'A foreign amount to convert in the form',
    item: item(),
    draft: draft({
      accountId: 'a2',
      merchant: 'Bean There',
      amount: null,
      originalAmount: 1850,
      originalCurrency: 'USD',
      categoryId: byName('Coffee & snacks'),
    }),
    status: status({ missing: ['form'], warnings: ['foreign_estimate'] }),
  },
  {
    name: 'Probably nothing to record: Ignore is the suggestion',
    item: item(1, { suggestIgnore: true }),
    draft: draft({ merchant: 'FASTag toll', amount: 9500, categoryId: byName('Transport') }),
    status: status({ warnings: ['suggest_ignore'] }),
  },
  {
    name: 'In a locked month',
    item: item(),
    draft: draft({ merchant: 'Fresh Mart', amount: 245000, categoryId: byName('Groceries') }),
    status: status({ warnings: ['locked'] }),
  },
];

export default function InboxCardsGallery() {
  const [picks, setPicks] = useState<Record<string, Partial<InboxDraft>>>({});
  return (
    <div className="max-w-md">
      {CASES.map((c) => {
        const d = { ...c.draft, ...picks[c.name] };
        const picked = picks[c.name]?.categoryId;
        return (
          <Case key={c.name} name={c.name}>
            <ul>
              <InboxItemCard
                item={c.item}
                draft={d}
                status={picked ? status({ ready: true }) : c.status}
                candidates={c.candidates ?? []}
                accounts={accounts}
                categories={categories}
                busy={false}
                onPick={(patch) =>
                  setPicks((p) => ({ ...p, [c.name]: { ...p[c.name], ...patch } }))
                }
                onConfirm={() => toast('Confirmed')}
                onIgnore={(reason) => toast(`Ignored${reason ? ` (${reason})` : ''}`)}
                onOpen={() => toast('Opens the form')}
                onMerge={() => toast('Merged')}
              />
            </ul>
          </Case>
        );
      })}
    </div>
  );
}
