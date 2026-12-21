import { describe, expect, it } from 'vitest';
import { splitMessages } from './inbox';

describe('splitMessages', () => {
  it('splits on blank lines and keeps line breaks inside a message', () => {
    expect(splitMessages('one\nline two\n\n  \r\n\r\ntwo\n\n\n')).toEqual(['one\nline two', 'two']);
    expect(splitMessages('  \n ')).toEqual([]);
  });
});
