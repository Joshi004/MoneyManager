/**
 * The statements the app knows (SPEC §6.8). A new bank or card is one file, its id in
 * `StatementParserId` and one entry here.
 */
import { axisBank } from './axis-bank';
import { hdfcBank } from './hdfc-bank';
import { hdfcCard } from './hdfc-card';
import { mashreq } from './mashreq';
import { readTables } from './read';
import { sbi } from './sbi';
import {
  StatementError,
  type DetectParser,
  type ParsedStatement,
  type ReadStatement,
  type StatementParser,
  type Table,
} from './types';

export const PARSERS: readonly StatementParser[] = [axisBank, hdfcBank, hdfcCard, mashreq, sbi];

export const detectParser: DetectParser = (tables) => {
  for (const table of tables) {
    const found = PARSERS.filter((p) => p.detect(table));
    if (found.length === 1) return { parser: found[0]!, table };
  }
  return null;
};

/** "Axis bank, HDFC bank, HDFC credit card, Mashreq and SBI" */
const known = () => new Intl.ListFormat('en-GB').format(PARSERS.map((p) => p.label));

/** Finds the parser and runs it. Throws a StatementError. */
export function parseTables(tables: readonly Table[]): ParsedStatement {
  const hit = detectParser(tables);
  if (!hit) {
    throw new StatementError(
      'unknown',
      `This isn't a statement the app knows yet. It reads the Excel statements of ${known()}.`,
    );
  }
  return hit.parser.parse(hit.table);
}

export const readStatement: ReadStatement = async (bytes) => parseTables(await readTables(bytes));
