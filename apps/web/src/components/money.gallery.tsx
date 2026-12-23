import { Case } from '@/dev/case';
import { Money } from './money';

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
    </div>
  );
}
