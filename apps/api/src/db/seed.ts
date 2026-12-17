/**
 * Seed data as SQL statements (one per line, idempotent via INSERT OR IGNORE).
 * Used by scripts/seed.ts (wrangler d1 execute) and by the API tests.
 */
import { DEFAULT_SETTINGS, STARTER_CATEGORIES } from '@mm/core';

const q = (value: string | null): string =>
  value === null ? 'NULL' : `'${value.replace(/'/g, "''")}'`;

/** Fixed ids for settings rows so the seed stays idempotent. */
const SETTING_IDS: Record<string, string> = {
  baseCurrency: '0194f000-0000-7000-8000-000000000301',
  digitGrouping: '0194f000-0000-7000-8000-000000000302',
};

export function seedStatements(now: string): string[] {
  const categories = STARTER_CATEGORIES.map(
    (c) =>
      `INSERT OR IGNORE INTO categories (id, name, parent_id, kind, is_system, archived_at, sort_order, created_at, updated_at, deleted_at) VALUES (${q(c.id)}, ${q(c.name)}, ${q(c.parentId)}, ${q(c.kind)}, ${c.isSystem ? 1 : 0}, NULL, ${c.sortOrder}, ${q(now)}, ${q(now)}, NULL);`,
  );
  const settings = Object.entries(DEFAULT_SETTINGS).map(
    ([key, value]) =>
      `INSERT OR IGNORE INTO settings (id, key, value, created_at, updated_at, deleted_at) VALUES (${q(SETTING_IDS[key] ?? key)}, ${q(key)}, ${q(JSON.stringify(value))}, ${q(now)}, ${q(now)}, NULL);`,
  );
  return [...categories, ...settings];
}
