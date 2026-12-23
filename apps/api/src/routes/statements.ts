/**
 * Statement import (SPEC §6.8, v0.54; Phase 11d). The file is read and matched in the browser;
 * only the rows the owner adds or links arrive here (src/lib/statements.ts).
 *
 * - GET  /            the last 20 imports not undone, newest first
 * - GET  /lines       the rows of a period handled by earlier imports
 * - POST /import      record up to 25 rows, all or nothing; sent again it writes nothing (200)
 * - POST /:id/undo    delete what the import added and forget its rows
 */
import {
  STATEMENT_RECENT,
  STATEMENT_ROWS_MAX,
  StatementImportPostSchema,
  StatementLinesQuerySchema,
  StatementsQuerySchema,
  type StatementLineStatus,
  type StatementLinesResponse,
  type StatementsResponse,
} from '@mm/core';
import { and, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { statementImports, statementLines, transactions } from '../db/schema';
import type { AppEnv } from '../env';
import { getDb } from '../lib/db';
import { importStatementRows, undoStatementImport } from '../lib/statements';
import { validate } from '../lib/validator';

export const statementsRoute = new Hono<AppEnv>();

/** An import's live lines with this status (a subquery, so the outer LIMIT stays per import). */
const lineCount = (status: StatementLineStatus) => sql<number>`(
  SELECT count(*) FROM ${statementLines} sl
  WHERE sl.import_id = "statement_imports"."id" AND sl.status = ${status} AND sl.deleted_at IS NULL
)`;

statementsRoute.get('/', validate('query', StatementsQuerySchema), async (c) => {
  const { accountId } = c.req.valid('query');
  const imports = await getDb(c.env.DB)
    .select({
      id: statementImports.id,
      accountId: statementImports.accountId,
      parser: statementImports.parser,
      parserVersion: statementImports.parserVersion,
      from: statementImports.periodFrom,
      to: statementImports.periodTo,
      opening: statementImports.openingBalance,
      closing: statementImports.closingBalance,
      rowCount: statementImports.rowCount,
      added: lineCount('added'),
      matched: lineCount('matched'),
      createdAt: statementImports.createdAt,
    })
    .from(statementImports)
    .where(
      and(
        isNull(statementImports.deletedAt),
        accountId ? eq(statementImports.accountId, accountId) : undefined,
      ),
    )
    .orderBy(desc(statementImports.createdAt), desc(statementImports.id))
    .limit(STATEMENT_RECENT);
  return c.json({ imports } satisfies StatementsResponse);
});

statementsRoute.get('/lines', validate('query', StatementLinesQuerySchema), async (c) => {
  const { accountId, from, to } = c.req.valid('query');
  const rows = await getDb(c.env.DB)
    .select({
      fingerprint: statementLines.fingerprint,
      status: statementLines.status,
      transactionId: statementLines.transactionId,
      deletedAt: transactions.deletedAt,
    })
    .from(statementLines)
    .innerJoin(transactions, eq(transactions.id, statementLines.transactionId))
    .where(
      and(
        eq(statementLines.accountId, accountId),
        gte(statementLines.date, from),
        lte(statementLines.date, to),
        isNull(statementLines.deletedAt),
      ),
    )
    .orderBy(statementLines.date, statementLines.id)
    .limit(STATEMENT_ROWS_MAX);
  const lines = rows.map(({ deletedAt, ...line }) => ({ ...line, live: deletedAt === null }));
  return c.json({ lines } satisfies StatementLinesResponse);
});

statementsRoute.post('/import', validate('json', StatementImportPostSchema), async (c) => {
  const { created, result } = await importStatementRows(
    getDb(c.env.DB),
    c.env,
    c.req.valid('json'),
  );
  return c.json(result, created ? 201 : 200);
});

statementsRoute.post('/:id/undo', async (c) =>
  c.json(await undoStatementImport(getDb(c.env.DB), c.req.param('id'))),
);
