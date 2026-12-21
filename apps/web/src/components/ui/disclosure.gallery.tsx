import { Case } from '@/dev/case';
import { Disclosure } from './disclosure';

export const title = 'Disclosure';

export default function DisclosureGallery() {
  return (
    <div className="grid max-w-md gap-3">
      <Case name="Closed and open">
        <div className="grid gap-3">
          <Disclosure title="More details" summary="Cards, holder names, notes">
            <p className="text-sm text-muted-foreground">Fields that are rarely changed.</p>
          </Disclosure>
          <Disclosure title="Closed accounts" summary="2 accounts" defaultOpen>
            <p className="text-sm text-muted-foreground">Old Wallet · Travel Card</p>
          </Disclosure>
        </div>
      </Case>
    </div>
  );
}
