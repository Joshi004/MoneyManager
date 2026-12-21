import { Case } from '@/dev/case';
import { BudgetBar } from './budget-bar';

export const title = 'Budget bar';

export default function BudgetBarGallery() {
  return (
    <Case name="On track, over pace, over budget, spent">
      <div className="grid max-w-md gap-4">
        <BudgetBar
          label="Food"
          spent={820000}
          limit={1000000}
          expected={900000}
          status="ok"
          valueText="₹8,200 of ₹10,000"
        />
        <BudgetBar
          label="Shopping"
          spent={700000}
          limit={1000000}
          expected={500000}
          status="pace"
          valueText="₹7,000 of ₹10,000"
        />
        <BudgetBar
          label="Dining out"
          spent={650000}
          limit={500000}
          expected={350000}
          status="over"
          valueText="₹6,500 of ₹5,000"
        />
        <BudgetBar
          label="Rent"
          spent={4500000}
          limit={4500000}
          status="spent"
          valueText="₹45,000 of ₹45,000"
        />
      </div>
    </Case>
  );
}
