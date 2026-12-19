---
name: kite-fix
description: Fix the stock holdings the Kite check can't resolve (splits, bonuses, demergers, mergers, stocks new in Kite or gone from it) by writing the right rows to the production database, after a backup. The owner runs /kite-fix and pastes the check page's "Copy for the agent" text.
argument-hint: '[the text from Copy for the agent]'
disable-model-invocation: true
---

# /kite-fix: make the app match Kite after a corporate action

Kite (Zerodha) holds the true stock quantities and costs (SPEC §6.6 "Stock check against Kite",
v0.19–v0.20). The check page's **Needs an agent session** lists what the app can't fix itself; the
owner pasted it below. Fix each item directly in the production D1 database, following the steps.
The owner authorised this, but production writes still need a backup first (R7), and the action
and exact rows are shown to the owner before anything is written.

The pasted items:

$ARGUMENTS

If nothing was pasted, ask the owner to open the Kite check (Portfolio → Check with Kite), tap
**Copy for the agent** and paste the text.

## Rules

- Nothing from production goes into the repository, a commit, or anywhere outside this machine
  (R10). SQL files, query results and database copies go in the session's scratchpad only and are
  deleted at the end.
- Never edit or delete an imported trade (`import_batch_id` set) or a trade linked to a
  transaction. Fix a holding by adding rows. Never create `transactions` rows: money moving
  through an account is recorded by the owner in the app.
- Git is read-only. Change no code; this is a data fix.
- Run wrangler as `pnpm --filter @mm/api exec wrangler …` from the repository root; it isn't
  installed globally. The production database is `money-manager`.
- Look up every corporate action in the company's own filing or the exchange's announcement
  (NSE/BSE): ratio, record date (or ex-date), and for a demerger the published cost split. Don't
  rely on memory (R8). Give the owner the source link.

## Steps

`$SCRATCH` below is this session's scratchpad directory.

1. **Read production, read-only.** For each symbol, find the instrument, its Zerodha folio and
   its trades:

   ```sh
   pnpm --filter @mm/api exec wrangler d1 execute money-manager --remote --json --command "
     SELECT i.id, i.symbol, i.name, i.isin, i.sector, i.archived_at, f.id AS folio_id, f.platform,
            t.id AS trade_id, t.date, t.kind, t.adjustment_kind, t.quantity, t.price, t.amount,
            t.import_batch_id, t.transaction_id, t.notes
     FROM instruments i
     LEFT JOIN folios f ON f.instrument_id = i.id AND f.deleted_at IS NULL
     LEFT JOIN trades t ON t.folio_id = f.id AND t.deleted_at IS NULL
     WHERE i.deleted_at IS NULL AND i.symbol IN ('SYM1','SYM2')
     ORDER BY i.symbol, f.platform, t.date"
   ```

   Units: `quantity` is thousandths of a share (1 share = 1000); `amount` (cost) is paise; `price`
   is ten-thousandths of a rupee. A holding is its trades summed in date order: buys, openings
   and adjustments add their quantity and amount; a sell removes its share of the cost at the
   weighted average.

