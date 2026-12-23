import { describe, expect, it } from 'vitest';
import { StatementError } from '../../src/statements/index';

describe('statement import contract', () => {
  it('a StatementError carries its code, sentence and row', () => {
    const e = new StatementError('self_check', "It doesn't add up at row 41.", 41);
    expect(e).toBeInstanceOf(Error);
    expect([e.code, e.message, e.row]).toEqual(['self_check', "It doesn't add up at row 41.", 41]);
    expect(new StatementError('pdf', 'Download the statement as Excel.').row).toBeUndefined();
  });

  it('reads Excel with the vendored SheetJS, never the npm registry release', async () => {
    const xlsx = await import('xlsx');
    expect(xlsx.version).toBe('0.20.3');
  });
});
