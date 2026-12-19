import { EXPORT_TABLES } from '@mm/core';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { createAccount } from './helpers';

// Phase 7.3: the investment tables' constraints (migration 0005), and the backup's table list
// checked against the live schema. Synthetic data only.

const T = '2026-12-01T00:00:00.000Z';

const run = (sql: string, ...binds: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...binds)
    .run();

/** The error message of a statement that should fail (or '' if it succeeded). */
async function failure(sql: string, ...binds: unknown[]): Promise<string> {
  try {
    await run(sql, ...binds);
    return '';
  } catch (e) {
    return String(e instanceof Error ? e.message : e);
  }
}

const instrument = (id: string, type: string, symbol: string | null, amfi: string | null) =>
  run(
    `INSERT INTO instruments (id, type, name, symbol, amfi_code, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    id,
    type,
    `Instrument ${id}`,
    symbol,
    amfi,
    T,
    T,
  );

const folio = (id: string, instrumentId: string, platform: string) =>
  run(
    `INSERT INTO folios (id, instrument_id, platform, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`,
    id,
    instrumentId,
    platform,
    T,
    T,
  );

const trade = (
  id: string,
  kind: string,
  quantity: number | null,
  amount: number,
  adjustmentKind: string | null = null,
) =>
  run(
    `INSERT INTO trades (id, folio_id, date, kind, adjustment_kind, quantity, price, amount, created_at, updated_at)
     VALUES (?, 'f-mf', '2026-12-01', ?, ?, ?, NULL, ?, ?, ?)`,
    id,
    kind,
    adjustmentKind,
    quantity,
    amount,
    T,
    T,
  );

beforeEach(async () => {
  for (const table of ['trades', 'prices', 'folios', 'transactions', 'instruments', 'accounts']) {
    await run(`DELETE FROM ${table}`);
  }
  await instrument('i-mf', 'mf', null, '100001');
  await instrument('i-eq', 'equity', 'TESTCO', null);
  await folio('f-mf', 'i-mf', 'Groww');
});

describe('instruments', () => {
  it('needs an NSE symbol for equity and an AMFI code for a fund', async () => {
    expect(
      await failure(`INSERT INTO instruments (id, type, name, created_at, updated_at)
      VALUES ('x', 'equity', 'No symbol', '${T}', '${T}')`),
    ).toMatch(/instruments_identifier_check/);
    expect(
      await failure(`INSERT INTO instruments (id, type, name, symbol, created_at, updated_at)
      VALUES ('x', 'mf', 'Symbol only', 'ABC', '${T}', '${T}')`),
    ).toMatch(/instruments_identifier_check/);
    expect(
      await failure(`INSERT INTO instruments (id, type, name, symbol, created_at, updated_at)
      VALUES ('x', 'bond', 'Bond', 'ABC', '${T}', '${T}')`),
    ).toMatch(/instruments_type_check/);
  });

  it('keeps symbols and AMFI codes unique among instruments that are not deleted', async () => {
    expect(
      await failure(`INSERT INTO instruments (id, type, name, symbol, created_at, updated_at)
      VALUES ('x', 'equity', 'Again', 'TESTCO', '${T}', '${T}')`),
    ).toMatch(/UNIQUE/);
    expect(
      await failure(`INSERT INTO instruments (id, type, name, amfi_code, created_at, updated_at)
      VALUES ('x', 'mf', 'Again', '100001', '${T}', '${T}')`),
    ).toMatch(/UNIQUE/);
    await run(`UPDATE instruments SET deleted_at = ? WHERE id = 'i-eq'`, T);
    await instrument('i-eq2', 'equity', 'TESTCO', null);
  });
});

describe('folios', () => {
  it('allows one folio per instrument and platform, case-insensitively', async () => {
    expect(
      await failure(`INSERT INTO folios (id, instrument_id, platform, created_at, updated_at)
      VALUES ('x', 'i-mf', 'groww', '${T}', '${T}')`),
    ).toMatch(/folios_instrument_platform_idx/);
    await folio('f-mf-2', 'i-mf', 'Earlier app');
    expect(
      await failure(`INSERT INTO folios (id, instrument_id, platform, status, created_at, updated_at)
      VALUES ('y', 'i-mf', 'Other', 'closed', '${T}', '${T}')`),
    ).toMatch(/folios_status_check/);
  });

  it('needs an existing instrument', async () => {
    expect(
      await failure(`INSERT INTO folios (id, instrument_id, platform, created_at, updated_at)
      VALUES ('x', 'missing', 'Groww', '${T}', '${T}')`),
    ).toMatch(/FOREIGN KEY/);
  });
});

describe('trades', () => {
  it('accepts buys (units pending allowed), openings, sells and signed adjustments', async () => {
    await trade('t1', 'opening', 9_018_416, 584_934_46);
    await trade('t2', 'buy', null, 5_000_00); // units pending
    await trade('t3', 'buy', 12_345, 1_000_00);
    await trade('t4', 'sell', 1_000, 150_00);
    await trade('t5', 'adjustment', 9_000, 0, 'split');
    await trade('t6', 'adjustment', 0, -2_500_00, 'demerger');
  });

  it('rejects trades that break the rules', async () => {
    expect(
      await failure(`INSERT INTO trades (id, folio_id, date, kind, quantity, amount, created_at, updated_at)
      VALUES ('x', 'f-mf', '2026-12-01', 'sell', NULL, 100, '${T}', '${T}')`),
    ).toMatch(/trades_quantity_check/);
    expect(
      await failure(`INSERT INTO trades (id, folio_id, date, kind, quantity, amount, created_at, updated_at)
      VALUES ('x', 'f-mf', '2026-12-01', 'opening', 0, 100, '${T}', '${T}')`),
    ).toMatch(/trades_quantity_check/);
    expect(
      await failure(`INSERT INTO trades (id, folio_id, date, kind, quantity, amount, created_at, updated_at)
      VALUES ('x', 'f-mf', '2026-12-01', 'buy', 1000, 0, '${T}', '${T}')`),
    ).toMatch(/trades_amount_check/);
    // An adjustment needs its kind, and only an adjustment may have one.
    expect(
      await failure(`INSERT INTO trades (id, folio_id, date, kind, quantity, amount, created_at, updated_at)
      VALUES ('x', 'f-mf', '2026-12-01', 'adjustment', 1000, 0, '${T}', '${T}')`),
    ).toMatch(/trades_adjustment_kind_check/);
    expect(
      await failure(`INSERT INTO trades (id, folio_id, date, kind, adjustment_kind, quantity, amount, created_at, updated_at)
      VALUES ('x', 'f-mf', '2026-12-01', 'buy', 'split', 1000, 100, '${T}', '${T}')`),
    ).toMatch(/trades_adjustment_kind_check/);
    // An adjustment that changes nothing.
    expect(
      await failure(`INSERT INTO trades (id, folio_id, date, kind, adjustment_kind, quantity, amount, created_at, updated_at)
      VALUES ('x', 'f-mf', '2026-12-01', 'adjustment', 'correction', 0, 0, '${T}', '${T}')`),
    ).toMatch(/trades_quantity_check/);
    expect(
      await failure(`INSERT INTO trades (id, folio_id, date, kind, quantity, amount, charges, created_at, updated_at)
      VALUES ('x', 'f-mf', '2026-12-01', 'buy', 1000, 100, -1, '${T}', '${T}')`),
    ).toMatch(/trades_charges_check/);
    expect(
      await failure(`INSERT INTO trades (id, folio_id, date, kind, quantity, amount, created_at, updated_at)
      VALUES ('x', 'missing', '2026-12-01', 'buy', 1000, 100, '${T}', '${T}')`),
    ).toMatch(/FOREIGN KEY/);
  });
});

describe('prices', () => {
  it('keeps one live, positive price per instrument (SPEC v0.17)', async () => {
    await run(
      `INSERT INTO prices (id, instrument_id, date, price, source, created_at, updated_at)
      VALUES ('p1', 'i-mf', '2026-12-17', 964_442, 'sheet', ?, ?)`,
      T,
      T,
    );
    // A second live price is refused, on another date too…
    expect(
      await failure(`INSERT INTO prices (id, instrument_id, date, price, source, created_at, updated_at)
      VALUES ('p2', 'i-mf', '2026-12-18', 964_000, 'api', '${T}', '${T}')`),
    ).toMatch(/UNIQUE/);
    // …but soft-deleted ones don't count.
    await run(
      `INSERT INTO prices (id, instrument_id, date, price, source, created_at, updated_at, deleted_at)
      VALUES ('p5', 'i-mf', '2026-12-10', 960_000, 'api', ?1, ?1, ?1)`,
      T,
    );
    expect(
      await failure(`INSERT INTO prices (id, instrument_id, date, price, source, created_at, updated_at)
      VALUES ('p3', 'i-mf', '2026-12-18', 0, 'api', '${T}', '${T}')`),
    ).toMatch(/prices_price_check/);
    expect(
      await failure(`INSERT INTO prices (id, instrument_id, date, price, source, created_at, updated_at)
      VALUES ('p4', 'i-mf', '2026-12-18', 1, 'yahoo', '${T}', '${T}')`),
    ).toMatch(/prices_source_check/);
  });
});

describe('transactions', () => {
  it('requires an instrument on investments and redemptions, and accepts one on income', async () => {
    const { id: bank } = await createAccount();
    const insert = (id: string, type: string, instrumentId: string | null) =>
      run(
        `INSERT INTO transactions (id, date, type, account_id, currency, amount, instrument_id, created_at, updated_at)
         VALUES (?, '2026-12-01', ?, ?, 'INR', 100, ?, ?, ?)`,
        id,
        type,
        bank,
        instrumentId,
        T,
        T,
      );
    await insert('tx1', 'investment', 'i-mf');
    await insert('tx2', 'redemption', 'i-eq');
    await insert('tx3', 'income', 'i-eq'); // a dividend
    await insert('tx4', 'income', null);
    for (const type of ['investment', 'redemption']) {
      expect(
        await failure(
          `INSERT INTO transactions (id, date, type, account_id, currency, amount, created_at, updated_at)
         VALUES ('x-${type}', '2026-12-01', '${type}', '${bank}', 'INR', 100, '${T}', '${T}')`,
        ),
      ).toMatch(/transactions_instrument_check/);
    }
    // A trade can point at the transaction that created it.
    await run(
      `INSERT INTO trades (id, folio_id, date, kind, quantity, amount, transaction_id, created_at, updated_at)
      VALUES ('t-link', 'f-mf', '2026-12-01', 'buy', NULL, 100, 'tx1', ?, ?)`,
      T,
      T,
    );
  });
});

describe('backup table list (EXPORT_TABLES)', () => {
  /** Tables a backup leaves out on purpose (see packages/core backup.ts). */
  const NOT_EXPORTED = new Set(['job_runs', 'd1_migrations']);

  it('lists every data table, each after the tables it references', async () => {
    const { results } = await env.DB.prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'`,
    ).all<{ name: string }>();
    const tables = results.map((r) => r.name).filter((n) => !NOT_EXPORTED.has(n));
    expect([...tables].sort()).toEqual([...EXPORT_TABLES].sort());

    const order = new Map<string, number>(EXPORT_TABLES.map((t, i) => [t, i]));
    const seen: string[] = [];
    for (const table of EXPORT_TABLES) {
      const fks = await env.DB.prepare(`SELECT "table" AS parent FROM pragma_foreign_key_list(?)`)
        .bind(table)
        .all<{ parent: string }>();
      for (const { parent } of fks.results) {
        expect(order.get(parent), `${table} → ${parent}`).toBeLessThan(order.get(table)!);
        seen.push(`${table}→${parent}`);
      }
    }
    // Guard against a vacuous pass: the references the schema is known to have were all read.
    expect(seen).toEqual(
      expect.arrayContaining([
        'transactions→accounts',
        'transactions→instruments',
        'transaction_labels→transactions',
        'folios→instruments',
        'trades→folios',
        'trades→transactions',
        'prices→instruments',
      ]),
    );
  });
});
