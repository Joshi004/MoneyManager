import { CoffeeIcon, FuelIcon, ShoppingCartIcon } from 'lucide-react';
import type * as React from 'react';
import { Money } from '@/components/money';
import { Case } from '@/dev/case';
import { GroupedList, Row } from './grouped-list';

export const title = 'Grouped list';

function Tile({ children, className }: { children: React.ReactNode; className: string }) {
  return (
    <span
      className={`flex size-full items-center justify-center rounded-lg text-white [&_svg]:size-4 ${className}`}
    >
      {children}
    </span>
  );
}

export default function GroupedListGallery() {
  return (
    <div className="grid max-w-md gap-6">
      <Case name="Rows with tiles, detail and amounts">
        <GroupedList title="Today" footer="3 transactions">
          <Row
            icon={
              <Tile className="bg-cat-3">
                <ShoppingCartIcon />
              </Tile>
            }
            title="Fresh Mart"
            detail="Groceries · Rewards Card"
            value={<Money minor={-245000} currency="INR" />}
            onClick={() => {}}
          />
          <Row
            icon={
              <Tile className="bg-cat-1">
                <CoffeeIcon />
              </Tile>
            }
            title="Bean There"
            detail="Coffee · Wallet"
            value={<Money minor={-18000} currency="INR" />}
            onClick={() => {}}
          />
          <Row
            icon={
              <Tile className="bg-cat-9">
                <FuelIcon />
              </Tile>
            }
            title="Highway Fuels"
            detail="Fuel · Rewards Card"
            value={<Money minor={-300000} currency="INR" />}
            onClick={() => {}}
          />
        </GroupedList>
      </Case>
      <Case name="Plain rows">
        <GroupedList title="Settings">
          <Row title="Number format" value="Indian" to="/settings" />
          <Row title="Theme" value="System" to="/settings" />
          <Row title="Base currency" value="INR" />
        </GroupedList>
      </Case>
    </div>
  );
}
