import { DEFAULT_SETTINGS, SettingsSchema, type Settings } from '@mm/core';
import { isNull } from 'drizzle-orm';
import { settings } from '../db/schema';
import type { Db } from './db';

/** Stored settings merged over the defaults. Unknown keys are dropped; invalid values fall back. */
export async function readSettings(db: Db): Promise<Settings> {
  const rows = await db.select().from(settings).where(isNull(settings.deletedAt));
  const stored: Record<string, unknown> = {};
  for (const row of rows) {
    try {
      stored[row.key] = JSON.parse(row.value);
    } catch {
      // Ignore a corrupt value and fall back to the default.
    }
  }
  const merged = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const candidate = SettingsSchema.shape[key].safeParse(stored[key]);
    if (candidate.success) (merged as Record<string, unknown>)[key] = candidate.data;
  }
  return merged;
}
