/**
 * The Categories page's reorder mode (UX_PLAN U15, SPEC §6.2 v0.48): pure helpers over lists of
 * ids. The order is kept locally while editing and saved on Done, one request per changed group.
 */

/** The order being edited: the top-level categories of one kind, and each one's sub-categories. */
export interface CategoryOrderDraft {
  top: string[];
  subs: Record<string, string[]>;
}

/** One group whose order changed: `parentId` null for the top level. */
export interface ChangedGroup {
  parentId: string | null;
  ids: string[];
}

/** `ids` with `from` moved to index `to` (clamped); the same array when nothing moves. */
export function moveTo(ids: readonly string[], from: number, to: number): string[] {
  const target = Math.max(0, Math.min(ids.length - 1, to));
  if (from < 0 || from >= ids.length || from === target) return [...ids];
  const next = [...ids];
  const [id] = next.splice(from, 1);
  next.splice(target, 0, id!);
  return next;
}

/** `ids` with `id` moved by `delta` places (−1 up, +1 down), stopping at the ends. */
export function moveBy(ids: readonly string[], id: string, delta: number): string[] {
  const from = ids.indexOf(id);
  if (from === -1) return [...ids];
  return moveTo(ids, from, from + delta);
}

const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id, i) => id === b[i]);

/** The groups whose order differs between `before` and `after`: the top level first. */
export function changedGroups(
  before: CategoryOrderDraft,
  after: CategoryOrderDraft,
): ChangedGroup[] {
  const out: ChangedGroup[] = [];
  if (!same(before.top, after.top)) out.push({ parentId: null, ids: after.top });
  for (const [parentId, ids] of Object.entries(after.subs)) {
    if (!same(before.subs[parentId] ?? [], ids)) out.push({ parentId, ids });
  }
  return out;
}

/** The group a category moves in: `null` for the top level, else its parent's id. */
export function groupOf(draft: CategoryOrderDraft, id: string): string | null | undefined {
  if (draft.top.includes(id)) return null;
  for (const [parentId, ids] of Object.entries(draft.subs)) if (ids.includes(id)) return parentId;
  return undefined;
}

/** `draft` with `id` moved within its group by `delta`, or to index `to` when given. */
export function moveInDraft(
  draft: CategoryOrderDraft,
  id: string,
  move: { delta: number } | { to: number },
): CategoryOrderDraft {
  const group = groupOf(draft, id);
  if (group === undefined) return draft;
  const ids = group === null ? draft.top : draft.subs[group]!;
  const next =
    'delta' in move ? moveBy(ids, id, move.delta) : moveTo(ids, ids.indexOf(id), move.to);
  if (same(ids, next)) return draft;
  return group === null
    ? { ...draft, top: next }
    : { ...draft, subs: { ...draft.subs, [group]: next } };
}

/** "Groceries moved to position 1 of 12", for the live region after a move. */
export function movedMessage(draft: CategoryOrderDraft, id: string, name: string): string {
  const group = groupOf(draft, id);
  if (group === undefined) return '';
  const ids = group === null ? draft.top : draft.subs[group]!;
  return `${name} moved to position ${ids.indexOf(id) + 1} of ${ids.length}`;
}
