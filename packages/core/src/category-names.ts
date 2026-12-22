/**
 * Sub-category name suggestions (SPEC §6.2 v0.48, D5): while a sub-category's name is typed, the
 * names already used under other categories, so the same thing is called the same everywhere.
 */
import type { Category } from './schemas';

type NamedCategory = Pick<Category, 'id' | 'name' | 'parentId' | 'archivedAt'>;

export interface NameHint {
  name: string;
  parentId: string;
  parentName: string;
}

export interface NameHints {
  /** Names starting with the text (or with a word that does), not typed in full yet. */
  matches: NameHint[];
  /** The same name under other categories ("Fuel is also under Transport"). */
  exact: { parentId: string; parentName: string }[];
}

const words = (name: string) => name.toLowerCase().split(/[^\p{L}\p{N}]+/u);

/**
 * Active sub-categories under categories other than `parentId` whose name starts with `text`,
 * or has a word that does (case-insensitive), one per name, at most `limit`; names already used
 * under `parentId` are left out. Nothing for a top-level category (`parentId` null) or no text.
 */
export function subCategoryNameHints(
  all: readonly NamedCategory[],
  parentId: string | null,
  text: string,
  limit = 4,
): NameHints {
  const typed = text.trim().toLowerCase();
  if (!parentId || !typed) return { matches: [], exact: [] };
  const byId = new Map(all.map((c) => [c.id, c]));
  const taken = new Set(
    all
      .filter((c) => c.parentId === parentId && c.archivedAt === null)
      .map((c) => c.name.toLowerCase()),
  );
  const elsewhere: (NameHint & { rank: number })[] = [];
  const exact: NameHints['exact'] = [];
  for (const c of all) {
    if (c.parentId === null || c.parentId === parentId || c.archivedAt !== null) continue;
    const parent = byId.get(c.parentId);
    if (!parent || parent.archivedAt !== null) continue;
    const lower = c.name.toLowerCase();
    if (lower === typed) {
      exact.push({ parentId: parent.id, parentName: parent.name });
      continue;
    }
    if (taken.has(lower)) continue;
    const rank = lower.startsWith(typed)
      ? 0
      : words(c.name).some((w) => w.startsWith(typed))
        ? 1
        : -1;
    if (rank >= 0)
      elsewhere.push({ name: c.name, parentId: parent.id, parentName: parent.name, rank });
  }
  elsewhere.sort(
    (a, b) =>
      a.rank - b.rank || a.name.localeCompare(b.name) || a.parentName.localeCompare(b.parentName),
  );
  const seen = new Set<string>();
  const matches: NameHint[] = [];
  for (const { rank: _rank, ...hint } of elsewhere) {
    const key = hint.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    matches.push(hint);
    if (matches.length === limit) break;
  }
  return { matches, exact };
}
