import { describe, expect, it } from 'vitest';
import {
  INSTITUTIONS,
  institutionForAccount,
  normalizeInstitution,
  resolveInstitution,
  searchInstitutions,
} from './institutions';

const key = (text: string | null) => resolveInstitution(text)?.key ?? null;

describe('the registry', () => {
  it('has about 30 entries with unique keys', () => {
    expect(INSTITUTIONS.length).toBeGreaterThanOrEqual(30);
    const keys = INSTITUTIONS.map((i) => i.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('resolves every entry by its own key and name', () => {
    for (const i of INSTITUTIONS) {
      expect(key(i.key)).toBe(i.key);
      expect(key(i.name)).toBe(i.key);
    }
  });

  it('never gives two entries the same alias or domain', () => {
    const seen = new Map<string, string>();
    for (const i of INSTITUTIONS) {
      for (const a of [...i.aliases.map(normalizeInstitution), ...i.domains]) {
        expect(seen.get(a), `${a} is on ${seen.get(a)} and ${i.key}`).toBeUndefined();
        seen.set(a, i.key);
      }
    }
  });

  it('has a short monogram and a hex colour on each entry', () => {
    for (const i of INSTITUTIONS) {
      expect(i.monogram.length).toBeGreaterThanOrEqual(1);
      expect(i.monogram.length).toBeLessThanOrEqual(3);
      expect(i.color).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });
});

describe('resolveInstitution', () => {
  it.each([
    ['HDFC Bank Ltd', 'hdfc'],
    ['HDFC Bank Ltd.', 'hdfc'],
    ['hdfc', 'hdfc'],
    ['The Punjab National Bank', 'pnb'],
    ['State Bank of India', 'sbi'],
    ['SBI', 'sbi'],
    ['Yes Bank', 'yes'],
    ['HDFC Savings', 'hdfc'],
    ['HDFC Mutual Fund', 'hdfcmf'],
    ['HDFC MF', 'hdfcmf'],
    ['SBI Card', 'sbicard'],
    ['Axis Bank Credit Card', 'axis'],
    ['India Post Payments Bank', 'indiapost'],
    ['Post Office', 'indiapost'],
    ['Mashreq NEO', 'mashreq'],
    ['Kite', 'zerodha'],
  ])('%s → %s', (text, expected) => {
    expect(key(text)).toBe(expected);
  });

  it('reads domains, the new .bank.in ones included, from URLs and emails', () => {
    expect(key('hdfc.bank.in')).toBe('hdfc');
    expect(key('sbi.bank.in')).toBe('sbi');
    expect(key('https://www.icicibank.com/personal')).toBe('icici');
    expect(key('alerts@hdfcbank.com')).toBe('hdfc');
    expect(key('kite.zerodha.com')).toBe('zerodha');
  });

  it('needs "bank" for a common word inside longer text', () => {
    expect(key('Yes I lent')).toBeNull();
    expect(key('Yes Bank Savings')).toBe('yes');
    expect(key('Union Square')).toBeNull();
  });

  it('answers null for unknown or empty text', () => {
    expect(key('Bank of Nowhere')).toBeNull();
    expect(key('')).toBeNull();
    expect(key('   ')).toBeNull();
    expect(key(null)).toBeNull();
    expect(key('Bank')).toBeNull();
  });
});

describe('institutionForAccount', () => {
  it('reads the institution, else the name', () => {
    expect(
      institutionForAccount({ type: 'bank', institution: 'HDFC Bank', name: 'Salary' })?.key,
    ).toBe('hdfc');
    expect(
      institutionForAccount({ type: 'credit_card', institution: null, name: 'Axis Magnus' })?.key,
    ).toBe('axis');
    expect(
      institutionForAccount({ type: 'bank', institution: 'My co-op', name: 'Savings' }),
    ).toBeNull();
  });

  it('gives cash, lent and other assets none (they get a type icon)', () => {
    for (const type of ['cash', 'lent', 'other']) {
      expect(institutionForAccount({ type, institution: 'HDFC Bank', name: 'HDFC' })).toBeNull();
    }
  });
});

describe('searchInstitutions', () => {
  const keys = (q: string) => searchInstitutions(q).map((i) => i.key);

  it('lists everything for an empty query', () => {
    expect(keys('')).toHaveLength(INSTITUTIONS.length);
  });

  it('puts prefix matches first, then the resolved entry', () => {
    expect(keys('hdfc')[0]).toBe('hdfc');
    expect(keys('hdfc')).toContain('hdfcmf');
    expect(keys('HDFC Mutual')[0]).toBe('hdfcmf');
    expect(keys('ama')).toEqual(['amazonpay']);
    expect(keys('HDFC Bank Ltd')).toEqual(['hdfc']);
  });

  it('matches inside names and aliases', () => {
    expect(keys('prudential')).toEqual(['icicipru']);
    expect(keys('zzz')).toEqual([]);
  });
});
