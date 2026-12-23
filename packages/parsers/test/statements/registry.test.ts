/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PARSERS, detectParser, parseTables, readStatement } from '../../src/statements/index';
import {
  axisBankGrid,
  hdfcBankGrid,
  hdfcCardGrid,
  mashreqGrid,
  sbiGrid,
  workbook,
  type BuildStatement,
  type Grid,
} from './build';
import { failure, parseBoth } from './helpers';

const statement: BuildStatement = {
  from: '2026-12-01',
  to: '2026-12-20',
  opening: 100_000,
  rows: [{ date: '2026-12-05', amount: -5_000, text: 'TEST' }],
};
const grids: Record<string, Grid> = {
  'axis-bank': axisBankGrid(statement),
  'hdfc-bank': hdfcBankGrid(statement),
  'hdfc-card': hdfcCardGrid(statement),
  mashreq: mashreqGrid(statement),
  sbi: sbiGrid(statement),
};

describe('detection', () => {
  it.each(Object.keys(grids))('only the %s parser recognises its statement', async (id) => {
    const bytes = await workbook(grids[id]!, 'xlsx');
    expect((await readStatement(bytes)).parserId).toBe(id);
    const { readTables } = await import('../../src/statements/read');
    const [table] = await readTables(bytes);
    expect(PARSERS.filter((p) => p.detect(table!)).map((p) => p.id)).toEqual([id]);
  });

  it('every parser has an id of its own', () => {
    expect(new Set(PARSERS.map((p) => p.id)).size).toBe(PARSERS.length);
  });

  it('finds the statement on a later sheet', async () => {
    const sheets = [
      { name: 'Notes', grid: [['hello']] },
      { name: 'Statement', grid: grids.sbi! },
    ];
    expect((await readStatement(await workbook(sheets, 'xls'))).parserId).toBe('sbi');
  });

  it("another Excel file is unknown, and the sentence lists the ones that aren't", async () => {
    const e = await failure(workbook([['Date', 'Amount']], 'xlsx').then(readStatement));
    expect([e.code, e.message]).toEqual([
      'unknown',
      "This isn't a statement the app knows yet. It reads the Excel statements of Axis bank, HDFC bank, HDFC credit card, Mashreq and SBI.",
    ]);
    expect(detectParser([])).toBeNull();
    expect(() => parseTables([])).toThrow(/knows yet/);
  });

  it('a layout with a changed header is unknown, never read by position', async () => {
    const other = grids.sbi!.map((r) =>
      r[3] === 'Debit' ? r.with(3, 'Credit').with(4, 'Debit') : r,
    );
    expect((await failure(workbook(other, 'xlsx').then(readStatement))).code).toBe('unknown');
  });
});

describe('long statements with random amounts', () => {
  // A fixed sequence, so that a failure repeats.
  let seed = 20261223;
  const random = (below: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % below;
  };
  const rows = Array.from({ length: 400 }, (_, i) => ({
    date: `2026-12-${String(1 + Math.floor(i / 20)).padStart(2, '0')}`,
    amount: (random(2) ? 1 : -1) * (1 + random(random(3) ? 100_000 : 900_000_000)),
    text: `ROW ${random(20)}`,
  }));
  const long = { ...statement, opening: 5_000_000_019, rows };

  it.each([
    ['axis-bank', axisBankGrid(long)],
    ['hdfc-bank', hdfcBankGrid(long)],
    ['hdfc-card', hdfcCardGrid(long)],
    ['mashreq', mashreqGrid(long)],
    ['sbi, text', sbiGrid(long)],
    ['sbi, real cells', sbiGrid({ ...long, realCells: true })],
  ])('%s: every amount and date comes back as it was', async (_, grid) => {
    const s = await parseBoth(grid);
    expect(s.rows.map((r) => [r.date, r.amount])).toEqual(rows.map((r) => [r.date, r.amount]));
    expect(s.opening).toBe(long.opening);
    expect(s.closing).toBe(rows.reduce((sum, r) => sum + r.amount, long.opening));
    expect(new Set(s.rows.map((r) => r.key)).size).toBe(rows.length);
    expect(s.rows.every((r) => r.key.length <= 200)).toBe(true);
  });
});

it('SheetJS is only ever loaded with import(), so no page loads it (R19)', () => {
  const folder = new URL('../../src/statements/', import.meta.url);
  const files = readdirSync(folder).filter((f) => f.endsWith('.ts'));
  const eager = files.filter((f) =>
    /^(?:import(?! type)|export)[^;]*from 'xlsx'|^import 'xlsx'/m.test(
      readFileSync(new URL(f, folder), 'utf8'),
    ),
  );
  expect(files).toContain('read.ts');
  expect(eager).toEqual([]);
});
