import type { Label as LabelItem } from '@mm/core';
import { PlusIcon, XIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useCreateLabel, useLabels } from '@/data';
import { cn } from '@/lib/utils';

/**
 * Labels on a transaction (SPEC §6.2): tap a label to add or remove it, or type a new one.
 * Chips are 44 px tall (R21). Matching is case-insensitive, so typing an existing name picks it.
 */
export function LabelPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: readonly string[];
  onChange: (labelIds: string[]) => void;
  disabled?: boolean;
}) {
  const labels = useLabels();
  const create = useCreateLabel();
  const [text, setText] = useState('');
  const all = labels.data ?? [];
  const selected = value
    .map((id) => all.find((l) => l.id === id))
    .filter((l): l is LabelItem => Boolean(l));
  const term = text.trim().toLowerCase();
  const others = all.filter(
    (l) => !value.includes(l.id) && (!term || l.name.toLowerCase().includes(term)),
  );
  const exact = all.find((l) => l.name.toLowerCase() === term);

  async function add() {
    const name = text.trim();
    if (!name) return;
    if (exact) {
      if (!value.includes(exact.id)) onChange([...value, exact.id]);
      setText('');
      return;
    }
    try {
      const label = await create.mutateAsync({ name });
      onChange([...value, label.id]);
      setText('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not add the label');
    }
  }

  return (
    <fieldset className="space-y-2" disabled={disabled} aria-label="Labels">
      <legend className="mb-1.5 text-sm font-medium">
        Labels <span className="font-normal text-muted-foreground">(optional)</span>
      </legend>
      {selected.length > 0 ? (
        <div className="flex flex-wrap gap-2" data-testid="selected-labels">
          {selected.map((l) => (
            <LabelChip
              key={l.id}
              selected
              aria-label={`Remove label ${l.name}`}
              onClick={() => onChange(value.filter((id) => id !== l.id))}
            >
              {l.name} <XIcon className="size-4" />
            </LabelChip>
          ))}
        </div>
      ) : null}
      <div className="flex gap-2">
        <Input
          aria-label="Add a label"
          placeholder="Trip or event, e.g. Goa trip"
          autoComplete="off"
          maxLength={60}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void add();
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          className="h-11 shrink-0"
          disabled={!term || create.isPending}
          onClick={() => void add()}
        >
          <PlusIcon /> {exact ? 'Add' : 'New'}
        </Button>
      </div>
      {others.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {others.slice(0, 12).map((l) => (
            <LabelChip
              key={l.id}
              onClick={() => {
                onChange([...value, l.id]);
                setText('');
              }}
            >
              {l.name}
            </LabelChip>
          ))}
        </div>
      ) : null}
    </fieldset>
  );
}

function LabelChip({
  selected = false,
  className,
  ...props
}: React.ComponentProps<'button'> & { selected?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        'inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border bg-card px-4 text-sm hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50',
        selected && 'border-primary bg-primary text-primary-foreground hover:bg-primary/90',
        className,
      )}
      {...props}
    />
  );
}
