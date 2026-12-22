import { categoryMonthAmounts, currentMonth, type Category } from '@mm/core';
import { PlusIcon } from 'lucide-react';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { BudgetLimitSheet } from '@/components/budget-limit-sheet';
import { AddCategorySheet } from '@/components/categories/add-category-sheet';
import { CategorySheet } from '@/components/categories/category-sheet';
import { ArchivedCategories, CategoryTree } from '@/components/categories/category-tree';
import { ReorderList } from '@/components/categories/reorder-list';
import { LargeTitleHeader } from '@/components/page-header';
import { ErrorState, LoadingList } from '@/components/states';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { ApiError, useBudget, useCategories, useReorderCategories } from '@/data';
import { canHaveLimit, useWhole } from '@/lib/budget-text';
import { buildCategoryTree } from '@/lib/categories';
import { categoryDetail, orderDraftOf } from '@/lib/categories-page';
import { useAnyPanelOpen } from '@/lib/overlay-open';
import { changedGroups, moveInDraft, movedMessage, type CategoryOrderDraft } from '@/lib/reorder';
import { setOrDelete, useUrlParams } from '@/lib/use-url-params';

type Kind = 'expense' | 'income';

const KINDS = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
] as const;

interface Editing {
  before: CategoryOrderDraft;
  after: CategoryOrderDraft;
  /** The category moved last, for the live region. */
  moved: string | null;
}

/**
 * Categories (UX_PLAN U15, SPEC §6.2 v0.48): Expense · Income; the tree with icons, colours and
 * this month's spending and limit; a category's sheet (name, icon, colour, limit, Archive); Add
 * with name suggestions; Edit to reorder with ↑/↓ or a drag, saved on Done. Nothing is deleted.
 */
