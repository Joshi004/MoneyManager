import {
  EXPORT_PAGE_MAX,
  EXPORT_TABLES,
  ExportQuerySchema,
  notFound,
  type ExportPage,
  type ExportTable,
} from '@mm/core';
import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { validate } from '../lib/validator';

export const exportRoute = new Hono<AppEnv>();

/**
 * GET /api/export/:table?after=&limit= (SPEC §6.10): one page of an allowlisted table for the
 * in-app backup, soft-deleted rows included, ordered by id. Unknown tables answer 404.
 */
const isExportTable = (t: string): t is ExportTable =>
  (EXPORT_TABLES as readonly string[]).includes(t);

exportRoute.get('/:table', validate('query', ExportQuerySchema), async (c) => {
  const table = c.req.param('table');
  if (!isExportTable(table)) throw notFound('No such table to export');
  const { after = '', limit = EXPORT_PAGE_MAX } = c.req.valid('query');
  // `table` is one of EXPORT_TABLES (validated), so it's safe to put in the statement.
  type Cell = string | number | null;
  const result = (await c.env.DB.prepare(
    `SELECT * FROM "${table}" WHERE id > ?1 ORDER BY id LIMIT ?2`,
  )
    .bind(after, limit)
    .raw({ columnNames: true })) as unknown as [string[], ...Cell[][]];
  const [columns = [], ...rows] = result;
  const idIndex = columns.indexOf('id');
  const last = rows.at(-1);
  const body: ExportPage = {
    table,
    columns,
    rows,
    next: rows.length === limit && last ? String(last[idIndex]) : null,
  };
  return c.json(body);
});
