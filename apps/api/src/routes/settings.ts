import {
  DEFAULT_SETTINGS,
  SettingsSchema,
  SettingsUpdateSchema,
  newId,
  nowIso,
  type Settings,
} from '@mm/core';
import { isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import { settings } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb, type Db } from '../lib/db';
import { validate } from '../lib/validator';

export const settingsRoute = new Hono<AppEnv>();

async function readSettings(db: Db): Promise<Settings> {
  const rows = await db.select().from(settings).where(isNull(settings.deletedAt));
  const stored: Record<string, unknown> = {};
  for (const row of rows) {
    try {
      stored[row.key] = JSON.parse(row.value);
    } catch {
      // Ignore a corrupt value and fall back to the default.
    }
  }
  // Unknown keys are dropped; invalid values fall back to defaults.
  const merged = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const candidate = SettingsSchema.shape[key].safeParse(stored[key]);
    if (candidate.success) (merged as Record<string, unknown>)[key] = candidate.data;
  }
  return merged;
}

settingsRoute.get('/', async (c) => c.json(await readSettings(getDb(c.env.DB))));

settingsRoute.patch('/', validate('json', SettingsUpdateSchema), async (c) => {
  const input = c.req.valid('json');
  const db = getDb(c.env.DB);
  const now = nowIso();
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    await db
      .insert(settings)
      .values({
        id: newId(),
        key,
        value: JSON.stringify(value),
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: JSON.stringify(value), updatedAt: now, deletedAt: null },
      });
  }
  return c.json(await readSettings(db));
});
