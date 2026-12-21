import { useState } from 'react';
import { Case } from '@/dev/case';
import { SegmentedControl } from './segmented-control';

export const title = 'Segmented control';

export default function SegmentedControlGallery() {
  const [view, setView] = useState<'month' | 'year'>('month');
  const [kind, setKind] = useState<'expense' | 'income' | 'transfer'>('expense');
  return (
    <div className="flex flex-col gap-4">
      <Case name="Two options">
        <SegmentedControl
          aria-label="Period"
          value={view}
          onChange={setView}
          options={[
            { value: 'month', label: 'Month' },
            { value: 'year', label: 'Year' },
          ]}
        />
      </Case>
      <Case name="Three options, full width">
        <SegmentedControl
          aria-label="Type"
          value={kind}
          onChange={setKind}
          className="w-full max-w-md"
          options={[
            { value: 'expense', label: 'Expense' },
            { value: 'income', label: 'Income' },
            { value: 'transfer', label: 'Transfer' },
          ]}
        />
      </Case>
    </div>
  );
}
