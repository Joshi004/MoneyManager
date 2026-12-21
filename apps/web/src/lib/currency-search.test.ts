import { describe, expect, it } from 'vitest';
import { searchCurrencies } from './currency-search';

const ALL = ['AED', 'EUR', 'GBP', 'INR', 'SGD', 'USD'];

describe('searchCurrencies', () => {
  it('lists everything for an empty query', () => {
    expect(searchCurrencies(ALL, ' ')).toEqual(ALL);
  });
  it('puts codes starting with the query first, then those containing it', () => {
    expect(searchCurrencies(ALL, 'd')).toEqual(['AED', 'SGD', 'USD']);
    expect(searchCurrencies(ALL, 'u')).toEqual(['USD', 'EUR']);
  });
  it('is case-insensitive', () => {
    expect(searchCurrencies(ALL, 'inr')).toEqual(['INR']);
  });
  it('offers a typed 3-letter code that is not listed', () => {
    expect(searchCurrencies(ALL, 'jpy')).toEqual(['JPY']);
  });
});
