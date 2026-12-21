import { Case } from '@/dev/case';
import { Money } from './money';
import { StatTile } from './stat-tile';

export const title = 'Money';

export default function MoneyGallery() {
  return (
    <div className="flex flex-col gap-2">
      <Case name="Kinds (R22)">
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-body">
          <Money minor={9000000} currency="INR" kind="income" signed />
          <Money minor={-245050} currency="INR" kind="expense" />
          <Money minor={500000} currency="INR" kind="transfer" />
          <Money minor={150000} currency="AED" />
        </div>
      </Case>
      <Case name="Exact, whole, compact; a long amount steps down">
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-title">
          <Money minor={123456789} currency="INR" />
          <Money minor={123456789} currency="INR" format="whole" />
          <Money minor={123456789} currency="INR" format="compact" />
          <Money minor={-123456789012} currency="INR" />
        </div>
      </Case>
      <Case name="Stat tiles">
        <div className="grid max-w-xl grid-cols-2 gap-3">
          <StatTile
            label="Spent in December"
            value={<Money minor={4820000} currency="INR" format="whole" />}
            delta="+₹4,200 vs Nov"
            direction="up"
            tone="bad"
          />
          <StatTile
            label="Income"
            value={<Money minor={9000000} currency="INR" format="whole" kind="income" />}
            delta="Same as Nov"
          />
        </div>
      </Case>
    </div>
  );
}
