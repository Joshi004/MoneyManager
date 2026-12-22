import { ReportQuerySchema } from '@mm/core';
import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { getDb } from '../lib/db';
import { report } from '../lib/reports';
import { readSettings } from '../lib/settings';
import { validate } from '../lib/validator';

export const reportsRoute = new Hono<AppEnv>();

/** GET /api/reports?from&to&accountId&categoryId&labelId&currency&withBalance (SPEC §6.9). */
reportsRoute.get('/', validate('query', ReportQuerySchema), async (c) => {
  const query = c.req.valid('query');
  const db = getDb(c.env.DB);
  const { baseCurrency } = await readSettings(db);
  return c.json(await report(c.env.DB, db, c.env, query, baseCurrency));
});
