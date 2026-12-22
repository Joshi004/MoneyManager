import type { Category } from '@mm/core';
import { ArrowDownIcon, ArrowUpIcon, GripVerticalIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { CategoryIcon } from '@/components/category-icon';
import { Button } from '@/components/ui/button';
import { GroupedList, Row, rowItemClass } from '@/components/ui/grouped-list';
import type { CategoryOrderDraft } from '@/lib/reorder';
import { REORDER_GROUP_ATTR, REORDER_ID_ATTR, useDragReorder } from '@/lib/use-drag-reorder';
import { cn } from '@/lib/utils';
import { SUB_ROW } from './category-tree';

/** A sub-category's separator, also above the first one (it sits in its parent's item). */
const SUB_SEPARATOR =
  "relative before:absolute before:top-0 before:right-0 before:left-22 before:border-t before:border-border before:content-[''] pointer-fine:before:left-19";

/** The top level's group key for a drag (sub-categories use their parent's id). */
const TOP = 'top';

/**
 * The Categories page in Edit mode (UX_PLAN U15, SPEC §6.2 v0.48): every movable row has ↑ and ↓
 * (the keyboard and screen-reader path) and a grip to drag; a top-level category moves with its
 * sub-categories, a sub-category within its parent. System categories are listed last, without
 * controls. The order lives in the page until Done.
 */
export function ReorderList({
  draft,
  byId,
  all,
  system,
  onMove,
  onMoved,
}: {
  draft: CategoryOrderDraft;
  byId: ReadonlyMap<string, Category>;
  all: readonly Category[];
  system: readonly Category[];
  /** Move `id` within its group, by a step or to an index. */
  onMove: (id: string, move: { delta: number } | { to: number }) => void;
  /** A move finished (a button press or the end of a drag): announce it. */
  onMoved: (id: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  // After ↑ or ↓, keep focus on the moved row's button (React may move its element, which drops
  // focus), or on the other one once it reaches an end.
  const refocus = useRef<{ id: string; dir: 'up' | 'down' } | null>(null);
  useEffect(() => {
    const target = refocus.current;
    if (!target) return;
    refocus.current = null;
    const find = (dir: string) =>
      container.current?.querySelector<HTMLButtonElement>(
        `[data-move="${CSS.escape(`${target.id}:${dir}`)}"]`,
      );
    const button = find(target.dir);
    if (button && !button.disabled) button.focus();
    else find(target.dir === 'up' ? 'down' : 'up')?.focus();
  });
  const { dragging, handleProps } = useDragReorder({
    container,
    onMove: (id, to) => onMove(id, { to }),
    onEnd: onMoved,
  });

  const item = (id: string, group: string, index: number, count: number, sub: boolean) => {
    const category = byId.get(id);
    if (!category) return null;
    const children = sub ? [] : (draft.subs[id] ?? []);
    return (
      <li
        key={id}
        {...{ [REORDER_GROUP_ATTR]: group, [REORDER_ID_ATTR]: id }}
        data-dragging={dragging === id || undefined}
        className={cn(
          sub ? SUB_SEPARATOR : rowItemClass(true),
          'bg-card data-dragging:relative data-dragging:z-10 data-dragging:shadow-panel',
        )}
      >
        <div
          className={cn(
            'flex min-h-11 items-center gap-1 py-1 pr-2 pl-4 pointer-fine:min-h-9 pointer-fine:pl-3',
            sub && SUB_ROW,
            dragging === id && 'bg-accent',
          )}
        >
          <span className="mr-2 flex size-8 shrink-0 items-center justify-center pointer-fine:size-7">
            <CategoryIcon category={category} all={all} size={sub ? 24 : 32} />
          </span>
          <span className="min-w-0 flex-1 truncate text-body">{category.name}</span>
          <Button
            variant="ghost"
            size="icon"
            className="pointer-fine:size-8"
            aria-label={`Move ${category.name} up`}
            data-move={`${id}:up`}
            disabled={index === 0}
            onClick={() => {
              refocus.current = { id, dir: 'up' };
              onMove(id, { delta: -1 });
              onMoved(id);
            }}
          >
            <ArrowUpIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="pointer-fine:size-8"
            aria-label={`Move ${category.name} down`}
            data-move={`${id}:down`}
            disabled={index === count - 1}
            onClick={() => {
              refocus.current = { id, dir: 'down' };
              onMove(id, { delta: 1 });
              onMoved(id);
            }}
          >
            <ArrowDownIcon />
          </Button>
          <span
            aria-hidden
            data-testid="reorder-handle"
            {...handleProps(id, group)}
            className="flex size-11 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground active:cursor-grabbing pointer-fine:size-8"
          >
            <GripVerticalIcon className="size-5" />
          </span>
        </div>
        {children.length > 0 ? (
          <ul role="list">{children.map((c, i) => item(c, id, i, children.length, true))}</ul>
        ) : null}
      </li>
    );
  };

  return (
    <div ref={container} className="space-y-6">
      <GroupedList
        aria-label="Reorder categories"
        footer="Use ↑ and ↓, or drag ⋮⋮. A category moves with its sub-categories."
      >
        {draft.top.map((id, i) => item(id, TOP, i, draft.top.length, false))}
      </GroupedList>
      {system.length > 0 ? (
        <GroupedList title="System" footer="System categories stay at the end.">
          {system.map((c) => (
            <Row
              key={c.id}
              icon={<CategoryIcon category={c} all={all} size={32} />}
              title={c.name}
            />
          ))}
        </GroupedList>
      ) : null}
    </div>
  );
}
