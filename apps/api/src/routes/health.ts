import { Hono } from 'hono';
import type { AppEnv } from '../env';

export const healthRoute = new Hono<AppEnv>();

/** Liveness plus a trivial database round-trip. */
healthRoute.get('/', async (c) => {
  const row = await c.env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>();
  return c.json({ ok: row?.ok === 1, time: new Date().toISOString() });
});
