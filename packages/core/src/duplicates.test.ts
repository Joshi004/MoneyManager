import { describe, expect, it } from 'vitest';
import {
  closestFirst,
  duplicateWindow,
  possibleDuplicates,
  type DuplicateDraft,
} from './duplicates';

const txn = {
  id: 't1',
  date: '2026-12-21',
  accountId: 'card',
  counterAccountId: null as string | null,
  amount: 45000,
  refNo: null as string | null,
};
const draft: DuplicateDraft = {
  date: '2026-12-22',
  amount: 45000,
  accountId: 'card',
  counterAccountId: null,
};
const ids = (list: { id: string }[]) => list.map((t) => t.id);

describe('possibleDuplicates (SPEC §6.7, v0.47)', () => {
  it('matches the same reference number whatever the amount, account and date', () => {
    const other = { ...txn, amount: 1, accountId: 'bank', date: '2026-11-01', refNo: 'UTR123456' };
    expect(ids(possibleDuplicates({ ...draft, refNo: ' utr123456 ' }, [other]))).toEqual(['t1']);
    // Shorter than 6 characters is not a reference.
    expect(
      possibleDuplicates({ ...draft, refNo: '12345' }, [{ ...other, refNo: '12345' }]),
    ).toEqual([]);
  });

  it('matches the same amount and account within 2 days, either way', () => {
    expect(ids(possibleDuplicates(draft, [txn]))).toEqual(['t1']);
    expect(ids(possibleDuplicates(draft, [{ ...txn, date: '2026-12-24' }]))).toEqual(['t1']);
    expect(ids(possibleDuplicates(draft, [{ ...txn, date: '2026-12-20' }]))).toEqual(['t1']);
  });

  it('leaves out a date 3 days off', () => {
    expect(possibleDuplicates(draft, [{ ...txn, date: '2026-12-19' }])).toEqual([]);
    expect(possibleDuplicates(draft, [{ ...txn, date: '2026-12-25' }])).toEqual([]);
  });

  it('matches on the counter-account side, both ways', () => {
    // The draft's account is the transaction's destination (a card bill paid from the bank).
    const bill = { ...txn, accountId: 'bank', counterAccountId: 'card' };
    expect(ids(possibleDuplicates(draft, [bill]))).toEqual(['t1']);
    // The draft is a transfer whose destination is the transaction's account.
    const transfer = { ...draft, accountId: 'bank', counterAccountId: 'card' };
    expect(ids(possibleDuplicates(transfer, [txn]))).toEqual(['t1']);
  });

  it('gives none for a null amount, another amount or another account', () => {
    expect(possibleDuplicates({ ...draft, amount: null }, [txn])).toEqual([]);
    expect(possibleDuplicates({ ...draft, amount: 45001 }, [txn])).toEqual([]);
    expect(possibleDuplicates({ ...draft, accountId: 'bank' }, [txn])).toEqual([]);
    expect(possibleDuplicates({ ...draft, accountId: null }, [txn])).toEqual([]);
  });
});

it('never matches a linked entry: its payment is the one the bank knows (SPEC v0.63)', () => {
  const linked = { ...txn, partOfId: 'pay', refNo: 'UTR123456' };
  expect(possibleDuplicates({ ...draft, refNo: 'UTR123456' }, [linked])).toEqual([]);
  expect(ids(possibleDuplicates(draft, [{ ...txn, partOfId: null }]))).toEqual(['t1']);
});

describe('duplicateWindow and closestFirst', () => {
  it('spans ±2 days across a month end', () => {
    expect(duplicateWindow('2026-12-31')).toEqual({ from: '2026-12-29', to: '2027-01-02' });
    expect(duplicateWindow('2026-03-01')).toEqual({ from: '2026-02-27', to: '2026-03-03' });
  });

  it('covers several dates, in any order (an item whose date was changed; a batch)', () => {
    expect(duplicateWindow('2026-12-20', '2026-12-10', '2026-12-15')).toEqual({
      from: '2026-12-08',
      to: '2026-12-22',
    });
  });

  it('orders by distance in days, keeping the given order among equals', () => {
    const list = [
      { id: 'a', date: '2026-12-20' },
      { id: 'b', date: '2026-12-23' },
      { id: 'c', date: '2026-12-22' },
      { id: 'd', date: '2026-12-21' },
    ];
    expect(ids(closestFirst('2026-12-22', list))).toEqual(['c', 'b', 'd', 'a']);
  });
});
