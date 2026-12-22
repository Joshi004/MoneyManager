import { ArchiveIcon, Trash2Icon } from 'lucide-react';
import { toast } from 'sonner';
import { GroupedList, Row, rowItemClass } from '@/components/ui/grouped-list';
import { Case } from '@/dev/case';
import { Money } from './money';
import { SwipeRow } from './swipe-row';

export const title = 'Swipe row';

export default function SwipeRowGallery() {
  const actions = (name: string) => [
    { label: 'Ignore', icon: <ArchiveIcon />, onAction: () => toast(`${name} ignored`) },
    {
      label: 'Delete',
      icon: <Trash2Icon />,
      destructive: true,
      onAction: () => toast(`${name} deleted`),
    },
  ];
  return (
    <>
      <Case name="Swipe left (touch) or the ⋯ menu">
        <div className="max-w-md">
          <GroupedList>
            {['Fresh Mart', 'Bean There'].map((name) => (
              <li key={name} className={rowItemClass(false)}>
                <SwipeRow label={name} actions={actions(name)}>
                  <Row
                    bare
                    title={name}
                    detail="HDFC Bank SMS"
                    value={<Money minor={-245000} currency="INR" />}
                  />
                </SwipeRow>
              </li>
            ))}
          </GroupedList>
        </div>
      </Case>
      <FullSwipe />
    </>
  );
}

function FullSwipe() {
  return (
    <Case name="Full swipe: past the button runs it (the Inbox's Ignore)">
      <div className="max-w-md">
        <GroupedList>
          <li className={rowItemClass(false)}>
            <SwipeRow
              label="Swiggy"
              fullSwipe
              actions={[
                {
                  label: 'Ignore',
                  icon: <ArchiveIcon />,
                  destructive: true,
                  onAction: () => toast('Swiggy ignored'),
                },
              ]}
            >
              <Row
                bare
                title="Swiggy"
                detail="HDFC ··4321"
                value={<Money minor={-45000} currency="INR" />}
              />
            </SwipeRow>
          </li>
        </GroupedList>
      </div>
    </Case>
  );
}
