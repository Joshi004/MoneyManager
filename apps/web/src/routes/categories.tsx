import {
  categoryStyle,
  suggestCategoryStyle,
  type Category,
  type CategoryColor,
  type CategoryIcon as CategoryIconKey,
  type CategoryUpdate,
} from '@mm/core';
import { ChevronDownIcon, ChevronRightIcon, PlusIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CategoryIcon } from '@/components/category-icon';
import { CategoryStylePicker } from '@/components/category-style-picker';
import { LargeTitleHeader } from '@/components/page-header';
import { ErrorState, FieldError, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Confirm } from '@/components/ui/confirm';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label, NativeSelect } from '@/components/ui/input';
import { Badge, Card } from '@/components/ui/misc';
import { ApiError, useCategories, useCreateCategory, useUpdateCategory } from '@/data';
import { buildCategoryTree } from '@/lib/categories';
import { useDirty } from '@/lib/use-dirty';
import { setOrDelete, useUrlParams } from '@/lib/use-url-params';
import { cn } from '@/lib/utils';

type Kind = 'expense' | 'income';

/**
 * Add, rename, restyle (icon and colour, U3.5) and archive categories (PLAN 1.23). Nothing is
 * ever deleted.
 */
export function CategoriesPage() {
  const categories = useCategories();
  const [params, update] = useUrlParams();
  const kind: Kind = params.get('kind') === 'income' ? 'income' : 'expense';
  const [selected, setSelected] = useState<Category | null>(null);
  const [adding, setAdding] = useState<{ parentId: string | null } | null>(null);

  const all = useMemo(() => categories.data ?? [], [categories.data]);
  const ofKind = all.filter((c) => c.kind === kind || c.kind === 'both');
  const activeTree = buildCategoryTree(ofKind.filter((c) => c.archivedAt === null));
  const archived = ofKind.filter((c) => c.archivedAt !== null);

  const row = (c: Category, indent = false) => (
    <button
      key={c.id}
      type="button"
      onClick={() => setSelected(c)}
      className={cn(
        'flex min-h-12 w-full cursor-pointer items-center gap-3 px-4 py-2 text-left hover:bg-accent/60',
        indent && 'pl-10 text-sm',
      )}
    >
      <CategoryIcon category={c} all={all} size={indent ? 24 : 32} />
      <span className="flex-1 truncate">{c.name}</span>
      {c.isSystem ? <Badge>System</Badge> : null}
      <ChevronRightIcon className="size-4 text-muted-foreground" />
    </button>
  );

  return (
    <div>
      <LargeTitleHeader
        title="Categories"
        back="/more"
        actions={
          <Button onClick={() => setAdding({ parentId: null })}>
            <PlusIcon /> Add
          </Button>
        }
      />
      <div
        role="radiogroup"
        aria-label="Kind"
        className="grid grid-cols-2 gap-1 rounded-xl bg-secondary p-1"
      >
        {(['expense', 'income'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => update((p) => setOrDelete(p, 'kind', k === 'income' ? k : null))}
            className={cn(
              'h-10 cursor-pointer rounded-lg text-sm font-medium text-muted-foreground',
              kind === k && 'bg-card text-foreground shadow-sm',
            )}
          >
            {k === 'expense' ? 'Expense' : 'Income'}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {categories.isPending ? (
          <LoadingList rows={8} />
        ) : categories.isLoadingError ? (
          <ErrorState error={categories.error} onRetry={() => categories.refetch()} />
        ) : (
          <>
            <Card className="divide-y">
              {activeTree.map(({ parent, children }) => (
                <div key={parent.id} className="divide-y">
                  {row(parent)}
                  {children.map((c) => row(c, true))}
                </div>
              ))}
            </Card>
            {archived.length > 0 ? (
              <details className="group mt-6">
                <summary className="flex h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
                  <ChevronDownIcon className="size-4 transition-transform group-open:rotate-180" />
                  Archived ({archived.length})
                </summary>
                <Card className="mt-2 divide-y opacity-80">{archived.map((c) => row(c))}</Card>
              </details>
            ) : null}
          </>
        )}
      </div>

      <CategoryDialog
        key={selected?.id ?? 'none'}
        category={selected}
        all={all}
        onClose={() => setSelected(null)}
        onAddSub={(parentId) => {
          setSelected(null);
          setAdding({ parentId });
        }}
      />
      <AddCategoryDialog
        key={adding ? `add-${adding.parentId ?? 'top'}` : 'add-none'}
        open={adding !== null}
        kind={kind}
        initialParentId={adding?.parentId ?? null}
        parents={activeTree.map((g) => g.parent).filter((p) => !p.isSystem)}
        all={all}
        onClose={() => setAdding(null)}
      />
    </div>
  );
}

function CategoryDialog({
  category,
  all,
  onClose,
  onAddSub,
}: {
  category: Category | null;
  all: Category[];
  onClose: () => void;
  onAddSub: (parentId: string) => void;
}) {
  const update = useUpdateCategory();
  const [name, setName] = useState(category?.name ?? '');
  // What the category is shown with now: its own icon and colour, or the suggested ones.
  const [initial] = useState(() =>
    category ? categoryStyle(category, all) : suggestCategoryStyle(''),
  );
  const [icon, setIcon] = useState<CategoryIconKey>(initial.icon);
  const [color, setColor] = useState<CategoryColor>(initial.color);
  const [error, setError] = useState<string>();
  const [confirmArchive, setConfirmArchive] = useState(false);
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
    <Dialog open={category !== null} dirty={dirty} onOpenChange={(o) => !o && onClose()}>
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
                    onClick={() => onAddSub(category.id)}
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
      </DialogContent>
    </Dialog>
  );
}

function AddCategoryDialog({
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
          <DialogTitle>Add {kind} category</DialogTitle>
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
              onChange={(e) => {
                setName(e.target.value);
                setError(undefined);
              }}
            />
            <FieldError>{error}</FieldError>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-cat-parent">Inside</Label>
            <NativeSelect
              id="new-cat-parent"
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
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
