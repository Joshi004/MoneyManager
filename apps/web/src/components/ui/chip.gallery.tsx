import { useState } from 'react';
import { Case } from '@/dev/case';
import { Chip, ChipScroller, FilterChip, RadioChips } from './chip';

export const title = 'Chips';

const CATEGORIES = ['Groceries', 'Coffee', 'Fuel', 'Rent', 'Dining out', 'Shopping', 'Travel'];

export default function ChipsGallery() {
  const [picked, setPicked] = useState('Groceries');
  const [account, setAccount] = useState<string | null>('Rewards Card');
  const [kind, setKind] = useState('split');
  return (
    <div className="flex max-w-md flex-col gap-2">
      <Case name="Choice chips in a scroller">
        <ChipScroller aria-label="Category">
          {CATEGORIES.map((c) => (
            <Chip key={c} selected={picked === c} onClick={() => setPicked(c)}>
              {c}
            </Chip>
          ))}
        </ChipScroller>
      </Case>
      <Case name="Filter chips: set and not set">
        <div className="flex flex-wrap gap-2">
          <FilterChip
            label="Account"
            value={account}
            onClick={() => setAccount('Rewards Card')}
            onClear={() => setAccount(null)}
          />
          <FilterChip label="Category" onClick={() => {}} onClear={() => {}} />
        </div>
      </Case>
      <Case name="One choice as chips (a radio group)">
        <RadioChips
          aria-label="Kind"
          value={kind}
          onChange={setKind}
          options={['Opening', 'Split', 'Bonus', 'Correction', 'Set to'].map((label) => ({
            value: label.toLowerCase(),
            label,
          }))}
        />
      </Case>
    </div>
  );
}
