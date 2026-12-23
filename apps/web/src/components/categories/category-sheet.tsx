import {
  categoryStyle,
  currentMonth,
  suggestCategoryStyle,
  type Category,
  type CategoryColor,
  type CategoryIcon as CategoryIconKey,
  type CategoryLimit,
  type CategoryUpdate,
} from '@mm/core';
import { PlusIcon, TargetIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { CategoryStylePicker } from '@/components/category-style-picker';
import { FieldError } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { GroupedList, Row } from '@/components/ui/grouped-list';
import { Input, Label } from '@/components/ui/input';
import { ApiError, useUpdateCategory } from '@/data';
import { useWhole } from '@/lib/budget-text';
import { limitValueText } from '@/lib/categories-page';
import { useDirty } from '@/lib/use-dirty';

/**
 * A category's sheet (UX_PLAN U15, SPEC §6.2): name, icon and colour, its monthly limit (opens
 * U5's editor) for a category that can have one, Add sub-category, Archive or Restore. A side
 * panel on the desktop, beside the list; a sheet on the phone. Open it with a `key` per category.
 */
export function CategorySheet({
  category,
  all,
  limit,
  showLimit,
  onClose,
  onAddSub,
  onEditLimit,
}: {
  category: Category | null;
  all: Category[];
  /** The limit in effect this month, or null without one. */
  limit: CategoryLimit | null;
  /** The category can have a limit and the month's limits have loaded. */
  showLimit: boolean;
  onClose: () => void;
  onAddSub: (parentId: string) => void;
  onEditLimit: (category: Category) => void;
}) {
  const update = useUpdateCategory();
  const whole = useWhole();
  const [name, setName] = useState(category?.name ?? '');
  // What the category is shown with now: its own icon and colour, or the suggested ones.
  const [initial] = useState(() =>
    category ? categoryStyle(category, all) : suggestCategoryStyle(''),
  );
  const [icon, setIcon] = useState<CategoryIconKey>(initial.icon);
  const [color, setColor] = useState<CategoryColor>(initial.color);
  const [error, setError] = useState<string>();
  const [confirmArchive, setConfirmArchive] = useState(false);
  // Monthly limit and Add sub-category leave this sheet: with unsaved changes, ask first (U16).
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const dirty = useDirty({ name, icon, color });
  const parent = category?.parentId ? all.find((c) => c.id === category.parentId) : undefined;
  const isSub = category?.parentId != null;
  const changes: CategoryUpdate = {
    ...(category && !category.isSystem && name.trim() !== category.name ? { name } : {}),
    ...(icon !== initial.icon ? { icon } : {}),
    // A sub-category shares its parent's colour (SPEC §6.2, v0.32).
    ...(!isSub && color !== initial.color ? { color } : {}),
  };
  const hasChanges = Object.keys(changes).length > 0;
  const leave = (go: () => void) => (hasChanges ? setLeaving(() => go) : go());
  const childCount = category
    ? all.filter((c) => c.parentId === category.id && !c.archivedAt).length
    : 0;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!category || !hasChanges) return;
    if (!category.isSystem && !name.trim()) {
      setError('Name is required');
      return;
    }
    try {
      await update.mutateAsync({ id: category.id, ...changes });
      toast.success('Saved');
      onClose();
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else toast.error('Could not save');
    }
  }

  async function setArchived(archived: boolean) {
    if (!category) return;
    try {
      await update.mutateAsync({ id: category.id, archived });
      toast.success(archived ? `${category.name} archived` : `${category.name} restored`);
      setConfirmArchive(false);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update');
    }
  }

  return (
    <Dialog
      open={category !== null}
      dirty={dirty}
      desktop="side"
      onOpenChange={(o) => !o && onClose()}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{category?.name}</DialogTitle>
          <DialogDescription>
            {category?.isSystem
              ? 'A system category used by the app. It can’t be renamed or archived; its icon and colour can change.'
              : parent
                ? `Sub-category of ${parent.name}`
                : category?.kind === 'income'
                  ? 'Income category'
                  : 'Expense category'}
          </DialogDescription>
        </DialogHeader>
        {category ? (
          <form onSubmit={save} className="space-y-4" noValidate>
            {showLimit && !category.archivedAt ? (
              <GroupedList>
                <Row
                  icon={<TargetIcon className="size-5 text-muted-foreground" />}
                  title="Monthly limit"
                  value={
                    <span className="text-muted-foreground">
                      {limitValueText(limit, currentMonth(), whole)}
                    </span>
                  }
                  onClick={() => leave(() => onEditLimit(category))}
                />
              </GroupedList>
            ) : null}
            {category.isSystem ? null : (
              <div className="space-y-1.5">
                <Label htmlFor="cat-name">Name</Label>
                <Input
                  id="cat-name"
                  value={name}
                  maxLength={40}
                  aria-invalid={Boolean(error)}
                  onChange={(e) => {
                    setName(e.target.value);
                    setError(undefined);
                  }}
                />
                <FieldError>{error}</FieldError>
              </div>
            )}
            <CategoryStylePicker
              icon={icon}
              onIconChange={setIcon}
              color={isSub ? undefined : color}
              onColorChange={isSub ? undefined : setColor}
              tileColor={isSub ? initial.color : color}
            />
            {isSub && parent ? (
              <p className="text-sm text-muted-foreground">Uses the colour of {parent.name}.</p>
            ) : null}
            {category.isSystem ? <FieldError>{error}</FieldError> : null}
            <Button type="submit" className="w-full" disabled={update.isPending || !hasChanges}>
              Save
            </Button>
            {category.isSystem ? null : category.archivedAt ? (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => setArchived(false)}
              >
                Restore from archive
              </Button>
            ) : (
              <>
                {category.parentId === null ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={() => leave(() => onAddSub(category.id))}
                  >
                    <PlusIcon /> Add sub-category
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => setConfirmArchive(true)}
                >
                  Archive
                </Button>
              </>
            )}
          </form>
        ) : null}
        <Confirm
          open={confirmArchive}
          onOpenChange={setConfirmArchive}
          title={`Archive ${category?.name ?? ''}?`}
          description={
            <>
              It won’t be offered for new transactions
              {childCount > 0 ? `, and neither will its ${childCount} sub-categories` : ''}. Past
              transactions keep it, and you can restore it later.
            </>
          }
          confirmLabel="Archive"
          pending={update.isPending}
          onConfirm={() => setArchived(true)}
        />
        <Confirm
          open={leaving !== null}
          onOpenChange={(o) => !o && setLeaving(null)}
          title="Discard changes?"
          description="The name, icon or colour you changed here isn’t saved yet."
          confirmLabel="Discard"
          cancelLabel="Keep editing"
          destructive
          onConfirm={() => {
            const go = leaving;
            setLeaving(null);
            go?.();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
