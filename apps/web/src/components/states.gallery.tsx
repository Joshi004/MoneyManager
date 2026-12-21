import { InboxIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Case } from '@/dev/case';
import { CardSkeleton, EmptyState, LoadingList } from './states';

export const title = 'States';

export default function StatesGallery() {
  return (
    <div className="grid max-w-md gap-2">
      <Case name="Empty state">
        <EmptyState
          icon={<InboxIcon className="size-6" />}
          title="Nothing to review"
          action={<Button variant="outline">Paste messages</Button>}
        >
          New bank messages show up here.
        </EmptyState>
      </Case>
      <Case name="Row and card skeletons">
        <div className="grid gap-3">
          <CardSkeleton />
          <LoadingList rows={3} />
        </div>
      </Case>
    </div>
  );
}
