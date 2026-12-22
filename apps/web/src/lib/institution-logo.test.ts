import { describe, expect, it } from 'vitest';
import {
  accountLogo,
  heroLook,
  initials,
  institutionLogo,
  logoUrlsByKey,
} from './institution-logo';

const urls = logoUrlsByKey({ '/src/assets/institutions/hdfc.svg': '/assets/hdfc-abc.svg' });

describe('institution logos', () => {
  it('maps bundled files to registry keys', () => {
    expect(urls).toEqual({ hdfc: '/assets/hdfc-abc.svg' });
  });

  it('draws a known institution with its file', () => {
    expect(
      accountLogo({ type: 'bank', institution: 'HDFC Bank Ltd', name: 'Salary' }, urls),
    ).toEqual({ kind: 'logo', key: 'hdfc', url: '/assets/hdfc-abc.svg' });
  });

  it('draws a known institution without a file as its monogram on its colour', () => {
    expect(accountLogo({ type: 'credit_card', institution: 'Axis', name: 'Magnus' }, urls)).toEqual(
      { kind: 'monogram', key: 'axis', text: 'A', color: '#971A4D' },
    );
  });

  it('draws an unknown institution as initials on a stable colour', () => {
    const a = institutionLogo('Bank of Nowhere', urls);
    expect(a).toMatchObject({ kind: 'monogram', key: null, text: 'N' });
    expect(institutionLogo('bank of nowhere', urls)).toEqual(a);
    expect(
      accountLogo({ type: 'wallet', institution: null, name: 'Wise wallet' }, urls),
    ).toMatchObject({ kind: 'monogram', text: 'WW' });
  });

  it('gives cash, lent and other assets a type icon', () => {
    expect(accountLogo({ type: 'lent', institution: 'HDFC', name: 'Ravi' }, urls)).toEqual({
      kind: 'type',
      type: 'lent',
    });
  });

  it('makes initials from up to two words', () => {
    expect(initials('Emirates Islamic')).toBe('EI');
    expect(initials('the co-op bank')).toBe('CO');
    expect(initials('  ')).toBe('?');
  });
});

describe('heroLook (UX_PLAN U10)', () => {
  const account = (type: string, institution: string | null, hideBalance = false) => ({
    type,
    institution,
    name: 'Savings',
    hideBalance,
  });

  it('uses the registry colour, or the fallback colour, for banks, cards and wallets', () => {
    const hdfc = heroLook(account('bank', 'HDFC Bank'));
    expect(hdfc.kind).toBe('brand');
    expect(hdfc).toEqual(heroLook(account('credit_card', 'HDFC')));
    const unknown = heroLook(account('wallet', 'Bank of Nowhere'));
    expect(unknown).toMatchObject({
      kind: 'brand',
      color: expect.stringMatching(/^#[0-9A-F]{6}$/i),
    });
  });

  it('is plain for cash, lent and other assets, and for a hidden balance', () => {
    for (const type of ['cash', 'lent', 'other']) {
      expect(heroLook(account(type, null))).toEqual({ kind: 'plain' });
    }
    expect(heroLook(account('bank', 'HDFC Bank', true))).toEqual({ kind: 'plain' });
  });
});
