import { Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { MoneyInput } from '@/components/money-input';
import { Case } from '@/dev/case';
import { Button } from './button';
import { Confirm } from './confirm';
import { GroupedList, Row } from './grouped-list';
import { Input, Label } from './input';
import {
  PanelContent,
  PanelDescription,
  PanelHeader,
  PanelTitle,
  PanelTrigger,
  ResponsivePanel,
} from './responsive-panel';

export const title = 'Panels';

/** `?only=panels&open=<case>` opens one case on load, for `pnpm screens`. */
function useOpenCase(name: string) {
  const [params] = useSearchParams();
  return params.get('open') === name;
}

function FitCase() {
  const [amount, setAmount] = useState('');
  return (
    <ResponsivePanel defaultOpen={useOpenCase('fit')}>
      <PanelTrigger asChild>
        <Button variant="outline">Fits its content</Button>
      </PanelTrigger>
      <PanelContent>
        <PanelHeader>
          <PanelTitle>Update value</PanelTitle>
          <PanelDescription>
            A sheet as tall as its content; drag it down to close.
          </PanelDescription>
        </PanelHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="p-balance">Balance</Label>
          <MoneyInput id="p-balance" currency="INR" value={amount} onValueChange={setAmount} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="p-note">Reason</Label>
          <Input id="p-note" placeholder="Interest credited" />
        </div>
        <Button>Save</Button>
      </PanelContent>
    </ResponsivePanel>
  );
}

const MERCHANTS = Array.from({ length: 24 }, (_, i) => `Merchant ${i + 1}`);

function DetentsCase() {
  return (
    <ResponsivePanel detents="medium-large" defaultOpen={useOpenCase('detents')}>
      <PanelTrigger asChild>
        <Button variant="outline">Medium and large</Button>
      </PanelTrigger>
      <PanelContent>
        <PanelHeader>
          <PanelTitle>Pick a merchant</PanelTitle>
          <PanelDescription>Opens at half height; drag up for more.</PanelDescription>
        </PanelHeader>
        <GroupedList>
          {MERCHANTS.map((m) => (
            <Row key={m} title={m} detail="Groceries" onClick={() => {}} />
          ))}
        </GroupedList>
      </PanelContent>
    </ResponsivePanel>
  );
}

function SideCase() {
  return (
    <ResponsivePanel desktop="side" defaultOpen={useOpenCase('side')}>
      <PanelTrigger asChild>
        <Button variant="outline">Side panel on the desktop</Button>
      </PanelTrigger>
      <PanelContent>
        <PanelHeader>
          <PanelTitle>Edit account</PanelTitle>
          <PanelDescription>At 1024 px and wider this opens at the right.</PanelDescription>
        </PanelHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="p-name">Name</Label>
          <Input id="p-name" defaultValue="Everyday Savings" />
        </div>
        <Button>Save</Button>
      </PanelContent>
    </ResponsivePanel>
  );
}

function DirtyCase() {
  const initial = useOpenCase('dirty');
  const [name, setName] = useState(initial ? 'Fresh Mart' : '');
  return (
    <ResponsivePanel dirty={name.trim() !== ''} defaultOpen={initial}>
      <PanelTrigger asChild>
        <Button variant="outline">Unsaved changes</Button>
      </PanelTrigger>
      <PanelContent>
        <PanelHeader>
          <PanelTitle>Add merchant</PanelTitle>
          <PanelDescription>Type a name, then close: it asks first.</PanelDescription>
        </PanelHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="p-merchant">Name</Label>
          <Input id="p-merchant" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <Button>Add</Button>
      </PanelContent>
    </ResponsivePanel>
  );
}

function NestedConfirmCase() {
  const initial = useOpenCase('confirm');
  const [confirm, setConfirm] = useState(initial);
  return (
    <ResponsivePanel defaultOpen={initial}>
      <PanelTrigger asChild>
        <Button variant="outline">Confirm inside a panel</Button>
      </PanelTrigger>
      <PanelContent>
        <PanelHeader>
          <PanelTitle>Rewards Card</PanelTitle>
          <PanelDescription>A confirm opens over the panel without closing it.</PanelDescription>
        </PanelHeader>
        <Button variant="destructive" onClick={() => setConfirm(true)}>
          <Trash2Icon /> Close account…
        </Button>
        <Confirm
          open={confirm}
          onOpenChange={setConfirm}
          title="Close Rewards Card?"
          description="It's hidden from Add; its history stays."
          confirmLabel="Close account"
          destructive
          onConfirm={() => setConfirm(false)}
        />
      </PanelContent>
    </ResponsivePanel>
  );
}

export default function PanelsGallery() {
  return (
    <Case name="Sheet on phones, dialog from 640 px; Back closes">
      <div className="flex flex-wrap gap-2">
        <FitCase />
        <DetentsCase />
        <SideCase />
        <DirtyCase />
        <NestedConfirmCase />
      </div>
    </Case>
  );
}
