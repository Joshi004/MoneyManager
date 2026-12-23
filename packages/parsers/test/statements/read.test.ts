import { describe, expect, it } from 'vitest';
import { STATEMENT_BYTES_MAX, readTables } from '../../src/statements/index';
import { workbook, type FileFormat, type Grid } from './build';
import { failure } from './helpers';

const encode = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const FORMATS: FileFormat[] = ['xls', 'xlsx'];

describe.each(FORMATS)('readTables, .%s', (format) => {
  it('keeps text as text, numbers as numbers and real dates as YYYY-MM-DD', async () => {
    const grid: Grid = [
      [],
      ['03/12/2026', '0012', 1234567.89, { date: '2026-12-03' }, null, 'a\nb'],
      [],
      [{ date: '2027-03-01' }, '₹ é', 0],
    ];
    const tables = await workbook(
      [
        { name: 'First', grid },
        { name: 'Second', grid: [['x']] },
      ],
      format,
    ).then(readTables);
    expect(tables.map((t) => t.name)).toEqual(['First', 'Second']);
    // Row positions are the ones Excel shows.
    expect(tables[0]!.rows).toEqual([
      [],
      ['03/12/2026', '0012', 1234567.89, '2026-12-03', null, 'a\nb'],
      [],
      ['2027-03-01', '₹ é', 0],
    ]);
  });

  it('reads 2,000 rows and refuses more', async () => {
    const rows = (n: number): Grid => Array.from({ length: n }, (_, i) => [i]);
    expect((await workbook(rows(2000), format).then(readTables))[0]!.rows).toHaveLength(2000);
    expect((await failure(workbook(rows(2001), format).then(readTables))).code).toBe('too_large');
  });
});

it.each(FORMATS)('a .%s cut off halfway is refused, not read in part', async (format) => {
  const bytes = await workbook(
    Array.from({ length: 300 }, (_, i) => ['row', i]),
    format,
  );
  const half = bytes.slice(0, bytes.length >> 1);
  expect((await failure(readTables(half))).code).toBe('not_excel');
});

describe('dates counted from 1904', () => {
  it('are read with the right year', async () => {
    const { utils, write } = await import('xlsx');
    const book = utils.book_new();
    const days = (Date.UTC(2026, 11, 3) - Date.UTC(1904, 0, 1)) / 86_400_000;
    utils.book_append_sheet(
      book,
      utils.aoa_to_sheet([[{ t: 'n', v: days, z: 'dd/mm/yyyy' }]]),
      'x',
    );
    book.Workbook = { WBProps: { date1904: true } };
    const bytes = new Uint8Array(write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
    const { Workbook } = await import('xlsx').then((x) => x.read(bytes));
    // Only meaningful when the file says 1904.
    expect(Workbook?.WBProps?.date1904).toBe(true);
    expect((await readTables(bytes))[0]!.rows).toEqual([['2026-12-03']]);
  });
});

describe('text files named .xls', () => {
  it('a web page keeps dates and amounts as printed', async () => {
    const html =
      '<html><table><tr><td>03/12/2026</td><td>1,234.50</td></tr><tr><td>0012</td></tr></table></html>';
    const [table] = await readTables(encode(html));
    expect(table!.rows).toEqual([['03/12/2026', '1,234.50'], ['0012']]);
  });
  it('tab-separated text too', async () => {
    const [table] = await readTables(encode('Date\tAmount\n03/12/2026\t1,234.50\n'));
    expect(table!.rows).toEqual([
      ['Date', 'Amount'],
      ['03/12/2026', '1,234.50'],
    ]);
  });
});

describe('files that are refused, each with a sentence that says what to do', () => {
  const zip = (name: string) => encode(`PK\x03\x04${'\0'.repeat(26)}${name}`);

  it('over 5 MB', async () => {
    const e = await failure(readTables(new Uint8Array(STATEMENT_BYTES_MAX + 1)));
    expect([e.code, /5 MB/.test(e.message)]).toEqual(['too_large', true]);
  });
  it('PDF', async () => {
    const e = await failure(readTables(encode('%PDF-1.7 …')));
    expect([e.code, /as Excel/.test(e.message)]).toEqual(['pdf', true]);
  });
  it.each(['Index/Document.iwa', 'Index/Tables/Tile.iwa', 'Index.zip'])(
    'Apple Numbers (%s)',
    async (name) => {
      const e = await failure(readTables(zip(name)));
      expect([e.code, /Excel file your bank/.test(e.message)]).toEqual(['numbers', true]);
    },
  );
  it('.xlsx with a password', async () => {
    const { CFB } = await import('xlsx');
    const box = CFB.utils.cfb_new();
    CFB.utils.cfb_add(box, '/EncryptionInfo', new Uint8Array(64));
    CFB.utils.cfb_add(box, '/EncryptedPackage', new Uint8Array(4096));
    const bytes = new Uint8Array(CFB.write(box, { type: 'array' }) as ArrayBuffer);
    const e = await failure(readTables(bytes));
    expect([e.code, /without the password/.test(e.message)]).toEqual(['password', true]);
  });
  it('.xls with a password', async () => {
    const { CFB } = await import('xlsx');
    const box = CFB.read(await workbook([['x']], 'xls'), { type: 'array' });
    const book = CFB.find(box, '/Workbook')!;
    const old = Uint8Array.from(book.content as Uint8Array);
    // A FILEPASS record (XOR) right after the first record.
    const first = 4 + (old[2]! | (old[3]! << 8));
    const pass = [0x2f, 0, 6, 0, 0, 0, 1, 2, 3, 4];
    const content = Uint8Array.from([...old.subarray(0, first), ...pass, ...old.subarray(first)]);
    CFB.utils.cfb_add(box, '/Workbook', content);
    const e = await failure(
      readTables(new Uint8Array(CFB.write(box, { type: 'array' }) as ArrayBuffer)),
    );
    expect(e.code).toBe('password');
  });
  it.each([
    ['a picture', encode('\x89PNG\r\n\x1a\n\0\0\0\rIHDR')],
    ['plain text', encode('hello')],
    ['an empty file', new Uint8Array()],
    ['a damaged .xlsx', zip('xl/workbook.xml')],
    ['a damaged .xls', Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3])],
  ])('%s', async (_, bytes) => {
    expect((await failure(readTables(bytes))).code).toBe('not_excel');
  });
});
