/**
 * Reading an Excel file into tables (SPEC §6.8), in the browser. SheetJS is loaded on the first
 * file, never with the page (R19).
 */
import { STATEMENT_ROWS_MAX } from '@mm/core';
import type { CellObject, WorkBook } from 'xlsx';
import { StatementError, type Cell, type ReadTables } from './types';

/** The largest file read. */
export const STATEMENT_BYTES_MAX = 5 * 1024 * 1024;

const tooLarge = () =>
  new StatementError(
    'too_large',
    'This file is too large for a statement (at most 5 MB and 2,000 rows). Download a shorter period.',
  );
const password = () =>
  new StatementError(
    'password',
    'This file is protected with a password. Open it in Excel, save a copy without the password and pick that.',
  );
const notExcel = () =>
  new StatementError(
    'not_excel',
    "This isn't an Excel file, or it is damaged. Pick the .xls or .xlsx file your bank gave you.",
  );

const startsWith = (bytes: Uint8Array, magic: readonly number[]) =>
  magic.every((byte, i) => bytes[i] === byte);
const ZIP = [0x50, 0x4b, 0x03, 0x04];
/** The container of .xls, and of an .xlsx with a password. */
const OLE = [0xd0, 0xcf, 0x11, 0xe0];
const PDF = [0x25, 0x50, 0x44, 0x46];

/** The bytes as characters, one each. In pieces: a call takes a limited number of arguments. */
function ascii(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return text;
}

/** Refuses what SheetJS would read as something else, or not at all. */
function refuseOthers(bytes: Uint8Array): void {
  if (bytes.length > STATEMENT_BYTES_MAX) throw tooLarge();
  if (startsWith(bytes, PDF)) {
    throw new StatementError(
      'pdf',
      "The app can't read PDF statements. Download the statement as Excel from your bank.",
    );
  }
  if (startsWith(bytes, ZIP)) {
    // The names inside a zip aren't compressed. SheetJS can open Numbers files, but only the
    // bank's own file is supported: a converted copy may have changed dates or amounts.
    if (/Index\.zip|Index\/[\w./-]+\.iwa/.test(ascii(bytes))) {
      throw new StatementError(
        'numbers',
        "This is an Apple Numbers file, which the app can't read. Pick the Excel file your bank gave you.",
      );
    }
    return;
  }
  if (startsWith(bytes, OLE)) {
    // Smaller than its own header: SheetJS would read it as text.
    if (bytes.length < 512) throw notExcel();
    return;
  }
  // Some banks give a web page or tab-separated text the name .xls.
  const start = ascii(bytes.subarray(0, 2000));
  if (start.includes('\0') || !/^(?:\xef\xbb\xbf)?\s*<|\t/.test(start)) throw notExcel();
}

export const readTables: ReadTables = async (bytes) => {
  refuseOthers(bytes);
  const { read, SSF } = await import('xlsx');

  let book: WorkBook;
  try {
    // `raw` keeps text as the file has it: without it `03/12/2026` in a text file named .xls
    // becomes a date in American order. `cellNF` gives the number format, which marks dates.
    book = read(bytes, {
      type: 'array',
      dense: true,
      raw: true,
      cellNF: true,
      cellFormula: false,
      cellHTML: false,
      cellText: false,
    });
  } catch (e) {
    throw /password|encrypt/i.test(e instanceof Error ? e.message : '') ? password() : notExcel();
  }

  const date1904 = book.Workbook?.WBProps?.date1904 === true;
  const toCell = (cell: CellObject | null | undefined): Cell => {
    const v = cell?.v;
    if (!cell || v === undefined || v === null || v === '') return null;
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if (typeof v !== 'number') return String(v);
    if (cell.t === 'e') return '#ERROR';
    if (v < 1 || typeof cell.z !== 'string' || !SSF.is_date(cell.z)) return v;
    const d = SSF.parse_date_code(v, { date1904 });
    const two = (n: number) => String(n).padStart(2, '0');
    return `${d.y}-${two(d.m)}-${two(d.d)}`;
  };

  return book.SheetNames.map((name) => {
    const data: (CellObject | null | undefined)[][] = book.Sheets[name]?.['!data'] ?? [];
    // Array.from also fills the holes left by empty rows and cells.
    const rows = Array.from(data, (row) => Array.from(row ?? [], toCell));
    while (rows.at(-1)?.every((cell) => cell === null)) rows.pop();
    if (rows.length > STATEMENT_ROWS_MAX) throw tooLarge();
    return { name, rows };
  });
};
