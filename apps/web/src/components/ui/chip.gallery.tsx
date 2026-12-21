import { useState } from 'react';
import { Case } from '@/dev/case';
import { Chip, ChipScroller, FilterChip } from './chip';

export const title = 'Chips';

const CATEGORIES = ['Groceries', 'Coffee', 'Fuel', 'Rent', 'Dining out', 'Shopping', 'Travel'];

export default function ChipsGallery() {
  const [picked, setPicked] = useState('Groceries');
  const [account, setAccount] = useState<string | null>('Rewards Card');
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
    </div>
  );
}
