/**
 * Statement import on the server (SPEC §6.8, v0.54; Phase 11d). The browser reads and matches the
 * statement (R19); here the rows the owner ticked are checked again and recorded, all or nothing.
 *
 * Every id is chosen by the browser, so a request can be sent again after a lost answer: a row
 * stored by the same import with the same transaction counts as done and writes nothing.
 */
import {
  DomainError,
  conflict,
  counterAmountFor,
  monthLabel,
  monthOf,
  newId,
  notFound,
  nowIso,
  transactionEffect,
  validationError,
  type StatementImportPostSchema,
  type StatementImportResult,
  type StatementUndoResult,
  type TransactionCreateSchema,
} from '@mm/core';
import { and, eq, inArray, isNotNull, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import type { z } from 'zod';
import {
  accounts,
  monthCloses,
  statementImports,
  statementLines,
  transactions,
} from '../db/schema';
import type { AppEnv } from '../env';
import type { Db } from './db';
import { loadBatchContext, prepareTransaction, type BatchContext } from './transactions';

type ImportPost = z.output<typeof StatementImportPostSchema>;
type ImportRow = ImportPost['rows'][number];
type CreateInput = z.output<typeof TransactionCreateSchema>;

/** A stored line, with whether its transaction still exists. */
interface StoredLine {
  id: string;
  fingerprint: string;
  importId: string;
  transactionId: string;
  deletedAt: string | null;
  transactionDeletedAt: string | null;
}

/** A row still to be written. `line`: its stored line, free to be used again. */
interface OpenRow {
  row: ImportRow;
  /** Its position in the request, for `error.field` (`rows.3`). */
  n: number;
  line: StoredLine | undefined;
}

const transactionIdOf = (r: ImportRow) => (r.action === 'add' ? r.transaction.id : r.transactionId);

/** How a message names a row: its merchant, else the start of the bank's text. */
function nameOf(r: ImportRow, n: number): string {
  const merchant = r.action === 'add' ? r.transaction.merchant?.trim() : '';
  return merchant || r.description.slice(0, 60).trim() || `Row ${n + 1}`;
}

/** An error about one row: the message names it, `field` starts with its position. */
function rowError(code: DomainError['code'], { row, n }: OpenRow, message: string, field?: string) {
  return new DomainError(
    code,
    `${nameOf(row, n)}: ${message}`,
    `rows.${n}${field ? `.${field}` : ''}`,
  );
}

/**
 * The rows still to be written, after every check that needs no business rules; empty when the
 * whole request is already stored. At most 25 rows, so each id list fits D1's 100 parameters.
 */
async function openRows(db: Db, post: ImportPost): Promise<OpenRow[]> {
  const { import: head, rows } = post;
  const months = new Set(rows.map((r) => monthOf(r.date)));
  for (const r of rows) if (r.action === 'add') months.add(monthOf(r.transaction.date));
  const ids = rows.map(transactionIdOf);

  const [[owner], lines, known, closes] = await Promise.all([
    db
      .select({ accountId: accounts.id, stored: statementImports })
      .from(accounts)
      .leftJoin(statementImports, eq(statementImports.id, head.id))
      .where(and(eq(accounts.id, head.accountId), isNull(accounts.deletedAt))),
    db
      .select({
        id: statementLines.id,
        fingerprint: statementLines.fingerprint,
        importId: statementLines.importId,
        transactionId: statementLines.transactionId,
        deletedAt: statementLines.deletedAt,
        transactionDeletedAt: transactions.deletedAt,
      })
      .from(statementLines)
      .innerJoin(transactions, eq(transactions.id, statementLines.transactionId))
      .where(
        and(
          eq(statementLines.accountId, head.accountId),
          or(
            inArray(
              statementLines.fingerprint,
              rows.map((r) => r.fingerprint),
            ),
            inArray(statementLines.transactionId, ids),
          ),
        ),
      ),
    db.select().from(transactions).where(inArray(transactions.id, ids)),
    db
      .select({ month: monthCloses.month, kind: monthCloses.kind })
      .from(monthCloses)
      .where(
        and(
          inArray(monthCloses.month, [...months]),
          isNull(monthCloses.deletedAt),
          or(eq(monthCloses.status, 'locked'), eq(monthCloses.kind, 'snapshot_only')),
        ),
      ),
  ]);

  if (!owner) throw validationError('Account not found', 'import.accountId');
  const { stored } = owner;
  if (stored) {
    if (stored.deletedAt !== null) {
      throw conflict('This import was undone: open the statement again', 'import.id');
    }
    const same =
      stored.accountId === head.accountId &&
      stored.parser === head.parser &&
      stored.fileHash === head.fileHash &&
      stored.periodFrom === head.from &&
      stored.periodTo === head.to;
    if (!same) throw conflict('This import id belongs to another statement', 'import.id');
  }

  const lineOf = new Map(lines.map((l) => [l.fingerprint, l]));
  const transactionOf = new Map(known.map((t) => [t.id, t]));
  const closedOf = new Map(closes.map((m) => [m.month, m.kind]));

  const open: OpenRow[] = [];
  for (const [n, row] of rows.entries()) {
    const line = lineOf.get(row.fingerprint);
    const id = transactionIdOf(row);
    // Sent again: nothing to do, even when its month was locked or the transaction edited since.
    if (line?.deletedAt === null && line.importId === head.id && line.transactionId === id) {
      continue;
    }
    const item: OpenRow = { row, n, line };
    if (line?.deletedAt === null && line.transactionDeletedAt === null) {
      throw rowError('CONFLICT', item, 'already in the app from a statement. Refresh the review.');
    }

    const dates = [['date', row.date]];
    if (row.action === 'add') dates.push(['transaction.date', row.transaction.date]);
    for (const [field, date] of dates as [string, string][]) {
      const kind = closedOf.get(monthOf(date));
      if (!kind) continue;
      const month = monthLabel(monthOf(date));
      throw rowError(
        'CONFLICT',
        item,
        kind === 'snapshot_only'
          ? `${month} was imported from the sheet, so nothing can be added to it.`
          : `${month} is locked. Unlock it to change its transactions.`,
        field,
      );
    }

    const existing = transactionOf.get(id);
    if (row.action === 'add') {
      if (existing) {
        throw rowError(
          'CONFLICT',
          item,
          'this transaction id is already used. Refresh the review.',
          'transaction.id',
        );
      }
    } else {
      // A linked entry never stands for a bank row: its payment has the whole amount (v0.63).
      if (!existing || existing.deletedAt !== null || existing.partOfId !== null) {
        throw rowError(
          'NOT_FOUND',
          item,
          'its transaction is no longer in the app. Refresh the review.',
          'transactionId',
        );
      }
      if (
        existing.status !== 'confirmed' ||
        transactionEffect(existing, head.accountId) !== row.amount
      ) {
        throw rowError(
          'CONFLICT',
          item,
          "its transaction doesn't have the bank's amount on this account. Refresh the review.",
          'transactionId',
        );
      }
      // One transaction per row of an account; the other side of a transfer has its own account.
      if (lines.some((l) => l.transactionId === id && l.deletedAt === null && l !== line)) {
        throw rowError(
          'CONFLICT',
          item,
          'its transaction already matches another row of a statement. Refresh the review.',
          'transactionId',
        );
      }
    }
    open.push(item);
  }
  return open;
}

/** The statements that create an `add` row's transaction; its effect must be the bank's amount. */
async function addStatements(
  db: Db,
  env: AppEnv['Bindings'],
  item: OpenRow,
  input: CreateInput,
  ctx: BatchContext,
  accountId: string,
): Promise<BatchItem<'sqlite'>[]> {
  let prepared;
  try {
    prepared = await prepareTransaction(db, env, input, ctx);
  } catch (e) {
    if (!(e instanceof DomainError)) throw e;
    throw rowError(e.code, item, e.message, `transaction${e.field ? `.${e.field}` : ''}`);
  }
  const currency = (id: string | null | undefined) =>
    id ? ctx.accounts.get(id)?.currency : undefined;
  const effect = transactionEffect(
    {
      ...input,
      counterAccountId: input.counterAccountId ?? null,
      // As stored: the amount received equals the amount sent within one currency.
      counterAmount: counterAmountFor(
        { ...input, counterAmount: input.counterAmount ?? null },
        currency(input.accountId)!,
        currency(input.counterAccountId),
      ),
      deletedAt: null,
    },
    accountId,
  );
  if (effect !== item.row.amount) {
    throw rowError(
      'VALIDATION_ERROR',
      item,
      "the transaction doesn't change this account by the bank's amount",
      'amount',
    );
  }
  return prepared.statements;
}

/**
 * Store a row's line. A new row is a plain insert, and one whose transaction was deleted or
 * undone moves its line to this import. If another request took the row in between, the unique
 * index or the NOT NULL column fails the whole batch, so a row is never recorded twice.
 */
function lineStatement(db: Db, post: ImportPost, { row, line }: OpenRow, now: string) {
  const transactionId = transactionIdOf(row);
  const values = {
    importId: post.import.id,
    date: row.date,
    amount: row.amount,
    balance: row.balance,
    description: row.description,
    refNo: row.refNo,
    status: row.action === 'add' ? ('added' as const) : ('matched' as const),
    updatedAt: now,
    deletedAt: null,
  };
  if (!line) {
    return db.insert(statementLines).values({
      ...values,
      id: newId(),
      accountId: post.import.accountId,
      fingerprint: row.fingerprint,
      transactionId,
      createdAt: now,
    });
  }
  return db
    .update(statementLines)
    .set({
      ...values,
      transactionId: sql`CASE WHEN ${statementLines.importId} = ${line.importId}
        AND ${statementLines.transactionId} = ${line.transactionId} THEN ${transactionId} END`,
    })
    .where(eq(statementLines.id, line.id));
}

/** Record the rows, all or nothing. `created` is false when every row was already stored. */
export async function importStatementRows(
  db: Db,
  env: AppEnv['Bindings'],
  post: ImportPost,
): Promise<{ created: boolean; result: StatementImportResult }> {
  const { import: head, rows } = post;
  const added = rows.filter((r) => r.action === 'add');
  const result: StatementImportResult = {
    added: added.map((r) => ({ fingerprint: r.fingerprint, transactionId: r.transaction.id })),
    matched: rows.length - added.length,
  };
  const open = await openRows(db, post);
  if (open.length === 0) return { created: false, result };

  const inputs = new Map<number, CreateInput>(
    open.flatMap(({ row, n }) =>
      row.action === 'add'
        ? [
            [
              n,
              { ...row.transaction, location: null, source: 'statement', status: 'confirmed' },
            ] as const,
          ]
        : [],
    ),
  );
  const ctx = inputs.size > 0 ? await loadBatchContext(db, env, [...inputs.values()]) : null;
  const now = nowIso();
  const statements: BatchItem<'sqlite'>[] = [
    db
      .insert(statementImports)
      .values({
        id: head.id,
        accountId: head.accountId,
        parser: head.parser,
        parserVersion: head.parserVersion,
        fileHash: head.fileHash,
        periodFrom: head.from,
        periodTo: head.to,
        openingBalance: head.opening,
        closingBalance: head.closing,
        rowCount: head.rowCount,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      })
      .onConflictDoNothing({ target: statementImports.id }),
  ];
  for (const item of open) {
    const input = inputs.get(item.n);
    if (input && ctx) {
      statements.push(...(await addStatements(db, env, item, input, ctx, head.accountId)));
    }
    statements.push(lineStatement(db, post, item, now));
  }
  try {
    await db.batch(statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
  } catch (e) {
    // The same request may have been stored at the same moment: then this one is done too. A row
    // taken by another import gets its 409 here.
    if ((await openRows(db, post)).length > 0) throw e;
    return { created: false, result };
  }
  return { created: true, result };
}

/**
 * Undo an import: delete the transactions it added and forget its lines, in one batch. Matched
 * transactions stay as they are. Everything is selected by the import in SQL, whatever its size.
 * Sent again, it answers with the same count.
 */
export async function undoStatementImport(db: Db, id: string): Promise<StatementUndoResult> {
  const stored = await db.query.statementImports.findFirst({ where: eq(statementImports.id, id) });
  if (!stored) throw notFound('Import not found');
  const addedLines = and(eq(statementLines.importId, id), eq(statementLines.status, 'added'));

  if (stored.deletedAt !== null) {
    const [done] = await db
      .select({ n: sql<number>`count(*)` })
      .from(statementLines)
      .innerJoin(transactions, eq(transactions.id, statementLines.transactionId))
      .where(and(addedLines, eq(transactions.deletedAt, stored.deletedAt)));
    return { undone: done?.n ?? 0 };
  }

  // The first transaction that keeps the import from being undone, if any.
  const [blocked] = await db
    .select({
      merchant: transactions.merchant,
      description: statementLines.description,
      lockedMonth: monthCloses.month,
    })
    .from(statementLines)
    .innerJoin(transactions, eq(transactions.id, statementLines.transactionId))
    .leftJoin(
      monthCloses,
      and(
        eq(monthCloses.month, sql`substr(${transactions.date}, 1, 7)`),
        eq(monthCloses.status, 'locked'),
        isNull(monthCloses.deletedAt),
      ),
    )
    .where(
      and(
        addedLines,
        isNull(statementLines.deletedAt),
        isNull(transactions.deletedAt),
        or(isNotNull(monthCloses.month), ne(transactions.updatedAt, transactions.createdAt)),
      ),
    )
    .orderBy(transactions.date, transactions.id)
    .limit(1);
  if (blocked?.lockedMonth) {
    throw conflict(
      `${monthLabel(blocked.lockedMonth)} is locked. Unlock it to change its transactions.`,
    );
  }
  if (blocked) {
    const what =
      blocked.merchant?.trim() || blocked.description.slice(0, 60).trim() || 'A transaction';
    throw conflict(`${what} was changed after it was added: delete it from Transactions`);
  }

  const now = nowIso();
  const added = db
    .select({ id: statementLines.transactionId })
    .from(statementLines)
    .where(and(addedLines, isNull(statementLines.deletedAt)));
  const remove = (rows: SQL) =>
    db
      .update(transactions)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(isNull(transactions.deletedAt), rows));
  const [deleted] = await db.batch([
    remove(inArray(transactions.id, added)),
    // Setting an owed part counts as a change, so there is none here; if there were, it goes too.
    remove(inArray(transactions.partOfId, added)),
    db
      .update(statementLines)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(statementLines.importId, id), isNull(statementLines.deletedAt))),
    db
      .update(statementImports)
      .set({ deletedAt: now, updatedAt: now })
      .where(eq(statementImports.id, id)),
  ]);
  return { undone: deleted.meta.changes };
}