export function CategoriesPage() {
  const categories = useCategories();
  const reorder = useReorderCategories();
  const [params, update] = useUrlParams();
  const kind: Kind = params.get('kind') === 'income' ? 'income' : 'expense';
  const [selected, setSelected] = useState<Category | null>(null);
  const [adding, setAdding] = useState<{ parentId: string | null } | null>(null);
  const [limitFor, setLimitFor] = useState<Category | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const panelOpen = useAnyPanelOpen();

  const month = currentMonth();
  // Income has no figure by category (decision 16): only the expense side loads the month.
  const budget = useBudget(month, { enabled: kind === 'expense' });
  const whole = useWhole();

  const all = useMemo(() => categories.data ?? [], [categories.data]);
  const ofKind = all.filter((c) => c.kind === kind || c.kind === 'both');
  const activeTree = buildCategoryTree(ofKind.filter((c) => c.archivedAt === null));
  const archived = ofKind.filter((c) => c.archivedAt !== null);
  const byId = useMemo(() => new Map(all.map((c) => [c.id, c])), [all]);

  const amounts = useMemo(
    () =>
      budget.spending && categories.data
        ? categoryMonthAmounts(budget.spending.byCategory, categories.data)
        : null,
    [budget.spending, categories.data],
  );
  const lineOf = useMemo(
    () => new Map((budget.budget?.lines ?? []).map((l) => [l.category.id, l])),
    [budget.budget],
  );
  const base = budget.baseCurrency;
  const detailOf = (c: Category) =>
    kind === 'income' || !amounts || !base
      ? null
      : categoryDetail(amounts.get(c.id) ?? 0, lineOf.get(c.id)?.line.limit ?? null, base, whole);

  function startEditing() {
    const draft = orderDraftOf(activeTree);
    setEditing({ before: draft, after: draft, moved: null });
  }

  async function done() {
    if (!editing) return;
    const groups = changedGroups(editing.before, editing.after);
    if (groups.length === 0) {
      setEditing(null);
      return;
    }
    try {
      for (const g of groups) {
        await reorder.mutateAsync(
          g.parentId === null
            ? { parentId: null, kind, ids: g.ids }
            : { parentId: g.parentId, ids: g.ids },
        );
      }
      toast.success('Order saved');
      setEditing(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // The categories changed meanwhile: the hook refetched them; start again from those.
        toast.error(err.message);
        setEditing(null);
      } else toast.error(err instanceof Error ? err.message : 'Could not save the order');
    }
  }

  // Esc leaves Edit mode without saving, as Cancel does (not while a panel is open over it).
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented || panelOpen || reorder.isPending) return;
    setEditing(null);
  });
  const isEditing = editing !== null;
  useEffect(() => {
    if (!isEditing) return;
    const listener = (e: KeyboardEvent) => onKey(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [isEditing]);

  const ready = !categories.isPending && !categories.isLoadingError;
  const selectedLine = selected ? lineOf.get(selected.id) : undefined;

  return (
    <div>
      <LargeTitleHeader
        title="Categories"
        back="/more"
        actions={
          editing ? (
            <>
              <Button variant="ghost" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button onClick={done} disabled={reorder.isPending}>
                Done
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={startEditing} disabled={!ready}>
                Edit
              </Button>
              <Button onClick={() => setAdding({ parentId: null })}>
                <PlusIcon /> Add
              </Button>
            </>
          )
        }
      />

      {editing ? (
        <p className="text-subhead text-muted-foreground">
          The order of {kind === 'income' ? 'income' : 'expense'} categories in Add, the pickers and
          search. Home and Budgets use it among rows that are otherwise equal.
        </p>
      ) : (
        <SegmentedControl
          aria-label="Kind"
          value={kind}
          onChange={(k) => update((p) => setOrDelete(p, 'kind', k === 'income' ? k : null))}
          options={KINDS}
          className="w-full"
        />
      )}

      <div className="mt-4 space-y-6">
        {categories.isPending ? (
          <LoadingList rows={8} />
        ) : categories.isLoadingError ? (
          <ErrorState error={categories.error} onRetry={() => categories.refetch()} />
        ) : editing ? (
          <ReorderList
            draft={editing.after}
            byId={byId}
            all={all}
            system={activeTree.filter((g) => g.parent.isSystem).map((g) => g.parent)}
            onMove={(id, move) =>
              setEditing((e) => (e ? { ...e, after: moveInDraft(e.after, id, move) } : e))
            }
            onMoved={(id) => setEditing((e) => (e ? { ...e, moved: id } : e))}
          />
        ) : (
          <>
            <CategoryTree tree={activeTree} all={all} detailOf={detailOf} onOpen={setSelected} />
            <ArchivedCategories archived={archived} all={all} onOpen={setSelected} />
          </>
        )}
      </div>
      <p aria-live="polite" className="sr-only">
        {editing?.moved
          ? movedMessage(editing.after, editing.moved, byId.get(editing.moved)?.name ?? '')
          : ''}
      </p>

      <CategorySheet
        key={selected?.id ?? 'none'}
        category={selected}
        all={all}
        limit={selectedLine?.limit ?? null}
        showLimit={
          selected !== null &&
          kind === 'expense' &&
          canHaveLimit(selected) &&
          budget.budget !== undefined &&
          base !== undefined
        }
        onClose={() => setSelected(null)}
        onAddSub={(parentId) => {
          setSelected(null);
          setAdding({ parentId });
        }}
        onEditLimit={(c) => {
          setSelected(null);
          setLimitFor(c);
        }}
      />
      <AddCategorySheet
        key={adding ? `add-${adding.parentId ?? 'top'}` : 'add-none'}
        open={adding !== null}
        kind={kind}
        initialParentId={adding?.parentId ?? null}
        parents={activeTree.map((g) => g.parent).filter((p) => !p.isSystem)}
        all={all}
        onClose={() => setAdding(null)}
      />
      {base ? (
        <BudgetLimitSheet
          key={limitFor ? `${limitFor.id}-${month}` : 'limit-none'}
          category={limitFor}
          month={month}
          limit={limitFor ? (lineOf.get(limitFor.id)?.limit ?? null) : null}
          baseCurrency={base}
          onClose={() => setLimitFor(null)}
        />
      ) : null}
    </div>
  );
}
