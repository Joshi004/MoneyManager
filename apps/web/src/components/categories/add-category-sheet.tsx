import {
  categoryStyle,
  subCategoryNameHints,
  type Category,
  type CategoryColor,
  type CategoryIcon as CategoryIconKey,
} from '@mm/core';
import { useState } from 'react';
import { toast } from 'sonner';
import { CategoryStylePicker } from '@/components/category-style-picker';
import { FieldError } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label, NativeSelect } from '@/components/ui/input';
import { ApiError, useCreateCategory } from '@/data';
import { alsoUnderText } from '@/lib/categories-page';

type Kind = 'expense' | 'income';

/**
 * Add a category or a sub-category (UX_PLAN U15, SPEC §6.2): name, Inside, icon and colour. A
 * sub-category's name suggests the names used under other categories ("Fuel · Transport", D5);
 * the same name elsewhere says so. "Other" is refused under a category (the API's field error).
 */
export function AddCategorySheet({
  open,
  kind,
  initialParentId,
  parents,
  all,
  onClose,
}: {
  open: boolean;
  kind: Kind;
  initialParentId: string | null;
  parents: Category[];
  all: readonly Category[];
  onClose: () => void;
}) {
  const create = useCreateCategory();
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState(initialParentId ?? '');
  // Until the owner picks, the icon and colour follow the name ("Pets" → dog).
  const [pickedIcon, setPickedIcon] = useState<CategoryIconKey>();
  const [pickedColor, setPickedColor] = useState<CategoryColor>();
  const dirty = name.trim() !== '' || pickedIcon !== undefined || pickedColor !== undefined;
  const [error, setError] = useState<string>();
  const parent = parentId ? all.find((c) => c.id === parentId) : undefined;
  // What the new category would be shown with if nothing is picked (a sub-category: a keyword
  // icon, else its parent's; its parent's colour).
  const suggested = categoryStyle(
    { id: '', name, parentId: parent?.id ?? null, icon: null, color: null },
    all,
  );
  const parentColor = parent ? categoryStyle(parent, all).color : undefined;
  const hints = subCategoryNameHints(all, parent?.id ?? null, name);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Name is required');
      return;
    }
    try {
      const style = {
        ...(pickedIcon ? { icon: pickedIcon } : {}),
        ...(pickedColor && !parentId ? { color: pickedColor } : {}),
      };
      await create.mutateAsync(parentId ? { name, parentId, ...style } : { name, kind, ...style });
      toast.success(`${name.trim()} added`);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else toast.error('Could not add the category');
    }
  }

  return (
    <Dialog open={open} dirty={dirty} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {parent ? `Add sub-category to ${parent.name}` : `Add ${kind} category`}
          </DialogTitle>
          <DialogDescription>
            {parent
              ? 'Spending on it counts toward its category’s total and limit.'
              : 'A top-level category; sub-categories can go inside it.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="new-cat-name">Name</Label>
            <Input
              id="new-cat-name"
              value={name}
              maxLength={40}
              autoFocus
              aria-invalid={Boolean(error)}
              aria-describedby={hints.exact.length > 0 ? 'new-cat-also' : undefined}
              onChange={(e) => {
                setName(e.target.value);
                setError(undefined);
              }}
            />
            <FieldError>{error}</FieldError>
            {hints.matches.length > 0 ? (
              <div
                role="group"
                aria-label="Names used under other categories"
                className="flex flex-wrap gap-2 pt-1"
              >
                {hints.matches.map((h) => (
                  <Chip
                    key={`${h.parentId}-${h.name}`}
                    aria-pressed={undefined}
                    onClick={() => {
                      setName(h.name);
                      setError(undefined);
                    }}
                  >
                    {h.name} · {h.parentName}
                  </Chip>
                ))}
              </div>
            ) : null}
            {hints.exact.length > 0 ? (
              <p id="new-cat-also" className="text-subhead text-muted-foreground">
                {alsoUnderText(
                  name,
                  hints.exact.map((h) => h.parentName),
                )}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-cat-parent">Inside</Label>
            <NativeSelect
              id="new-cat-parent"
              value={parentId}
              onChange={(e) => {
                setParentId(e.target.value);
                setError(undefined);
              }}
            >
              <option value="">Nothing (top-level category)</option>
              {parents.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <CategoryStylePicker
            icon={pickedIcon ?? suggested.icon}
            onIconChange={setPickedIcon}
            color={parentColor ? undefined : (pickedColor ?? suggested.color)}
            onColorChange={parentColor ? undefined : setPickedColor}
            tileColor={parentColor ?? pickedColor ?? suggested.color}
          />
          <Button type="submit" className="w-full" disabled={create.isPending}>
            Add category
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
