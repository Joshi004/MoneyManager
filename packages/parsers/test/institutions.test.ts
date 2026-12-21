import { resolveInstitution } from '@mm/core';
import { describe, expect, it } from 'vitest';
import { BANK_ALIASES } from '../src/match';

describe('the institution registry and the parsers (UX_PLAN.md U3.6)', () => {
  it('resolves every parser bank key to its own registry entry', () => {
    for (const key of Object.keys(BANK_ALIASES)) {
      expect(resolveInstitution(key)?.key, key).toBe(key);
    }
  });
});
