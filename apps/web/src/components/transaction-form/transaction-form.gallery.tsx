import { STARTER_CATEGORIES, todayLocal, type Category } from '@mm/core';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { CurrencySheet } from '@/components/currency-sheet';
import { Case } from '@/dev/case';
import { AccountChip, AccountSheet } from './account-sheet';
import { AmountField } from './amount-field';
import { AmountPad } from './amount-pad';
import { CategoryPicker } from './category-picker';
import { DateChip, DateSheet } from './date-sheet';
import { DetailsSection } from './details-section';
import { FromMessage } from './from-message';

export const title = 'Add form parts';

const categories: Category[] = STARTER_CATEGORIES.map((c) => ({
  ...c,
  archivedAt: null,
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
}));
const byName = (name: string) => categories.find((c) => c.name === name)!;

const accounts = [
  {
    id: 'a1',
    name: 'HDFC Savings',
    type: 'bank',
    currency: 'INR',
    status: 'active',
    hideBalance: false,
    institution: 'HDFC Bank',
    last4: '4321',
    balance: 12345600,
  },
  {
    id: 'a2',
    name: 'ICICI Amazon Pay',
    type: 'credit_card',
    currency: 'INR',
    status: 'active',
    hideBalance: false,
    institution: 'ICICI Bank',
    last4: '9876',
    balance: -2450000,
  },
  {
    id: 'a3',
    name: 'Emirates NBD',
    type: 'bank',
    currency: 'AED',
    status: 'active',
    hideBalance: false,
    institution: 'Emirates NBD',
    last4: '1111',
    balance: 500000,
  },
  {
    id: 'a4',
    name: 'Cash',
    type: 'cash',
    currency: 'INR',
    status: 'active',
    hideBalance: false,
    institution: null,
    last4: null,
    balance: 350000,
  },
] as const;

export default function TransactionFormGallery() {
  // `?only=add-form-parts&open=account|date|currency` opens a sheet on load, for `pnpm screens`.
  const [params] = useSearchParams();
  const opened = params.get('open');
  const [padText, setPadText] = useState('1250+45');
  const [macText, setMacText] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [currencyOpen, setCurrencyOpen] = useState(opened === 'currency');
  const [category, setCategory] = useState<string | null>(byName('Food delivery').id);
  const [expanded, setExpanded] = useState(false);
  const [deskCategory, setDeskCategory] = useState<string | null>(null);
  const [accountId, setAccountId] = useState('a1');
  const [accountOpen, setAccountOpen] = useState(opened === 'account');
  const [date, setDate] = useState(todayLocal());
  const [dateOpen, setDateOpen] = useState(opened === 'date');
  const [merchant, setMerchant] = useState('Swiggy');
  const [note, setNote] = useState('');
  const [labels, setLabels] = useState<string[]>([]);
  const suggested = [byName('Food delivery'), byName('Groceries'), byName('Restaurants')];

  return (
    <div className="grid max-w-md grid-cols-1 gap-2">
      <Case name="Amount with the keypad (touch)">
        <div className="flex flex-col gap-3">
          <AmountField
            id="g-amount-pad"
            value={padText}
            onValueChange={setPadText}
            currency={currency}
            onCurrencyClick={() => setCurrencyOpen(true)}
            pad
            active
          />
          <AmountPad value={padText} onValueChange={setPadText} currency={currency} />
        </div>
        <CurrencySheet
          open={currencyOpen}
          onOpenChange={setCurrencyOpen}
          value={currency}
          accountCurrency="INR"
          onSelect={setCurrency}
        />
      </Case>
      <Case name="Amount as a text field (Mac): try 120+45, then Tab">
        <AmountField
          id="g-amount-mac"
          value={macText}
          onValueChange={setMacText}
          currency="AED"
          pad={false}
        />
      </Case>
      <Case name="Category, collapsed: suggestions and All">
        <CategoryPicker
          type="expense"
          categories={categories}
          value={category}
          onChange={setCategory}
          suggested={suggested}
          expanded={expanded}
          onExpandedChange={setExpanded}
        />
      </Case>
      <Case name="Category, desktop: type-ahead and grid">
        <CategoryPicker
          type="expense"
          categories={categories}
          value={deskCategory}
          onChange={setDeskCategory}
          suggested={suggested}
          expanded
          onExpandedChange={() => {}}
          search
          error={deskCategory ? undefined : 'Choose a category'}
        />
      </Case>
      <Case name="Account and date chips">
        <div className="flex flex-wrap gap-2">
          <AccountChip
            label="Account"
            account={accounts.find((a) => a.id === accountId)}
            onClick={() => setAccountOpen(true)}
          />
          <AccountChip
            label="To"
            account={undefined}
            onClick={() => setAccountOpen(true)}
            invalid
          />
          <DateChip value={date} time="14:32" onClick={() => setDateOpen(true)} />
        </div>
        <AccountSheet
          open={accountOpen}
          onOpenChange={setAccountOpen}
          title="Account"
          accounts={accounts}
          value={accountId}
          lastUsedId="a2"
          onSelect={setAccountId}
        />
        <DateSheet
          open={dateOpen}
          onOpenChange={setDateOpen}
          value={date}
          onChange={setDate}
          time="14:32"
          isLocked={(d) => d < '2026-12-01'}
        />
      </Case>
      <Case name="Details, collapsed with a summary">
        <DetailsSection
          merchant={merchant}
          onMerchantChange={setMerchant}
          merchantLabel="Merchant"
          note={note}
          onNoteChange={setNote}
          labelIds={labels}
          onLabelsChange={setLabels}
          time="14:32"
        />
      </Case>
      <Case name="From message">
        <FromMessage
          messages={[
            {
              id: 'm1',
              body: 'Rs.450.00 spent on HDFC Bank Card x4321 at SWIGGY on 21-12-26. Not you? Call 1800…',
              sender: 'HDFCBK',
              channel: 'shortcut',
              receivedAt: '2026-12-21T14:32:00Z',
            },
          ]}
        />
      </Case>
    </div>
  );
}
