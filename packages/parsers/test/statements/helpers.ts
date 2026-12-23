import { expect } from 'vitest';
import { StatementError, readStatement, type ParsedStatement } from '../../src/statements/index';
import { workbook, type Grid } from './build';

/** Parses the grid as .xls and as .xlsx, which must agree to the last field. */
export async function parseBoth(grid: Grid): Promise<ParsedStatement> {
  const [xls, xlsx] = await Promise.all([
    workbook(grid, 'xls').then(readStatement),
    workbook(grid, 'xlsx').then(readStatement),
  ]);
  expect(xls).toEqual(xlsx);
  return xls;
}

/** The StatementError a file ends in. */
export async function failure(work: Promise<unknown>): Promise<StatementError> {
  const error = await work.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(StatementError);
  return error as StatementError;
}

/** The error a grid ends in, the same from .xls and .xlsx. */
export async function failBoth(grid: Grid): Promise<StatementError> {
  const [xls, xlsx] = await Promise.all([
    failure(workbook(grid, 'xls').then(readStatement)),
    failure(workbook(grid, 'xlsx').then(readStatement)),
  ]);
  expect([xls.code, xls.message, xls.row]).toEqual([xlsx.code, xlsx.message, xlsx.row]);
  return xls;
}

/** A copy of the grid with one cell changed; `row` is 1-based, as in messages. */
export function changed(grid: Grid, row: number, column: number, cell: Grid[0][0]): Grid {
  return grid.map((cells, i) => {
    if (i !== row - 1) return cells;
    const copy = [...cells];
    copy[column] = cell;
    return copy;
  });
}

/** The 1-based row whose first cell starts with this text. */
export const rowOf = (grid: Grid, start: string) =>
  grid.findIndex((r) => typeof r[0] === 'string' && r[0].startsWith(start)) + 1;
