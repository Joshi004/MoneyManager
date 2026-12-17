import { SettingsUpdateSchema, newId, nowIso } from '@mm/core';
import { Hono } from 'hono';
import { settings } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb } from '../lib/db';
import { readSettings } from '../lib/settings';
import { validate } from '../lib/validator';

export const settingsRoute = new Hono<AppEnv>();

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
