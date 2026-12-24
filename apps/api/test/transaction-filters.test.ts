/**
 * The filters of GET /api/transactions against the shared cases of `packages/core/src/outbox-cases.ts`
 * (Phase 13e). Core's outbox.test.ts runs the same cases on `matchesTransactionQuery`, which filters
 * entries that wait on the device and the lists shown offline: both must give the same rows. The
 * cases are payments as entered; the API reads them from the rows they are stored as.
 */
import { newId, nowIso, storedRows, type Transaction } from '@mm/core';
import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  FILTER_ACCOUNTS,
  FILTER_CASES,
  FILTER_CATEGORIES,
  FILTER_LABELS,
  FILTER_ROWS,
} from '../../../packages/core/src/outbox-cases';
import { accounts, categories, labels, transactionLabels, transactions } from '../src/db/schema';
import { getDb } from '../src/lib/db';
import { api } from './helpers';

beforeAll(async () => {
  const db = getDb(env.DB);
  const now = nowIso();
  const stamps = { createdAt: now, updatedAt: now, deletedAt: null };
  for (const a of FILTER_ACCOUNTS) {
    await db
      .insert(accounts)
      .values({ ...a, ...stamps, openingBalance: 0, openingDate: '2026-01-01' });
  }
  for (const c of FILTER_CATEGORIES) await db.insert(categories).values({ ...c, ...stamps });
  for (const l of FILTER_LABELS) await db.insert(labels).values({ ...l, ...stamps });
  // As the API stores them: a payment with a part is two rows (Phase 15).
  for (const { labels: own, part: _, ...row } of FILTER_ROWS.flatMap(storedRows)) {
    await db.insert(transactions).values(row);
    for (const l of own) {
      await db
        .insert(transactionLabels)
        .values({ ...stamps, id: newId(), transactionId: row.id, labelId: l.id });
    }
  }
});

describe('GET /api/transactions filters as the device does', () => {
  it.each(FILTER_CASES)('$name', async ({ query, expected }) => {
    const params = new URLSearchParams(
      Object.entries(query).map(([key, value]) => [key, String(value)]),
    );
    const res = await api<Transaction[]>('GET', `/transactions?${params}`);
    expect(res.status).toBe(200);
    expect(res.body.map((t) => t.id)).toEqual(expected);
  });
});
