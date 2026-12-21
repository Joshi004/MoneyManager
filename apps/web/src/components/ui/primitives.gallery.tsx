import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Case } from '@/dev/case';
import { Button } from './button';
import { Confirm } from './confirm';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './dialog';
import { Input, Label, NativeSelect, Textarea } from './input';
import { Badge, Card, Skeleton } from './misc';

export const title = 'Primitives';

const VARIANTS = ['default', 'secondary', 'outline', 'ghost', 'destructive', 'link'] as const;

export default function PrimitivesGallery() {
  const [confirm, setConfirm] = useState(false);
  return (
    <>
      <Case name="Button variants">
        <div className="flex flex-wrap gap-2">
          {VARIANTS.map((v) => (
            <Button key={v} variant={v}>
              {v}
            </Button>
          ))}
        </div>
      </Case>
      <Case name="Button sizes">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm">Small</Button>
          <Button>Default</Button>
          <Button size="lg">Large</Button>
          <Button size="icon" aria-label="Add">
            <PlusIcon />
          </Button>
          <Button disabled>Disabled</Button>
        </div>
      </Case>
      <Case name="Fields">
        <Card className="grid max-w-md gap-3 p-4">
          <div className="grid gap-1.5">
            <Label htmlFor="g-name">Name</Label>
            <Input id="g-name" placeholder="HDFC Savings" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="g-type">Type</Label>
            <NativeSelect id="g-type" defaultValue="bank">
              <option value="bank">Bank</option>
              <option value="credit_card">Credit card</option>
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="g-invalid">Opening balance</Label>
            <Input id="g-invalid" aria-invalid defaultValue="12,34,567.x" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="g-note">Note</Label>
            <Textarea id="g-note" />
          </div>
        </Card>
      </Case>
      <Case name="Card, badges, skeleton">
        <Card className="flex max-w-md flex-col gap-3 p-4">
          <div className="flex flex-wrap gap-2">
            <Badge>Imported</Badge>
            <Badge className="bg-warning/15 text-warning">Not your account</Badge>
            <Badge className="bg-income/15 text-income-strong">Locked</Badge>
          </div>
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </Card>
      </Case>
      <Case name="Dialog and confirm">
        <div className="flex flex-wrap gap-2">
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline">Open dialog</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add account</DialogTitle>
                <DialogDescription>A bank account, card, wallet or cash.</DialogDescription>
              </DialogHeader>
              <Input aria-label="Name" placeholder="Name" />
              <Button>Add account</Button>
            </DialogContent>
          </Dialog>
          <Button variant="destructive" onClick={() => setConfirm(true)}>
            <Trash2Icon /> Delete…
          </Button>
          <Confirm
            open={confirm}
            onOpenChange={setConfirm}
            title="Delete this transaction?"
            description="It can't be undone."
            confirmLabel="Delete"
            destructive
            onConfirm={() => setConfirm(false)}
          />
        </div>
      </Case>
      <Case name="Toasts">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => toast.success('Saved')}>
            Success
          </Button>
          <Button variant="outline" onClick={() => toast.error('Could not save')}>
            Error
          </Button>
          <Button
            variant="outline"
            onClick={() => toast('Ignored', { action: { label: 'Undo', onClick: () => {} } })}
          >
            With Undo
          </Button>
        </div>
      </Case>
    </>
  );
}
