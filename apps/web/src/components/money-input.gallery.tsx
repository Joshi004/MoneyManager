import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Label } from '@/components/ui/input';
import { Case } from '@/dev/case';
import { CurrencySheet } from './currency-sheet';
import { MoneyInput } from './money-input';

export const title = 'Money input';

export default function MoneyInputGallery() {
  const [amount, setAmount] = useState('1,23,456.50');
  const [foreign, setForeign] = useState('');
  const [currency, setCurrency] = useState('AED');
  // `?only=money-input&open=currency` opens the sheet on load, for `pnpm screens`.
  const [params] = useSearchParams();
  const [open, setOpen] = useState(params.get('open') === 'currency');
  return (
    <div className="grid max-w-sm gap-2">
      <Case name="Grouped when it loses focus">
        <div className="grid gap-1.5">
          <Label htmlFor="mi-amount">Amount</Label>
          <MoneyInput id="mi-amount" currency="INR" value={amount} onValueChange={setAmount} />
        </div>
      </Case>
      <Case name="With the currency sheet">
        <div className="grid gap-1.5">
          <Label htmlFor="mi-foreign">Paid</Label>
          <MoneyInput
            id="mi-foreign"
            currency={currency}
            value={foreign}
            onValueChange={setForeign}
            onCurrencyClick={() => setOpen(true)}
          />
        </div>
        <CurrencySheet
          open={open}
          onOpenChange={setOpen}
          value={currency}
          accountCurrency="INR"
          onSelect={setCurrency}
        />
      </Case>
    </div>
  );
}