2. **Work out what happened**, by the condition in the pasted text:

   - **Quantity changed with the cost unchanged**: a split or bonus. One `split` or `bonus`
     adjustment on the ex-date: quantity = Kite's − the app's; amount = Kite's cost − the app's
     (0, or a few paise of Kite's rounding). Note `Split 1 → 5` or `Bonus 1 : 1`, with the
     record date.
   - **In Kite, not in the app**: a demerger (below), an IPO allotment or other purchase, or a
     transfer in. For a purchase, create the instrument and Zerodha folio if missing; the owner
     then records the buy with **Invest** in the app, as money left an account. For a transfer
     in, ask the owner.
   - **In the app, not in Kite**: a merger, a sale outside the app, a delisting or a transfer out.
     Merger: a `correction` on the old stock to 0 shares and 0 cost, and a `correction` adding
     the new shares and that same cost to the acquirer (create its instrument and Zerodha folio
     if missing); note the ratio and record date on both. A sale: the owner records it with
     **Redeem**. Delisting or transfer out: ask the owner.
   - **A demerged stock whose quantity differs**: a later split or bonus, or a missed buy. Find
     which, then as above.
   - **Differs on a stock with a sell**: Zerodha's average is first-in-first-out, the app's the
     weighted average; SPEC Q12 is open. Stop, explain the difference and ask the owner.
   - **No Zerodha folio, or several**: ask the owner which folio is the Zerodha one. Renaming a
     folio is done in the app (Edit folio).

   **Demerger** (SPEC v0.19: the app keeps the company's published cost split; Kite keeps the
   parent's full cost and also gives the new shares a cost, so their costs then differ from Kite
   by design and the check lists them as explained):

   - Parent: a `demerger` adjustment on the record date, quantity 0, amount
     −round(parent's cost on the record date × the new company's published percentage).
   - New company: the instrument (symbol, name, ISIN from Kite; a sector from `EQUITY_SECTORS` in
     `packages/core/src/investments.ts`), a Zerodha folio, and a `demerger` adjustment on the same
     date with Kite's quantity and the same amount, positive.
   - Note on both: `Demerger NSE:PARENT → NSE:CHILD: 12.5% of the cost (1:1, record date YYYY-MM-DD)`.

3. **Show the owner** the action, its source link, and each row to add, in rupees and shares, with
   the holding before and after. Write only after they confirm.

4. **Back up production** (R7): `pnpm db:backup`. It writes `backups/<date>[-HHMM].sql`
   (git-ignored).

5. **Write the SQL** in the scratchpad. Ids are UUIDv7 from the app's own generator:

   ```sh
   pnpm --filter @mm/import exec tsx -e "import { newId } from '@mm/core'; console.log(Array.from({ length: 4 }, newId).join('\n'))"
   ```

   Every row gets `created_at` = `updated_at` = the current UTC time as an ISO string
   (`2026-12-19T13:36:00.000Z`) and `deleted_at` NULL. Shapes, all columns named:

   ```sql
   INSERT INTO instruments (id, type, name, symbol, amfi_code, isin, sector, currency, archived_at, notes, import_batch_id, created_at, updated_at, deleted_at)
   VALUES ('<id>', 'equity', 'New Co (India)', 'NEWCO', NULL, 'INE000000099', 'FMCG', 'INR', NULL, NULL, NULL, '<now>', '<now>', NULL);

   INSERT INTO folios (id, instrument_id, platform, folio_number, status, notes, import_batch_id, created_at, updated_at, deleted_at)
   VALUES ('<id>', '<instrument id>', 'Zerodha', NULL, 'active', NULL, NULL, '<now>', '<now>', NULL);

   INSERT INTO trades (id, folio_id, date, kind, adjustment_kind, quantity, price, amount, charges, transaction_id, notes, import_batch_id, created_at, updated_at, deleted_at)
   VALUES ('<id>', '<folio id>', '2026-01-15', 'adjustment', 'demerger', 10000, NULL, 50000, NULL, NULL, '<note>', NULL, '<now>', '<now>', NULL);
   ```

   An adjustment needs a non-zero quantity or amount; `adjustment_kind` is one of `split`, `bonus`,
   `demerger`, `correction`; `price` stays NULL. An instrument is archived (`archived_at`) only
   when the owner asks and its holding is 0.

6. **Try it on a copy** of the backup first:

   ```sh
   sqlite3 "$SCRATCH/trial.db" < backups/<backup>.sql
   sqlite3 "$SCRATCH/trial.db" "PRAGMA foreign_keys = ON;" ".read $SCRATCH/fix.sql" "PRAGMA foreign_key_check;" "PRAGMA quick_check;"
   ```

   It must run without an error (a bad reference or a failed check constraint stops it), the
   foreign-key check must print nothing and the quick check `ok`. Query the trial copy and
   confirm each holding now equals Kite's (or, for a demerger, the published split).

7. **Apply** to production:

   ```sh
   pnpm --filter @mm/api exec wrangler d1 execute money-manager --remote --file "$SCRATCH/fix.sql" --yes
   ```

   Then read the rows back with the query from step 1 and check the totals.

8. **Clean up and report.** Delete the scratchpad files (trial database, SQL, query output); keep
   the backup. Tell the owner what was written, per stock, and to run **Check with Kite** again:
   each fixed stock should match, or be listed as explained for a demerger. A new stock gets its
   price from that check, or from Update prices.
