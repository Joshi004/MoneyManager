/// <reference types="node" />
/**
 * The owner's own statements in `data/Statements/` (git-ignored), skipped where they don't exist.
 * They are private: assertions compare booleans and counts only, so that a failure can't print a
 * value (R10). Errors are reduced to their code.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PARSERS,
  StatementError,
  parseTables,
  readTables,
  type ParsedStatement,
  type StatementParserId,
  type Table,
} from '../../src/statements/index';

const folder = new URL('../../../../data/Statements/', import.meta.url);
const files = existsSync(folder) ? readdirSync(folder).filter((f) => !f.startsWith('.')) : [];

/** The SBI sample exists only as a Numbers file, which the app refuses: opened here for the test. */
async function tablesOf(file: string): Promise<Table[]> {
  const bytes = new Uint8Array(readFileSync(new URL(encodeURIComponent(file), folder)));
  if (!file.endsWith('.numbers')) return readTables(bytes);
  const { read } = await import('xlsx');
  const book = read(bytes, { type: 'array', dense: true, raw: true });
  return book.SheetNames.map((name) => ({
    name,
    rows: Array.from(book.Sheets[name]!['!data'] ?? [], (row) =>
      Array.from(row ?? [], (cell) => (cell?.v as string | number | undefined) ?? null),
    ),
  }));
}

interface Sample {
  tables: Table[];
  s: ParsedStatement | null;
  refused: string | null;
}
async function parsed(file: string): Promise<Sample> {
  let tables: Table[] = [];
  try {
    tables = await tablesOf(file);
    return { tables, s: parseTables(tables), refused: null };
  } catch (e) {
    const refused = e instanceof StatementError ? e.code : 'unexpected error';
    return { tables, s: null, refused };
  }
}

/** Counted without the parser: rows whose first filled cell looks like a transaction's. */
const FIRST_CELL: Record<StatementParserId, RegExp> = {
  'axis-bank': /^\d+$/,
  'hdfc-bank': /^\d\d\/\d\d\/\d\d$/,
  'hdfc-card': /^(?:Domestic|International)$/,
  mashreq: /^\d\d [A-Z][a-z]{2} \d{4}$/,
  sbi: /^\d\d\/\d\d\/\d{4}$/,
};

// By number: file names hold account numbers.
describe.skipIf(files.length === 0)('the real statements', () => {
  it.each(files.map((_, i) => i + 1))('sample %i', async (n) => {
    const { tables, s, refused } = await parsed(files[n - 1]!);
    expect(refused).toBeNull();
    const recognised = tables.map((t) => PARSERS.filter((p) => p.detect(t)).length);
    expect(recognised.filter((count) => count > 0)).toEqual([1]);

    const rows = s!.rows;
    const printed = tables[0]!.rows.filter((r) => FIRST_CELL[s!.parserId].test(String(r[0])));
    expect(rows.length).toBe(printed.length);
    expect(rows.length > 0).toBe(true);
    expect(new Set(rows.map((r) => r.key)).size === rows.length).toBe(true);
    expect(rows.every((r) => Number.isSafeInteger(r.amount) && r.amount !== 0)).toBe(true);
    expect(rows.reduce((sum, r) => sum + r.amount, s!.opening) === s!.closing).toBe(true);
    expect(rows.every((r) => r.date <= s!.to && !/\n/.test(r.description))).toBe(true);
    const noTotals: StatementParserId[] = ['axis-bank', 'mashreq'];
    expect(s!.check === (noTotals.includes(s!.parserId) ? 'chain' : 'full')).toBe(true);
  });

  it('consecutive card statements join to the paisa', async () => {
    const all = await Promise.all(files.map(parsed));
    const cards = all
      .flatMap(({ s }) => (s?.kind === 'card' ? [s] : []))
      .sort((a, b) => a.to.localeCompare(b.to));
    const dayBefore = (date: string) =>
      new Date(Date.parse(date) - 86_400_000).toISOString().slice(0, 10);
    const pairs = cards
      .slice(1)
      .map((s, i) => [cards[i]!, s] as const)
      .filter(([before, after]) => before.to === dayBefore(after.from));
    expect(pairs.every(([before, after]) => before.closing === after.opening)).toBe(true);
  });
});
