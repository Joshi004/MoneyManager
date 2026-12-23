# MoneyManager: Product & Technical Spec

| | |
|---|---|
| **Status** | Draft v0.62 (Phase 7 built; Phase 8 in progress; Milestone F, the UX overhaul, built and awaiting the owner's review) |
| **Last updated** | 2026-12-24 |
| **Owner** | Project owner (sole user) |
| **Related documents** | [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md): build phases, checklists and verification · [UX_PLAN.md](UX_PLAN.md): the UX overhaul (Milestone F, phases U0–U16) · `DESIGN.md`: technical design, created in Phase 1 and kept current by every phase |

> **How to use this document**
> This is the single source of truth for *what* we are building and *how it is meant to work*.
> When the plan changes, update this spec **first**, add a line to the [Changelog](#17-changelog),
> and record the reason in the [Decision log](#15-decision-log). Then change the plan, the design and the code.

---

## 1. Purpose

A personal money manager that replaces two Google Sheets the owner has maintained since 2020, and the phone expense app used alongside them:

1. **Monthly cash sheet**: a balance snapshot per bank on the 1st of each month, plus income, investment and deficit figures.
2. **Portfolio sheet**: stocks and mutual funds, with prices pulled through the `GOOGLEFINANCE` formula.
3. **Expense app**: individual expenses with category and note, logged on the phone since October 2023; its monthly total feeds the cash sheet's *Counted Expense*.

The aim is to know **exactly where the money goes every month**. Every expense is recorded (mostly captured automatically from bank SMS and statements), and at month end the app reconciles the recorded transactions against the real account balances, so any gap is visible and attributed to a specific account.

## 2. Goals and non-goals

### Goals
- **G1: Record all money movement**: expenses, income, transfers, credit-card activity, investments, money lent.
- **G2: Capture automatically, confirm by hand.** Bank SMS and statements are parsed automatically. Nothing auto-captured becomes permanent until the owner confirms it.
- **G3: Month-end tally** that reconciles the ledger with actual balances and shows the *unaccounted* amount per account.
- **G4: Track investments** (Indian stocks and mutual funds) with current prices fetched automatically.
- **G5: Handle multiple currencies** (INR, AED, others as needed), converted automatically to a base currency.
- **G6: Show trends**: spend by category, income vs. expense, savings rate, net worth over time.
- **G7: Keep the full history** since June 2020, imported from the existing sheets.
- **G8: Run entirely on free tiers**, with near-zero maintenance.

### Non-goals (explicitly out of scope)
- ❌ **Live bank or broker APIs**, Account Aggregator, screen-scraping of bank websites. *One planned exception: an owner-started, read-only check of stock holdings against Zerodha Kite (free Personal plan), run only when the owner logs in (v0.7; a check, not the record, v0.11; its differences are matched only when the owner confirms, v0.19).*
- ❌ Any **paid service** (hosting, database, APIs, price data).
- ❌ **Multiple users** or sharing (single user for now; nothing should make adding users impossible later).
- ❌ A native iOS or macOS app (a PWA is enough).
- ❌ Trading, investment advice, tax filing.

## 3. Guiding principles

1. **Free and low-maintenance beats clever.** Prefer managed, always-on, free services with nothing to patch.
2. **The server is the source of truth; the UI caches everything.** The app reads from a local cache and syncs changes on demand. Expected usage is about 5–10 actions a day.
3. **Never delete history.** Accounts, categories and instruments are *closed or archived*, never removed. Past records keep pointing to them.
4. **Every amount has a currency.** Money is stored as **integer minor units** (paise, fils, cents), never as floats.
5. **Each movement is counted once.** Transfers, card bill payments and investments are *not* expenses (see §6.2).
6. **Automation proposes, the owner decides.** Parsers fill in as much as they can and leave the decision to the owner.
7. **No message is lost.** Several capture channels back each other up; deduplication merges the copies.
8. **Data stays private.** Data lives only in the owner's Cloudflare account, on the owner's devices and in the owner's backups. Statement passwords are never stored. Raw personal files are never committed to git.
9. **Build incrementally.** One small, verified phase at a time (see [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)); no feature is built before its phase.

## 4. Users and platforms

| Surface | Use |
|---|---|
| **Mac (browser / installed PWA)** | Main screen for month-end close, statement import, stats, investments |
| **iPhone 15 Pro Max (home-screen PWA)** | Quick-add expense, confirm Inbox items, see this month's spending against the budgets |
| **iPhone Shortcuts automation** | Background capture of bank SMS (no UI) |
| **Mac helpers** | SMS sweep of the Messages database for missed bank SMS, run by hand in the terminal (`pnpm sms:sweep`, v0.29); weekly database backup by `launchd` (no UI) |

**One app, two designs** (v0.30): the iPhone (touch, one hand: a tab bar, sheets) and the Mac (pointer and keyboard: a sidebar, side panels, tables) each get a layout designed for its screen over the same pages and data, not one layout resized. It should look and feel like an app, not a web page. Layout and navigation are in §6.12.

## 5. Feature overview

| # | Feature | Phase (see IMPLEMENTATION_PLAN.md) |
|---|---|---|
| F1 | Accounts (banks, cards, wallets, cash, lent) | 1 |
| F2 | Transactions and ledger with categories | 1 (investment types: 7) |
| F3 | Multi-currency and automatic conversion | 3 (currency fields exist from 1) |
| F4 | Month-end close and tally | 4 |
| F5 | History import from existing sheets | 5 (cash sheet, expense app), 7 (portfolio sheet) |
| F6 | Investments (stocks and mutual funds) | 7–8 |
| F7 | Auto-capture: SMS → pending inbox | 9–10 |
| F8 | Statement import (per-bank and per-card parsers) | 11–12 |
| F9 | Stats (was Reports and trends, v0.30) | 1 (basic), 6, U13 |
| F10 | Backup and export | 2 (backups), 6 (CSV export, Download backup), U2 (message dataset), U15 |
| F11 | Budgets: a monthly limit per category (v0.30) | U5, U6 (UX_PLAN.md) |
| F12 | Message decision log: what was done with every captured message (v0.30) | U2 (UX_PLAN.md) |

Phases named U0–U16 are in [UX_PLAN.md](UX_PLAN.md) (Milestone F, v0.30).

---

## 6. Functional spec

### 6.1 F1: Accounts

- **Types:** `bank`, `credit_card`, `wallet` (Paytm, Amazon Pay, …), `cash`, `lent` (money owed to the owner), `other`.
- **Fields:** name, type, institution, **currency**, last-4 digits (used to match SMS and statements), **cards** (v0.24, below), the **names on the account** as banks print them (v0.23: a payment to or from one of them is suggested as a transfer between own accounts, §6.7), opening balance and date, status (`active` / `closed`), closed date, notes.
- **Cards** (v0.24): a `bank` account lists the last 4 digits of each of its **debit cards**, each with an optional name (e.g. "NEO BIZ"). A debit card is not an account: it has no balance of its own, and a payment with it is money leaving its bank account. Some banks name only the card in an SMS (Mashreq: "Debit Card ending 3164"), so the card's digits are how the message finds its account. A `credit_card` account uses the same list for add-on or replaced cards. Other account types have no cards.
  - **Closing a card** (v0.26): a card that is blocked or replaced is marked **closed**, not removed. It stays on the account, so older messages and records still find the account, and an SMS that still arrives for it is flagged (§6.7). The account's row counts only open cards. A card closed before anything was recorded with it is simply not added.
- **No shared digits** (v0.24): within one institution, no two active accounts may share digits (an account's last 4 or a card, closed cards included), so a message always matches one account. Accounts without an institution aren't compared.
- **Grouping** (v0.24): accounts are listed in groups by type, in the order Bank accounts, Credit cards, Wallets, Cash, Lent, Other assets, each group with its total in the base currency. The account pickers use the same groups.
- **Credit cards are liabilities.** Their balance is negative (amount owed).
- **Opening balance and date:** an account's balance is its opening balance plus the effect of every confirmed transaction dated **on or after** the opening date. A transaction dated **before** the opening date is rejected with a clear error.
- **Reset balance** (v0.54; until then **Update value**, v0.21, a label `other` accounts keep): when the app's balance is wrong, the owner sets the right balance on a date (today by default) with a **reason**, which is required. The app shows in words what it will record before saving ("Starting balance corrected by ₹A. ₹B recorded as unaccounted spending."), and Undo in the toast takes it back (refused if either part changed since). In the account's currency, the difference has up to two parts:
  - **The starting balance is off.** The month tally opens from the previous month's actual balance when there is one (§6.4), while the present balance is the opening balance plus every transaction. The two are compared at the account's **latest actual balance** in any month before the date's (v0.56; before, only the previous month's): where they disagree at that month's end, the account's **opening balance** is corrected by that amount. The present balance becomes right. No spending, income, stats or closed figure changes, and no month that opens from an actual balance does; an open month that has none before it (January, while December isn't closed) then opens from the right balance instead of the wrong one. An account without any earlier actual balance has no such part.
  - **The rest** is one adjustment dated that day, with the reason as its note: on a bank, card, wallet, cash or lent account an `expense` (balance too high) or `income` (too low) in **"Unaccounted"**, exactly as a month-end gap (§6.4), so it shows in reports and the month then closes without it (v0.56: it covers everything since that latest actual balance); on an `other` account the change of its value, in the system category **"Value change"**: never income or spending (§6.9). It reaches net worth, and the month's market gain through Asset Value (§6.4).
  - **An account never checked before** (no actual balance, no adjustment, no locked live month): the owner chooses **Correct the starting balance** (preselected) or **Record as unaccounted**, so that a new card's existing debt doesn't become this month's spending.
  - **The first check of an imported account** (v0.59): an imported month-end balance is a figure from the cash sheet, not a check. An account counts as checked only through a live month: an actual balance entered in one, a reset or gap entry, or a locked live month. Every month up to the last imported one counts as imported, also the one before the sheet begins, whose balances the import stores as its start. Until then the sheet asks the same question, with **Correct the starting balance** preselected, and gives the reason with its figures: what the cash sheet had at the end of its last month, and what the typed balance means it was. The choice sets the account's **live starting balance**: the app's balance on the date is the typed one, no transaction is recorded, and the first live month opens from the corrected figure, so its close shows no gap from it. From then on the account counts as checked. The sheet's own figure stays with its month: no figure of an imported month changes, and running the history import again keeps the correction. In the imported month itself (its last days) a reset sets the same starting balance, as long as no live month has checked the account. Undo restores the earlier state exactly, and is refused once a live month was locked.
  - **Months:** a date in a locked live month is refused, naming the month. In an imported month only the starting balance can be corrected; the sheet's balance is never changed. Imported months never block a corrected start (v0.43); a locked live month blocks it only when the account has no actual balance for the month before it, since only then would its opening be recomputed. An open live month up to that latest actual balance blocks it too when it opens from the opening balance and has an actual balance of its own (v0.56): its gap would disappear without a trace. So does an open live month up to it with a gap that isn't recorded yet (v0.58): that money is the month's gap, not a wrong start, and correcting the start for it would leave the balance wrong once the gap is recorded.
  - **Months still open in between** (v0.56): the app can't tell which month missing money belongs to, so all of it counts in the date's month. The sheet says so and links to the first of those months, but doesn't block. If the owner closes that month afterwards, its gap is recognised as already covered and moved there, so the money counts once (v0.58, §6.4 *A gap already covered*).
  - A credit card is typed and shown as outstanding, as in the month close. The adjustment can be edited or deleted like any transaction. It isn't an actual (month-end) balance: those are recorded in the month close only. Closed accounts and accounts whose balance is hidden have no Reset balance.
- **Logo** (v0.30, D7): an account's institution decides its logo. Logo files are downloaded once from public-domain or CC0 sources (Wikimedia Commons, Simple Icons) or the institution's own site icon, or **provided by the owner** (v0.52), and bundled with the app as small images (128 px, at most 20 kB each), each listed with its source; a fund house or card issuer without its own file uses its parent bank's; an institution without a file gets a coloured monogram, and cash, lent and other assets a type icon. The device keeps them after the first visit. Logos are never fetched while the app runs, so the app works offline and no third party learns which banks are used.
- **Account card and page** (v0.30, U10): an account is shown as a card (logo, name, last 4 digits, balance, and the base-currency value when its currency differs) wherever accounts appear, pickers included. Credit cards show what's outstanding as a positive amount. Each account has its own page (`/accounts/:id`): its card, its balance month by month, its latest transactions, its debit cards, and its actions (add, transfer, Reset balance, Statement, edit, close).
  - **How it reads** (v0.40): the institution as typed, the last 4 digits as "··4321" (as in the Add form and the transaction rows) and the number of open cards. A credit card reads **"Outstanding ₹X"** while it owes (₹0 when paid off) and **"In credit ₹X"** when overpaid; totals still subtract what it owes. A foreign account shows "≈ ₹…" in the base currency at the current rate under its own balance ("No rate yet" without one).
  - **The list** (v0.40): a summary line **"Cash ₹A · Card debt ₹B"** over the open accounts whose balance is shown: Cash is the bank, wallet and cash accounts, Card debt what the credit cards owe (a card in credit lowers it), both in the base currency at current rates, "≈" when a foreign account is in them; accounts without a rate are left out with a note. Lent money and other assets stay in their groups (Net worth has the full picture). Each group shows its subtotal, the card group as "Outstanding".
  - **The page's actions** (v0.40): **Add** (a transaction on this account), **Transfer** (from it) or, on a credit card, **Pay bill** (a transfer to it, from the last account used for transfers), **Reset balance** (**Update value** on an `other` account) and, on a bank or card account, **Statement** (v0.54, opens Import statement for it, §6.8); a ⋯ menu holds **Edit account** and **Close account** (confirmed). A closed account shows "Closed on ‹date›" with **Reopen account** instead of the actions. Each open debit card has **Close card**, which acts at once with Undo (a closed card is kept, so nothing is lost); reopening a card is done in Edit. The edit form no longer holds Reset balance, Close or Reopen.
  - **Balance at month-end** (v0.40): the last 12 months; each month shows its closed figure (the month close's snapshot) when there is one, else the ledger's balance at the month's last day (opening balance plus confirmed transactions up to that day); the current month shows today's balance; months before the account opened are empty. None for an account whose balance is hidden.
  - **A closed account's card** (v0.49, U16) is neutral at the top of its page: the card colour instead of the institution's, its logo as it is, name and balance muted, with the **Closed** badge and the "Closed on ‹date›" banner.
  - **On the Mac** (v0.40): the grouped list on the left and the selected account's page on the right; ↑/↓ and `j`/`k` move through the list (one Back leaves that walk); a newly added account is selected. Phones and tablets open the account's page on its own. Net worth's balances are the same account cards and open the account's page.
- **Closing an account** hides it from active lists and quick-add. All its past transactions, snapshots and reports stay intact. A closed account can be reopened.
- Accounts known today: **PNB, HDFC, Axis, SBI, Mashreq (AED)**, Other banks & wallets (the sheet's "Wallets/Other": banks and wallets outside the tracked accounts), Lent. Credit cards: *to be listed* (see §14). In the sheet, the HDFC and Axis columns include their cards' dues; in the app each card is its own account from go-live (§6.5).

### 6.2 F2: Transactions and ledger

Every money movement is a transaction of one of these kinds:

| Kind | Example | Counts as spending? | Effect |
|---|---|---|---|
| `expense` | Swiggy ₹450 on the HDFC card | ✅ Yes | Reduces the account (or increases card debt) |
| `income` | Salary, interest, dividend, cashback | No (income) | Increases the account |
| `transfer` | HDFC → Axis; Mashreq AED → HDFC INR | ❌ No | Moves value between two own accounts |
| card payment | HDFC bank pays the HDFC credit card bill | ❌ No | A transfer that reduces card debt |
| `investment` | SIP ₹10k into a mutual fund; buying shares | ❌ No | Moves cash into a holding and records the buy (§6.6) |
| `redemption` | Selling shares or MF units into a bank | ❌ No | Moves a holding back into cash and records the sell (§6.6) |
| lend / repay | A friend borrows ₹25,000 / pays it back | ❌ No | Moves value to or from the `lent` account |
| `refund` | Amazon return | Reduces spending | Reverses (part of) an expense |
| adjustment | A month-end gap that can't be explained, or a balance set with Reset balance (§6.1) | ✅ Yes, as "Unaccounted"; on an `other` account ❌ No, as "Value change" | Recorded during month-end close (§6.4) or with Reset balance |

> **Implementation note:** card payments, lending and repayments are stored as `transfer`s between own accounts. The UI offers them as shortcuts and labels them by the account types involved. An adjustment is stored as an `expense` (or `income`, if the gap is the other way) in the system category **"Unaccounted"**, flagged as an adjustment, so gaps stay visible in reports.

**Transaction fields:** date and time, type, account (plus counter-account and counter-amount for transfers), amount in the account's currency, original amount and currency (if different), FX rate, base-currency amount, category (expenses and income), merchant or payee, note, labels, location (optional: latitude and longitude captured with an SMS, v0.23; how it is shown is open, Q13), reference number (UPI, card, cheque), **source** (`manual`, `sms`, `email`, `statement`, `import`), **status** (`pending`, `confirmed`, `ignored`), links to the raw source records.

**Categories:**
- Two levels (category → optional sub-category), editable.
- Archived rather than deleted.
- A starter set is seeded (Food, Groceries, Transport, Rent, Utilities, Shopping, Health, Travel, Entertainment, Subscriptions, Family, Gifts & donations, Fees & Charges, …) and refined by the owner. System categories: "Uncategorized" and "Unaccounted".
- **Property** (v0.7): buying or building real estate (plot, shop, house, construction). Real estate is recorded as an expense, never as an asset: the app tracks only what has a known value at any moment.
- **Other** (v0.7): expenses that fit no category, including the expense app's "Other" and uncategorised entries.
- The list stays short: a category is added only when it is clearly needed. Fuller category management is revisited later.
- **Icon and colour** (v0.30, U3): every category has an icon, from a curated set of about 60, and a colour, from twelve of equal lightness. Starter and system categories get defaults; the owner can change both. The colour belongs to a top-level category and its sub-categories share it, so a family reads as one colour on every page and chart; each sub-category can have its own icon, and one without gets an icon suggested from its name, else its parent's (v0.32).
- **"Other" at the sub-category level** (v0.30, D4): pickers end each category's sub-categories with **Other**, which records the parent category itself, shown as "Food › Other". No "Other" rows are created.
- **The same sub-category under several categories** (v0.30, D5): separate sub-categories with the same name (allowed, since names are unique only among active siblings). Pickers and search show each with its parent ("Fuel · Transport"); totals stay per parent.
  - **"Other" is reserved as a sub-category name** (v0.48, U15): adding or renaming a sub-category to "Other" (any case) is refused with "“Other” already means ‹Parent› itself", since the sub-level Other is the parent (D4). Sub-categories called Other made before v0.48 are left alone; the top-level **Other** is unaffected.
  - **Name suggestions** (v0.48, U15): while a sub-category's name is typed, names already used under other categories are offered as "Fuel · Transport" (a tap fills the name); an exact match says "Fuel is also under Transport. They stay separate; pickers show each with its parent."
- **Order** (v0.48, U15): the Categories page has an **Edit** mode with **↑ / ↓** on every row and a drag handle; a top-level category moves with its sub-categories, a sub-category moves within its parent, and system categories stay at the end and don't move. Changes are saved together on **Done** (one request per changed group, all or nothing; if the categories changed meanwhile, "The categories changed. Reload and try again"); **Cancel** discards them. A category restored from the archive goes to the end of its siblings. The order is used wherever a list isn't ordered by amount (Add's picker, Categories, the pickers and search) and as the tie-break among equal rows on Home and Budgets, which keep their order by status and amount (§6.11, §6.12).
- **Categories page** (v0.48, U15): Expense · Income; each top-level category with its sub-categories indented, its icon and colour, and this month's spending and limit ("₹8,200 this month · limit ₹10,000"; income categories show no figure); a category's sheet edits the name, icon, colour and, for a category that can have one (§6.11), its limit; archived categories collapsed.

**Labels** (v0.7): free-text labels on a transaction, any number per transaction, for trips and events (e.g. "Goa trip"). Transactions can be filtered by label. Labels never change totals, so they can be added or removed on a transaction even in a locked month (v0.9). Reports show spending by label (Phase 6, §6.9).

**Add and Edit** (v0.30, UX_PLAN.md U7; replaces the v0.1 quick-add paragraph): amount → category → save. The account (the last one used for that type: expense, income, or a transfer's From; v0.36) and the date (today) are filled in; merchant, note, labels and time are optional.
- **Types** (D3): Expense · Income · Transfer up front. **More** holds Refund, Buy investment and Sell investment. Pay card bill, Lend and Get repaid appear when Transfer is picked. An expense's edit form offers **Record refund**, which prefills a refund with its category, account and merchant. Invest and Redeem also stay on an instrument's page. Editing a transaction of a rarer type always shows its type.
- **Account vs currency** (v0.36): changing the currency chip never changes the account; it records a spend in another currency on the same account (§6.3). To use an account in that currency, pick the account.
- **Amount** (D8): on touch screens, an in-app keypad with + − × ÷ (e.g. 120+45); on the Mac, a text field that also accepts such sums. The result is rounded to the currency's decimals with integer arithmetic (R13).
- **Currency:** a chip on the amount (§6.3).
- **Category:** the top-level categories as icons; tapping one shows only its sub-categories, plus Other (above). Tapping a category that has sub-categories already picks it (shown "Food › Other"), so a sub-category is one more tap (v0.37). Suggested categories come first (from the Inbox, the payee's last category; otherwise the recent ones), the chosen one first among them. On the Mac, a type-ahead search, shown when Add opens.
- **Account and date** are chips that open a picker; they sit above the amount, so they stay in view whatever the categories show (v0.37). A message's time shows on the date chip ("Today, 07:45"). **Details** (merchant, note, labels, time) is collapsed and lists what's filled in ("Swiggy · 1 label").
- **Saving** (v0.37): the save button (**Add expense**, **Save changes**, **Confirm**) is always enabled; pressing it with something missing says what ("Enter an amount", "Choose a category") next to the field.
- **May already be recorded** (v0.47, UX_PLAN.md U7b): while adding (not editing, and not when the form was opened from the Inbox), the form looks for a transaction already in the ledger with the same account on either side (account or counter-account), the same amount and a date within ±2 days: the Inbox's transaction-level match (§6.7), without the reference number, which the form doesn't ask for. When there is one, a line above the save button reads **"May already be recorded: ‹merchant or category› · ‹amount› · ‹date›"** ("and N more" when there are several), and the match opens that transaction (leaving with unsaved input asks first, as usual). Saving is never blocked: two genuine purchases of the same amount on the same day are common.
- **Prefill from a link** (v0.37): `/add` reads `?type=`, `?accountId=`, `?date=`, `?categoryId=`, `?merchant=`, `?folioId=`, `?instrumentId=` and `?returnTo=`; Record refund uses `?merchant=`. A transfer also reads `?toAccountId=` (v0.40, Pay bill on a card's page): it sets the To, and the From default then skips that account.
- **Where it opens** (D13): a sheet over the current screen on the phone (under 640 px), a centred dialog at 640–1023 px, a side panel beside the list from 1024 px. Keys on the Mac: `N` new, Enter save, ⌘Enter save and add another (from any field; v0.50), Esc close. Closed, the form gives the keyboard focus back to what opened it (New, a row).
- A transaction made from a message shows the message, collapsed, under **From message** (§6.7).

**The list** (v0.39, UX_PLAN.md U9): `/transactions` shows one month (or a label's every month, or a Stats drill-down's date range).
- **Day groups**, newest first, with sticky headers. Each header shows the day's net spending in the base currency, in whole units: expenses − refunds, confirmed only, "Value change" left out, from each row's base amount (or its own amount in the base currency), the same rule as Home and Budgets. A list filtered to income shows the day's income instead; a list filtered to transfers, investments or redemptions shows no day totals; a day whose net is zero, or rounds to ₹0 in whole units (under half a rupee), shows nothing (v0.49), and net refunds show as "+₹50" in green.
- **Summary** under the title, for the filtered list: "34 transactions · Spent ₹48,250 · In ₹1,20,000" (whole units; a part that is zero is left out; "· 2 not converted" when rows have no base amount yet).
- **Filters** are chips over the same URL parameters as before (`accountId`, `categoryId`, `type`, `label`, `q`, and the drill-down's `from`, `to`, `kind`, `merchant`), so every link from Home, Stats, Net worth and ⌘K lands on the same filter. A chip reads "Account" until set, then "Account: HDFC" with a ✕. Each opens a sheet: accounts grouped by type with logos (closed ones included); categories as the icon tree, where tapping a category filters by it with its sub-categories and shows them, and tapping a sub-category filters by it; types (Expense, Income, Transfer, Refund, Buy investment, Sell investment); labels. A drill-down range is one chip ("1 Feb 2019 – 28 Feb 2019 · spending · Swiggy") whose ✕ goes back to months; its category, account or label stay as their own chips. **Clear filters** clears them all.
- **Search** (merchant or note): on the phone behind the 🔍 button in the header (shown while a search is set), on the Mac always in the header. `/` focuses it.
- **Sort** by date (default) or by amount, largest first, within the loaded list (`?sort=amount`): sorted by amount the list is flat and each row shows its date.
- **Export CSV** exports the filtered list: in the header's ⋯ menu on the phone and tablet, a header button on the Mac.
- **On the Mac** (from 1024 px): a table (time, description, category, account, amount) with the Edit form beside it in the page, as in the Inbox (§6.7): the selected row is in the URL (`?txn=`), so Back closes the form and a link opens the same view; Save, Delete or Esc close it and return to the row. Keys: `j`/`k` or the arrows move between rows (and switch the open form, asking first when it has changes), Enter opens, Esc closes, `/` searches (Esc in the search leaves it and keeps the search; v0.50). Leaving the page with unsaved changes in the form (Back, the sidebar, ⌘K) asks first, in the Inbox too. `/transactions/:id` still opens the form over any page.

### 6.3 F3: Multi-currency

- Every account has a **currency**; a **base currency** is used for reports: **INR** (confirmed 2026-12-18). Currencies in use: INR, AED, USD; any other currency starts working the first time an account or a spend uses it. Reports can also be viewed in another currency, e.g. AED, each month at its month-end rate (§6.9).
- Each transaction stores three amounts:
  1. **Original**: what the merchant charged (e.g. USD 20.00)
  2. **Account**: what actually left the account (e.g. ₹1,712.40 including forex markup)
  3. **Base**: converted at the rate stored on the transaction, for reports
- **FX rates: latest only, no daily history.** A scheduled job fetches the latest rates once a day from free sources and keeps **one current rate per currency** (updated in place, with the date it was published). Only the base currency and the currencies actually in use are kept; AED is pegged to USD (3.6725), so in practice one rate moves (INR per USD). Primary source: the free currency API on jsDelivr; fallback: Frankfurter (ECB; AED derived through the peg). Rates are stored per USD as exact scaled integers, never floats.
- **The rate lives on the transaction.** When a transaction has a side in another currency, the rate used is stored on the transaction together with its base amount; there is no link to the rates table, and later rate changes never touch it. Editing a transaction keeps its stored rate unless the owner changes it.
- **Which rate:** the latest rate, if it is at most 7 days old. It is shown on the form and can be changed. If there is no recent rate (sources down, or a currency used for the first time and not fetchable), the form asks the owner to enter it. A transaction dated in the past also uses the latest rate (a small error the owner can correct).
- **Picking the currency** (v0.30, U7): the currency of a spend is chosen on the amount's currency chip (the account's currency first, then recent ones, then all); there is no separate "Paid in another currency" option. In another currency the form shows what the amount comes to in the account's currency, with the rate and its date. Picking the account's currency turns the foreign spend off. The conversion rules below are unchanged.
- **Estimated vs actual:** for a foreign spend, the account amount is first estimated from the rate and flagged *estimated*; when the owner enters what was actually charged, it becomes *actual*.
- **Cross-currency transfers** record both sides (amount sent and amount received, each with its base amount), so the rate actually obtained is captured and the conversion difference (§6.4) can be computed.
- **How amounts are shown:** income and spending are converted once, at each transaction's stored rate, and never change afterwards. Balances are shown at the latest rate today, and at the month-end rate for a closed month (§6.4).
- **FX effect:** foreign-currency balances are converted at the month-end rate. The change caused purely by exchange rates (revaluation of foreign balances, plus conversion differences on cross-currency transfers) is shown as its **own line** in the tally, so it never looks like spending or income. Example: AED 10,000 at 23.00 (₹230,000), AED 1,000 spent at 23.10 (₹23,100 counted), AED 9,000 left at 23.30 (₹209,700): the balance fell ₹20,300 while ₹23,100 was spent, so the FX effect is a ₹2,800 gain.
- **Month-end rates** are stored with the month's close (Phase 4): one rate per foreign currency per month, prefilled and editable. History months (Phase 5) use the rate the owner used in the sheet, and imported expenses use the expense app's rate (§6.5); nothing is fetched for them.

### 6.4 F4: Month-end close and tally

The core feature. Once a month the owner runs **Close Month**:

1. The app shows each active account's **expected closing balance** (opening + all confirmed transactions).
2. The owner enters the **actual closing balance** for each account (or accepts one from an imported statement, v0.54: **Import statement** below).
3. The app computes the tally and flags gaps. The owner adds missing transactions, or records what remains as an adjustment in the "Unaccounted" category.
4. The owner **locks** the month. Locked months reject silent edits; changing one requires explicitly unlocking it (with a reason).

**How it is presented** (v0.30, UX_PLAN.md U14): closing a month is a checklist of sections (balances, exchange rates, prices, gaps to explain) that can be done in any order, is saved as it goes, and can be left half-done. A balance that matches is accepted in one tap; a typed balance shows its difference as it is typed. **Lock** becomes available once everything is resolved. After locking, the month's page is the month's review: what happened, key figures against the previous month and the average, why net worth changed (§6.9), spending against the limits (§6.11), and how well the month was tracked. The rules below are unchanged.

**The checklist in detail** (v0.45, UX_PLAN U14):
- *Sections*: **Balances** (one row per account in M that is open at its end or already has an actual balance), **Exchange rates** (only with foreign-currency accounts), **Prices** (only with holdings at M's end) and **Gaps** (always; "Nothing to explain" when there are none). A link `?section=balances|rates|prices|gaps` opens the page at that section; the old `?step=balances` opens Balances, `?step=review` and `?step=lock` open Gaps. On a phone the checklist is full screen (no tab bar, a ✕ to leave, Lock in a bar at the bottom); on the Mac the progress, the live tally and Lock sit in a column beside the sections (§6.12).
- *Saved as you go*: **Matches** saves the expected balance as the actual one at once; a typed balance is saved when Enter is pressed or the field is left; **All remaining match** saves every row still without an actual balance in one request; rates and prices also save per row. A saved row can be changed until the month is locked. While a balance is typed, its difference shows as "₹450 unaccounted" or "₹300 more than expected" (an `other` account: "value up ₹12,000" / "value down …").
- *Import statement* (v0.54): a bank or card row offers **Import statement**, which opens the review (§6.8) for that account and month. When the statement covers the last day of M, and M has ended and is an open live month, the review's last step offers "Use ₹X as ‹Month›'s closing balance", saved as the actual balance with source `statement`. The balance on a day inside the statement's period is the one after the last row booked by that day. It is an offer: a month closes without a statement as before.
- *A gap already covered* (v0.58): money missing in M may already be recorded in a later month, by a balance reset (§6.1) or a gap recorded while M was still open. Recording it in M as well would count it twice. So when an account's gap in M is already inside its first adjustment dated after M, its row and its gap say so and name the entry ("Already covered by the balance reset on 5 Jan (₹300)") instead of offering Find it and Record. When the entry holds at least the gap, with the same sign, one action **moves it to M**: the gap is recorded in M with the entry's reason, and the entry is deleted, or reduced to what is left of it (₹100 of ₹400 stays on 5 January). Both happen together, with Undo, and only when the owner presses it; the balance after the entry's day doesn't change. Otherwise, or when the entry's month is locked, the row links to the entry or the month and says what to do first. Undo is refused when either entry was changed since. A gap isn't covered when the account's starting balance was already corrected to M's actual balance.
- *Credit cards* are asked for the **outstanding** amount, as a positive figure ("Expected outstanding ₹38,500"), and saved as the negative balance; a typed minus means the card is in credit. Other accounts take the balance as it is.
- *A gap* on a Total Cash account offers **Find it** first (Add, prefilled with the account and M's last day, opened over the checklist and back to it on save) and **Record as unaccounted** second, which asks for a **reason** (1–200 characters) kept in the adjustment's note ("Month-end gap, November 2026: ‹reason›"). A gap on an `other` account is its change in value: **Record value change** in one tap, no reason (it is neither income nor spending).
- *Lock* in the checklist is enabled once every balance, rate and price is in, no gap is left open and no foreign transaction lacks a base amount; it opens a small sheet with **Notes (optional)**. The API's lock rule (below) is unchanged and still allows a gap to stay open; only the checklist asks for every gap to be resolved, since one is always resolvable in one step.
- *The review* of a locked live month compares M with M−1 and with the **average of the 12 months before M** that have figures (no average with fewer than 3), all from the monthly report's figures (§6.9) so every month uses the same definitions; why net worth changed is the month's bridge (§6.9). **Biggest changes**: the 3 top-level categories whose spending changed most against M−1, each by at least 1 % of M's spending. **Unusual**: categories at 1.5× or more of their 12-month average and at least 1 % of M's spending above it (at most 3; one with no spending in the months before is "new"), and the month's 3 largest expenses (confirmed, not adjustments), one in an unusual category noting "2.1× the usual for Travel". **Budgets**: how many categories with a limit stayed within it and those over it (§6.11); with no limit in M, "No limits were set". **Tracking**: Unaccounted (recorded + unexplained) and its share of spending, and how many accounts **matched without an adjustment** (an actual balance equal to the expected one and no adjustment on the account in M; the app doesn't keep the first balance typed). The sentence uses fixed, neutral templates: "You saved ₹62,000 (31 % of income)." / "You spent ₹12,000 more than you earned." / "No income was recorded; spending was ₹8,000.", then "Net worth rose ₹1,85,000, mostly from market gains." (the largest part of the bridge with the change's sign; "mostly" when it is at least half of the change, "led by" otherwise; when spending more than was earned drove a fall, which the first sentence already says, the clause reads "mostly because of that" or "partly because of that", v0.46). No praise or blame words.

**Per-account reconciliation**
```
Expected closing = Opening + Σ confirmed transactions in the month
Unaccounted      = Expected closing − Actual closing      → shows which account is "leaking"
```

**Overall tally (base currency)**
```
Total Cash        = Σ (bank + wallet + cash + lent balances) − credit-card debt
Implied outflow   = Opening Total Cash + Income − Closing Total Cash      (the sheet's "Total Reduction")
Implied spend     = Implied outflow − Net invested + FX effect
Counted expense   = Σ confirmed expenses − refunds   (includes gaps recorded as "Unaccounted")
Unaccounted spend = Implied spend − Counted expense                      → target: close to 0
```

**Precise definitions** (used by the tally code and its tests)
- Month M covers transactions whose local calendar date falls from the 1st to the last day of M.
- *Accounts in M*: every account opened on or before M's last day and not closed before M's first day. The **Total Cash accounts** are those of type bank, wallet, cash, lent and credit_card. Accounts of type `other` are reconciled the same way but sit **outside** Total Cash.
- *Net invested* = base amount of `investment`s from Total Cash accounts − base amount of `redemption`s into Total Cash accounts (v0.12), plus base amount of transfers from Total Cash accounts into `other` accounts − base amount received by Total Cash accounts from `other` accounts. Until Phase 7, SIPs were recorded as transfers to an `other` account such as "Investments" (v0.6); from Phase 7 a buy is an `investment`, and transfers to `other` accounts remain for assets outside the portfolio.
- *Income* and *Counted expense* in the tally count only transactions on Total Cash accounts, at their stored base amounts.
- *Opening balance* of an account for M = its actual closing snapshot for M−1 if one exists; otherwise its opening balance plus the effect of all confirmed transactions before M.
- *Expected closing* = opening + effect of M's confirmed transactions. *Unaccounted (account)* = expected − actual, in the account's currency, converted at M's month-end rate.
- *FX revaluation* of a foreign-currency account = expected closing × M's month-end rate − opening × the previous month-end rate − Σ base amounts of M's transactions on that account (signed by their effect). Base-currency accounts have none.
- *Month-end prices* (v0.17, Phase 8.7): one per instrument held at M's end, stored with M's close, prefilled with its price for M's last day (the latest close or NAV on or before it) from the price sources, and editable until M is locked. They value the holdings in Asset Value.
- *Month-end rates*: one per foreign currency, stored with M's close, prefilled with the rate for M's last day from a dated source (the latest rate if that fails), and editable. The *previous month-end rate* is M−1's stored rate; when M−1 has no close, an opening rate (M−1's last day, editable) is stored with M's close instead. A month that hasn't ended (the current month's draft) uses the latest stored rate and fetches a rate only when none is stored; nothing is saved for it (v0.41), so the draft and today's net worth use the same rates.
- *Previous Asset Value* = M−1's stored Asset Value when M−1 is locked, else 0. The `other` accounts' opening values are added to it when M−1's figure doesn't count them (an imported month: the sheet's portfolio only) and, from v0.41, for an `other` account opened during M, so the value it started with isn't counted as market gain.
- *Net invested in other assets* (v0.41) = the part of Net invested made of transfers between Total Cash and `other` accounts. Kept with the tally so the month's market gain splits into the investments' part and the other assets' part (§6.9).
- *Conversion difference* of a cross-currency transfer = base amount received − base amount sent.
- *FX effect* = Σ FX revaluation + Σ conversion differences (positive = gain).
- Identity, checked by tests: Σ per-account unaccounted (in base currency) over the Total Cash accounts = overall unaccounted spend, up to rounding.

**Gaps and locking**
- *Record gap as Unaccounted* creates an `expense` (expected > actual) or `income` (expected < actual) for the gap on that account, in the "Unaccounted" category, flagged as an adjustment, dated M's last day and valued at M's month-end rate. An optional reason (v0.45, up to 200 characters) is appended to its note: "Month-end gap, ‹Month›: ‹reason›". On an `other` account the gap is the change of its value, so it is recorded the same way in "Value change" instead (v0.21), and counts as neither income nor spending.
- Only a month that has ended can be locked. Locking needs an actual balance for every account in M that is still open at month end, a month-end rate for every foreign currency, a month-end price for every instrument held at M's end (v0.21), and no foreign transaction without a base amount. Locking stores the tally's figures, so later rate changes never alter them.
- A locked month rejects creating, editing or deleting any transaction dated in it (an edit checks both the old and the new date), changes to its actual balances and rates, and changes to an account's opening balance or opening date that would alter it (imported months don't block these: v0.43, §6.5; Reset balance has a narrower rule: §6.1). Unlocking requires a reason; every unlock is kept in a log, and the stored figures are recomputed at the next lock. Labels are the exception: they can change in a locked month (§6.2). Imported months follow their own rule (§6.5).

**Legacy metrics** are still computed, so the history since June 2020 stays continuous with the old sheet. The formulas below were checked against every row of the sheet and confirmed by the owner (v0.7, Q4):

| Sheet column | In the sheet | In the app (live months) |
|---|---|---|
| Total Cash | PNB + HDFC + Axis + SBI + Mashreq + Wallets/Other + Lent Amount. HDFC and Axis were entered **net of their cards' dues**; Mashreq as AED × the owner's rate | **Total Cash** as defined above, *including* credit-card debt |
| Fixed Income | Salary, typed (an AED salary as amount × rate) | The Salary category |
| Other Income | Other income, typed | All other income |
| Total Reduction | Previous Total Cash + Fixed Income + Other Income − Total Cash | Implied outflow |
| Invested Last Month | Money invested in the month, typed | Net invested |
| Extracted Money | Money taken out to give to someone (from December 2024). It is an expense | None: such money is recorded as expenses (category Gifts & donations), so it is inside Counted expense |
| Counted Expense | Known expenses: from October 2023 the expense app's monthly total, before that an estimate | Counted expense |
| Deficit | Invested + Extracted + Counted Expense − Total Reduction. Negative = spending nobody explained | Net invested + Counted expense − Implied outflow (= FX effect − Unaccounted spend) |
| Asset Value | The portfolio's market value, copied monthly from the portfolio sheet (until May 2021, the running total invested) | From Phase 8.7 (v0.21): the holdings at M's end valued at M's month-end prices (pending fund units at cost), plus the `other` accounts' closing balances (actual, else expected). A month that hasn't ended values the holdings at current prices as a draft; from v0.42 a held instrument without a current price counts at the Investments page's estimate (its latest stored month-end price, else its cost, §6.6), so the draft agrees with today's net worth. Before Phase 8.7: previous Asset Value + Net invested |
| CashAsset Eq | Total Cash + Asset Value | Total Cash + Asset Value |
| Passive Income | Asset Value − previous Asset Value − Invested, i.e. market gain (five rows edited by hand) | Two figures: **Realized** = Interest + Dividend income (plus profit booked on sales from Phase 7) and **Market gain** = Asset Value − previous Asset Value − Net invested (0 until Phases 7–8 value holdings) |
| Comments | Free text | The month's notes |

The sheet itself is described, with the import rules, in §6.5.

### 6.5 F5: History import

**Sources**, exported as **.xlsx** into `data/import/` (never committed):
- **Cash sheet** (tab "Net Asset"): one row per month since June 2020 → imported months (Phase 5).
- **Expense app export**: one row per expense since October 2023 → imported expense transactions (Phase 5).
- **Portfolio sheet** → instruments and holdings (Phase 7; see §6.6).

**Cash sheet → imported months** (v0.7)
- A row dated in the first days of month M+1 holds **M's closing balances**. The first row (1 June 2020) holds the closing balances of May 2020 and is the starting point; June 2020 is the first imported month.
- Each balance column becomes an account: PNB, HDFC, Axis and SBI (`bank`, INR); Mashreq (`bank`, AED: its snapshot is the AED amount from the cell's formula, which has the form `=<AED amount>*<rate>`); Other banks & wallets (`wallet`, INR); Lent (`lent`, INR: money lent minus money borrowed, so it can be negative). An account starts at its first month with a non-zero balance.
- Every imported month gets an actual-balance snapshot per account (source `import`) and a `month_close` of kind *snapshot-only*, **locked**, storing the sheet's figures: Total Cash, Fixed Income, Other Income, Total Reduction, Invested, Extracted, Counted Expense, Deficit, Asset Value, CashAsset Eq, Passive Income (as market gain) and Comments (as notes).
- **Irregular rows:** when the owner skipped a month, the next row covers two months. That row goes on the later month; the skipped month is stored as *combined with the next month*, with no figures of its own. This applies to November 2020, May 2024, and May 2023, whose row is a placeholder repeating the previous balances.
- **Exchange rates:** the owner's own. A month's AED month-end rate is the rate in the sheet's formulas for that month; nothing is fetched.
- **Corrections:** a short list of owner-approved corrections, shown separately in the verification report. Their months and amounts live only in the git-ignored import configuration (`data/import/`), never in a tracked file. Two kinds are approved:
  - a real-estate purchase that the sheet left out of Counted Expense (so it showed as Deficit) is added as a **Property** expense;
  - where the part of Counted Expense that the expense app doesn't itemise is known to be real estate, it goes under **Property** instead of Other (totals unchanged).

**Expense app export → transactions** (v0.7)
- Each expense becomes a confirmed `expense` (source `import`); each refund (recorded as "Income" in the export) becomes a `refund`. Balance corrections ("Modified Bal.") are skipped.
- **Amounts and rates:** the original amount and currency from the export; the base amount is its INR column, and the rate is INR ÷ amount (the rate the expense app used). Any currency works (seen so far: INR, AED, IDR, THB).
- **Account:** the export never says which bank or card paid, so its expenses go on one account, **"Imported expenses"** (type `other`, closed after the last imported month). Its balance has no meaning and is not shown. From go-live, every expense names its real account.
- **Categories:** mapped onto the app's categories by a mapping table in the import's configuration (with a few keyword rules on the note, e.g. groceries vs eating out), reviewed by the owner in the dry run. The export's "Other" and uncategorised entries go to **Other**.
- **Labels:** the export's accounts are not imported. A trip ledger in the export becomes a label, with the ledger's name, on its expenses.
- Only expenses dated in imported months are taken; later ones wait for the next run.
- **Adding up to the sheet:** for each imported month, the category breakdown equals the sheet's Counted Expense + Extracted Money (+ corrections). Per month the import adds at most:
  - one Gifts & donations expense for Extracted Money;
  - one Other expense, or a refund if negative, for the difference between Counted Expense and the export's total. This covers months the owner adjusted by hand, months before October 2023 (where it is the whole Counted Expense), and months when the app wasn't used for everything.
  
  These entries are flagged as import adjustments.
- An imported month's summary shows the sheet's Deficit as its Unaccounted spend (−Deficit). If the month's spending is edited after the import, Unaccounted moves by the change, so the month's savings stay as the sheet has them (v0.10, §6.9).
- **Imported months can be unlocked** (v0.9), with a reason, like live months. Unlocked, its transactions and balances can be edited; the category breakdown follows the edits. The sheet's figures are kept: locking an imported month again never recomputes them.
- **Opening balances across imported months** (v0.43): a locked imported month doesn't block a change to an account's opening balance or opening date. Its figures are the sheet's and are never recomputed, and each month opens from the previous month's imported snapshot, so the change alters none of them; it only sets the account's ledger balance (§6.1). Locked live months still block it (§6.4). The import creates accounts with opening balance 0, so this is how an imported account gets its real starting point without an Unaccounted adjustment.

**Running the import**
- A **repeatable local script** reads both files, verifies them, generates SQL and writes it with `wrangler d1 execute` (no Worker CPU). A run replaces the previous run's records instead of duplicating them. It has a dry run, and production needs an explicit confirmation and a backup first (R7).
- **Verification report:** for every imported month, the figures recomputed from the imported balances and income equal the sheet's within ±₹1, apart from the listed corrections; and each month's category breakdown adds up as described above. Any mismatch stops the import.
- **Re-runs** (v0.9): each imported row has a stable id derived from what it describes (month, account, source row), so a re-run updates rows in place and soft-deletes the rows that no longer come out of the files. A re-run overwrites edits made to imported rows; it keeps an account's corrected starting balance (its opening balance and its live starting balance, §6.1, v0.59); rows the owner added by hand in imported months are kept and listed in the report. It refuses to run while an imported month is unlocked, or when a month it would import has a close of its own.
- **Until go-live** the import is re-run as the sheets grow: it takes every complete month in the cash sheet. **At go-live** the final run stops at the month before the live start date (Q11). The owner then enters that month's balances split by real account (each bank's own balance, each card's dues as a `credit_card` account); their total must still equal the sheet's Total Cash, so the first live month starts with no artificial gap.
- **Acceptance:** for every imported month, the app's legacy metrics equal the sheet's values, apart from the listed corrections.

### 6.6 F6: Investments

Decided in Phase 7 planning (v0.11). This replaces the v0.7 direction note ("holdings snapshots instead of a trade ledger").

- **Instruments:** NSE stocks and Indian mutual funds (later other assets such as FDs or gold).
  - Fields: name, type (equity / MF / …), NSE symbol (stocks), AMFI scheme code (MF), sector from a fixed list (stocks) or fund category (MF), currency, price source.
  - A renamed ticker stays one instrument (e.g. Zomato → `ETERNAL`).
  - MF scheme codes are mapped from the sheet's custom symbols (e.g. `PARA_PARI_FLEX_17J17OL`) to **AMFI scheme codes**. The owner holds **Direct plans, Growth option** only, and always chooses those for new funds.
- **Trades are the record.**
  - A holding's quantity, **weighted average price** and invested amount are *calculated* from its trades, never typed by hand.
  - A trade has a date, quantity, price and optional charges.
  - The portfolio sheet's per-stock tabs hold this history, and Phase 7 imports it.
  - From then on the owner keeps it in the app. A buy or sell is an `investment` or `redemption` transaction (§6.2), which creates the trade.
- **Opening position:** a holding can start from a dated quantity + average price when the earlier history wasn't kept. Two cases:
  - a stock whose lots the sheet reset after a split, bonus or demerger;
  - every mutual fund, because the sheet has units and average NAV only.
- **Corporate actions:**
  - A split or bonus changes the quantity and keeps the cost.
  - A demerger moves part of the parent's cost to the new instrument, at the company's announced ratio, for the lots held on the record date. ITC → ITC Hotels is 86.49% / 13.51% (ITC's filing, January 2025); it replaces the sheet's placeholder cost.
- **Folios:** a holding is kept per instrument *and* folio, the platform account it's held in (e.g. Zerodha, Groww, an earlier app).
  - One scheme can sit in two folios (Axis Small Cap: the same Direct plan, bought through two different apps); its totals combine them.
  - A folio, or a whole holding, can be marked **inactive**: no new money goes in, but it stays held, priced and counted. These are the sheet's greyed rows.
- **Mutual-fund units:**
  - A new MF buy is recorded from the bank side with its amount.
  - The units allotted aren't in bank messages, so the owner enters them from the fund platform.
  - Until then the buy is **units pending** and counts at cost in the holding's current value.
- **Logos** (v0.52, §6.1): a fund holding leads with its fund house's logo, recognised from the fund's name, or the name's initials; the Kite check shows Zerodha's. Stocks have none.
- **Stock check against Kite** (owner-started, read-only towards Zerodha; Phase 8; kept minimal, v0.14; **Kite is the source of truth**, v0.19):
  - Kite Connect's holdings API returns each stock's quantity, average price and last price, not its buy history; its orders and trades cover only the current day (checked 2026-12-18 and 2026-12-19). Past trades are only in Zerodha Console's tradebook, a manual download, which the app doesn't import (v0.19).
  - A stock's Kite quantity is `quantity` + `t1_quantity` (bought, not yet delivered). Its Kite cost is that quantity × Kite's average price.
  - The check compares each Zerodha stock's quantity and cost with the app's, by symbol, and lists every difference, including stocks found on one side only.
  - **Kite is the source of truth** for quantities and costs (v0.19). For a listed difference, **Match Kite** records the correction (a change of quantity and of cost) that brings the folio to Kite's figures, on the check's date; the owner confirms each one.
  - A stock with a recorded demerger (parent or new company) keeps the app's cost, split by the company's published ratio, because Zerodha keeps the parent's full cost and also gives the new shares a cost, counting part of it twice. With the same quantity it is listed as **explained**: nothing to do. Only folios on Zerodha are compared.
  - **Corporate actions are fixed by an agent session** (v0.20). The check lists under **Needs an agent session**, each with the exact condition it found: a stock in Kite but not in the app (a demerger, IPO allotment or transfer); a stock in the app but not in Kite (sold outside the app, merged or delisted); a quantity change with the cost unchanged (a split or bonus); a demerged stock whose quantity differs; a cost difference on a stock with a sell (Q12); a stock with no Zerodha folio, or several. **Copy for the agent** copies them as text; the owner pastes it into a Claude Code session with the project's `/kite-fix` skill, which looks up the action, shows the exact changes, backs up production, and writes them to the database. Match Kite stays for plain differences (a missed or mistyped buy).
  - The check also takes Kite's last price of each held stock as its current price (§6.6 Prices), as a fetched price dated the last weekday. Match Kite's corrections are dated the day of the check in India.
  - The login token is used for that one check and then discarded. Nothing is written without the owner's confirmation, and the check never replaces the trade history.
- **Calculated per holding:** invested amount, current value, net P&L, growth %, realized vs. unrealized P&L (average-cost method), and the share of the portfolio (current and invested). Shares are given both within the asset type and of the whole portfolio. The sheet's shares were of equity only, and its mutual funds had none.
- **Portfolio totals:** by equity and MF, by sector and asset type, combined with cash to give **net worth** (the sheet's "Cash Equivalent").
- **Net worth** (v0.15, Phase 8) = Total Cash + the portfolio's market value + the value of the open `other` accounts (assets outside the portfolio). The app can't value an `other` account by itself, so the owner provides its value: between closes with **Update value** (§6.1, v0.21), and at each close as its actual closing balance (§6.4). It is shown with its parts, at current rates and prices, on the **Net worth** page (v0.30: moved from Home, §6.12): what it's made of (cash, stocks, mutual funds, money lent, other assets, card debt), how it has grown, and why it changed since the last month-end (§6.9). A held instrument without a current price counts at its estimate (v0.42, *Prices* below), not at zero; the page says how many holdings are estimated.
- **The Net worth page** (v0.41, UX_PLAN U11):
  - *Today's figure* in whole units, with its change since the latest stored month-end net worth ("▲ ₹1,85,000 (1.5 %) since 30 Nov"; left out when no month-end figure is stored yet) and "prices and rates as of ‹date›" (the oldest of the current prices' and the foreign accounts' rates' dates).
  - *What it's made of*: six classes: **Cash** (bank, wallet and cash accounts), **Stocks** and **Mutual funds** (the portfolio's current value by type), **Lent**, **Other assets** (`other` accounts) and **Card debt** (what the credit cards owe, as a positive amount; a card in credit lowers it). One bar of the assets (the classes with a positive value) with each class's share of the assets, summing to 100 %; card debt as its own bar on the same scale, without a share. Assets − card debt = net worth. Each class links to its place: Cash, Lent, Other assets and Card debt to the Accounts list at that group; Stocks and Mutual funds to Investments at that type. Stocks and Mutual funds also show what was invested and the gain. Balances by account live on Accounts (§6.1), not here.
  - *Why it changed* (§6.9) for the current month "so far", and *History*: the month-end net worth of every month with a stored figure (locked or imported), ranges 1Y, 3Y, 5Y and All, today's figure joined to the last month-end as a dashed segment; tapping a month opens its waterfall (`/net-worth?month=YYYY-MM`). On the Mac a month-by-month table under them (opening, saved, market, currency, unaccounted, other changes, closing), each month opening its waterfall.
- **Recording a buy or a sell** (v0.12):
  - An `investment` moves money from an account into one folio of an instrument. Its amount is what left the account. Charges (brokerage, taxes) are entered separately and are part of that amount; the trade's cost is amount − charges. A stock buy needs the quantity. A mutual-fund buy may leave the units pending.
  - A `redemption` moves money from a folio into an account. Its amount is what arrived; the trade's proceeds are amount + charges. The quantity sold is required and can't exceed the units held in that folio.
  - Any account in the instrument's currency can be used: a bank account, or a broker's funds account kept as a wallet (moving money into it is then a transfer).
  - No new money goes into an inactive folio; selling from one is allowed.
  - The trade follows its transaction: it is created, changed and deleted with it, and it counts only while the transaction is confirmed. Imported trades have no transaction.
  - Neither type counts as spending or income. In the tally an investment from a Total Cash account adds to Net invested and a redemption into one subtracts from it (§6.4).
  - Pending units are entered by editing the investment, or from the instrument's page (v0.13).
- **Investments screen** (v0.13, Phase 7.7, as **Portfolio**; renamed **Investments** in v0.30):
  - From v0.30 (UX_PLAN.md U4, U12): `/investments`, in the Wealth area (§6.12); old `/portfolio…` links redirect. The page is only about stocks and mutual funds, designed separately for the phone (a sortable list) and the Mac (a table with a totals row). Home no longer has an investments card (§6.12).
  - **This year** (v0.30, D15): both the calendar year to date (YTD, January–December) and the financial year (FY, April–March) are offered; realised P&L is shown for the FY.
  - Until U4: reached from the sidebar and from More; a Home card shows the portfolio's invested amount, current value and P&L and opens it.
  - Until U12 (v0.13): totals for equity, mutual funds and everything (invested, current value, P&L, growth %, realized P&L); the holdings with the sheet's columns, equity first, then funds; allocation by asset type and by sector or fund category behind a Holdings / Allocation switch.
  - **The page** (v0.42, UX_PLAN U12):
    - *Segments* **All · Stocks · Mutual funds** (`?type=equity|mf`): the header figures, the holdings and the allocation follow the segment.
    - *Header figures*: the current value; invested; unrealised P&L in ₹ and % (current value − invested); **since month-end** (below); **realised P&L for the financial year** (April–March, "FY 2026–27", D15), with the calendar year to date and all time beside it (on the phone behind the figure, with charges and dividends received). Realised P&L counts the sells dated in the period (average-cost method, as booked profit), sold-out holdings included.
    - *Since month-end* = current value − (value at the reference month-end + net invested since), per holding and summed. *Net invested since* = the counted trades dated after that month-end: buys and opening positions + their cost, sells − their proceeds, corrections and demergers + their change of cost (a Match Kite correction is money put in, not a market move; splits and bonuses change nothing; a demerger nets to zero over its two instruments). Charges are left out, as in every P&L here. The *reference month-end* is the last ended month (India date) when a month-end price is stored for it, else the month before it, else there is none and the figure isn't shown. A holding held at the reference month-end without a stored month-end price uses its current price when that is dated on or before the month-end; otherwise its figure is unknown and the total is marked partial ("≈ … partial"). A holding valued at an estimate (*Prices*) has no since-month-end figure. The label names the date ("since 30 Nov"). It replaces a day's change, for which the app keeps no daily prices.
    - *Holdings*: rows on the phone, a table on the Mac (Instrument · Qty · Avg cost · Price and its date · Invested · Value · P&L · P&L % · Since month-end · Weight, with a sticky header, first column and totals row). Weight is the share of the segment's current value, with the invested share beside it. Sortable by value, P&L, P&L %, since month-end, invested, name and price date (`?sort=&dir=`); on All, stocks then funds, each sorted. Gains and losses carry a sign and ▲/▼, never colour alone. Inactive holdings are marked; sold-out holdings sit in a collapsed group; archived ones behind Show archived.
    - *Allocation*: Stocks against Mutual funds as one 100 % bar; stocks by sector and funds by fund category (the instrument's sector field, "Unclassified" when empty), each as shares of its type's current value. Bars, no treemap.
    - **Update prices** and **Check with Kite** stay one tap away under the header figures; the title bar's **New instrument** adds one.
  - An instrument's page: its folios and what each holds, its trades, its dividends, realized and unrealized P&L (realised for the FY and all time, v0.42), its since-month-end figure, its **month-end prices** (v0.42: the stored ones, at most the last 24, oldest first, as a small chart and a list with each price's date and source; months imported from the sheet have none), and the actions Invest, Redeem, Record dividend, Add trade, Edit price, Add folio, Edit and Archive.
  - **Adding an instrument:** an equity needs an NSE symbol not used by another instrument and a sector from the fixed list; a fund needs an AMFI scheme code not used by another instrument and its fund category. It is created with its first folio (the platform). Folios can be added, renamed, given a folio number, and marked active or inactive.
  - **Archive:** only when nothing is held (no units and no pending buys). An archived instrument leaves the pickers and the list (a "Show archived" switch shows it) and can be unarchived.
  - **Trades without a transaction:** an opening position (a dated quantity and average price), a split or bonus (entered as a ratio, e.g. 1 → 5 for a split or 1 : 1 for a bonus, applied to the units held before that date, fractions dropped; the cost stays) and a correction (a signed change of quantity and of cost, with a note). A correction can also be entered as the folio's new quantity and average price on a date, looked up elsewhere (e.g. after a split or bonus, or from the Kite check); the app works out the change (v0.14, Phase 8). Buys and sells are recorded only as Invest and Redeem. These trades can be edited and deleted; trades from the import are read-only and are fixed with a correction (v0.18: the portfolio sheet is retired and the portfolio import isn't re-run), and trades from a transaction change through it. A demerger the import didn't cover is entered as a correction on the parent (the cost share it gives up, quantity 0) and an opening position in the new company on the record date, at that cost.
  - **Locked months:** a month's figures are stored when it is locked, and trades reach them only through booked profit. A trade change (a trade without a transaction, or entering pending units) is refused when it would change the booked profit of a month locked after a close in the app, i.e. when a counted sell from the same folio, dated on or after the change, falls in such a month. Otherwise it is allowed even in a locked month (like labels, v0.9): entering units doesn't change the buy's month. Imported months keep the sheet's figures and aren't affected.
  - **Prices** (v0.17, replacing v0.13's one price per instrument per day): each instrument has one **current price**, the last known one, with the date it is for and its source (manual, sheet or fetched). It values the holding. Update prices (v0.16), a price the owner enters and the import each replace it; a fetched price doesn't replace a manual one of the same or a later date. Past prices aren't kept day by day: month-end prices are stored with each month close (§6.4), as month-end rates are. **Every price shows its date** (v0.42): a held instrument's current price is **stale** after 3 working days (as the stale warning, Phase 8.5), flagged on its row and counted on the page ("⚠ 2 prices stale"). A held instrument **without a current price** is valued at an **estimate**: its latest stored month-end price, else its cost (a P&L of 0); its row says which ("30 Nov month-end price", "At cost") and the page counts them ("1 holding estimated"). The estimate counts in every total and in net worth (replaces v0.13's "left out of the current value": zero understates net worth far more than the last known price).
  - Instruments and folios from the import can be edited in the app. **The portfolio sheet is retired (v0.18, 2026-12-19):** the app is the record for investments from then on, the portfolio import isn't re-run, and the owner records new trades in the app. The cash-history import is unaffected.
- **Dividends** are recorded as `income` in the Dividend category and can be linked to the instrument.
- **Booked profit:** a sell's realized P&L (proceeds − the average cost of the units sold; charges kept separate) counts in the month of the sale as realized passive income (§6.4 legacy table). **Passive income** is reported as realized (dividends, interest, booked profit) and market gain (§6.4).
- **Not imported:**
  - positions closed before Phase 7 (CDSL, Infosys, Tata Chemicals, Paytm, the gold bond);
  - the HDFC BSE Sensex index fund, which stays out of the app entirely;
  - the sheet's *PassiveTrack*, *Booked Profit_Loss* and *Price Estimation Value* tabs.
- **Import acceptance:** at the sheet's prices, the app's equity, MF and combined totals (invested, current value, P&L) equal the sheet's, with every MF row counted. The sheet's own MF total leaves out two of its rows; the report lists that as a correction.
- **Later (Phase 14):** XIRR, a CDSL/NSDL/CAMS **CAS statement** import to check holdings automatically, a tax-lot (FIFO) view.

**Price sources (all free; fetched on demand, v0.16):**

- **Update prices** on the Investments page (Portfolio until v0.30) fetches the latest stock prices and fund NAVs (owner, v0.16). There is no scheduled price job: the account's Cron Triggers are limited (§7.7). Each run is logged on System status, which can also run it.
- The month close fetches the prices for the month's last day itself and stores them with the close (Phase 8.7, *month-end prices* in §6.4), so a month's market value doesn't depend on when prices were last updated. Both sources serve past dates: Yahoo a month of daily closes (`range=1mo`), mfapi.in a NAV date range (`?startDate=…&endDate=…`, checked 2026-12-19).

| Asset | Primary | Fallback |
|---|---|---|
| Mutual funds | mfapi.in `/mf/<code>/latest`, one small request per scheme (data from AMFI) | AMFI's daily NAV file (`NAVAll.txt`, official), scanned for the tracked scheme codes only |
| Stocks | Yahoo Finance's unofficial chart data (`SYMBOL.NS` for NSE), up to 20 symbols per request | A price entered by hand (see *Prices* above); the portfolio warns when prices are old |

- **No Google price sheet** (owner, v0.14): keeping a sheet's symbol list in step with the portfolio is a chore. NSE's end-of-day file and broker data tokens (e.g. Upstox's) were also ruled out: they cover Indian stocks only, while Yahoo also covers other markets (e.g. US stocks, if they're ever added), and NSE throttles repeated downloads.
- Checked 2026-12-18 from a Mac: Yahoo answers with `User-Agent: Mozilla/5.0` or none, and refuses (429) a full browser User-Agent string. Its previous close equals NSE's official close. Whether it answers Cloudflare's servers is checked first in Phase 8; if it doesn't, stock prices are entered by hand until another source is chosen.
- The current price carries the date it is for (a trading day's close, a NAV's date), never the date it was fetched. A stock update reads the last few days' closes and keeps the latest, so a holiday or a close Yahoo hasn't filled in yet still gives a price. A fetched price replaces the current one when it is for a later date, or for the same date when the current one wasn't entered by hand (v0.17).
- Mutual funds use small per-scheme requests first because the Workers free plan allows only about 10 ms of CPU per request. Stocks and funds are updated in two separate requests, so each has its own limit. The AMFI file is about 1.5 MB; scanning it took about 2 ms of CPU on a Mac.
- **Manual fallback** (v0.14): whatever no source provides, or a corporate action the app hasn't recorded, the owner looks up and enters by hand: a price, or a holding's new quantity and average price (a correction, above), as in the sheet.

### 6.7 F7: Auto-capture (SMS → pending inbox)

Rewritten in v0.23 from the owner's SMS history: 4,611 messages received since May 2025, of which 1,576 were reviewed as transactions (private, in `data/sms/`).

**No model reads the messages** (v0.23): neither a hosted one (Workers AI) nor Apple's on-device model. Regex templates on the owner's own Worker read them, and the owner reviews every result. A local model on the Mac may be considered later.

**Capture channels.** All send the **raw message** to `POST /api/inbox`. Each channel is a backup for the others.

| # | Channel | How | Role |
|---|---|---|---|
| 1 | **iPhone Shortcut automation** | Automation "When I receive a message containing" a **single space**, set to run immediately: iOS has no "any message" trigger and allows only one text condition, and the space only misses one-word messages. The **phone filter** (below) sends only messages with a money word, and holds back one-time codes, future debits and mandate messages. The rest are sent with its sender, the time the Shortcut ran (ISO 8601 with the phone's UTC offset), and the phone's latitude and longitude. | Live capture |
| 2 | **Mac Messages sweep** | SMS reach the Mac (Text Message Forwarding or Messages in iCloud). The owner runs a terminal console (`pnpm sms:sweep`) when they choose, e.g. daily, weekly or monthly (v0.29). It asks how many days back to scan, reads the received SMS of those days from `~/Library/Messages/chat.db` (not group chats), applies the same filter, shows the counts with an optional list, and sends them after the owner confirms. The server drops the ones already stored (raw deduplication, below). Nothing runs on a schedule and no position is saved. The terminal app needs Full Disk Access. | Catch-all for missed Shortcut runs (phone locked, Focus mode, automation not firing) |
| 3 | **Manual share / bulk paste** | Share sheet on a message, or paste many messages into the app. | Ad-hoc |
| 4 | **Statements (F8)** | Import a bank or card statement at any time, for any period (§6.8). Optional. | Final safety net: adds only what the other channels missed |

**What a channel sends** (v0.28). `POST /api/inbox` takes either **one message** as a flat JSON object, or `{ "messages": [ … ] }` with up to 100 of them. Both shapes are stored the same way.
- **One message** is what the iPhone Shortcut sends. Its "Get Contents of URL" form then has one row per field, with nothing nested:
  - `body`: the message text;
  - `sender`: the sender id;
  - `receivedAt`: the Shortcut's Current Date in ISO 8601, e.g. `2026-12-21T11:35:12+04:00`;
  - `latitude` and `longitude`: left out when the location isn't available;
  - `channel`: `shortcut`, which is also the default when a flat message leaves it out.
- **The list** is what the Mac sweep (`channel: mac`) and paste send. They batch. A message in the list without `channel` is `paste`.
- **The UTC offset** is read from `receivedAt` when it carries one (`+04:00` → 240 minutes), so no channel sends it separately. An explicit `utcOffset` still wins. A time ending in `Z` leaves the offset empty: `Z` says the time is in UTC, not where the phone was. So do `-00:00` (RFC 3339's "offset unknown") and an offset outside −12:00…+14:00.
- **Forgiving input** (v0.28): an empty string in an optional field counts as left out, and `latitude`/`longitude` may arrive as numeric text (`"25.2048"`). Anything else that is wrong is still refused with a 400.

**No email channel** (v0.22): the owner's banks and cards don't send an email alert for every debit, so email can't back up SMS. An account without SMS alerts is covered by its statement (F8).

**Phone filter** (v0.23; money words v0.25): one regex, run by the Shortcut's Match Text on the message text (`scripts/sms/shortcut-filter.regex`, checked against the history by `scripts/sms/check-filter.mjs`). A message is sent only if it contains at least one money word and none of the drop phrases.

**Money words** (v0.25), matched at the start of a word so any ending counts (debit*ed*, pay*ment*, receiv*ed*): debit, credit, paid, pay, spent or spend, sent, send, receive, deposit, withdraw, deduct, purchase, transaction, txn, transfer, refund, reversal, cashback, charge, amount, amt, card, a/c, account or acct, executed, UPI, ATM, EMI, bill. None of them names a bank, sender or currency.

**Drop phrases:**
- **one-time codes**: OTP (except HDFC's "without OTP/PIN" spend alerts), one-time password or code, verification code, "your code is", "password is";
- **future debits**: "will / shall / would / to be (auto-)debited, deducted or charged", "will auto-debit" (reminders, pre-debit notices, collect requests);
- **mandate messages**: set-up, success twins of spend alerts, cancellations, declines. "Mandated by RBI" in real spend alerts is kept.

It checks no sender, bank name, amount or currency, so a new bank, card, format or currency (e.g. JPY) still arrives as long as the message uses a money word. On the history: 2,531 sent, 2,080 dropped (among them all 46 login and password-reset alerts), and none of the 1,576 transactions dropped. "Card", "a/c" and "executed" are needed: some card-spend and standing-instruction alerts use no other money word. Personal chats with a money word (3 in the history) reach the server too, where they land among the unparsed messages.

**Where the work runs** (v0.27): the server stores each raw message and the owner's decisions, and writes a transaction only on Confirm. Parsing, account matching, grouping and suggestions run **in the app** (`packages/parsers`, pure TypeScript) over the stored messages, so a paste of hundreds of messages never meets the Worker's CPU limit (R19), and a new account or a card closed later changes what the Inbox shows without re-processing anything. Inbox items are groups of raw messages, not pending ledger rows.

**Parsing (deterministic):**
1. **Per-bank regex templates**, stored as data: the built-in ones ship with the app, the owner's own ones come from *Make template* (Phase 9c). Each covers one message format, with:
   - named fields: amount, currency, account or card digits (matched against each account's last 4 and its cards, §6.1), the other own account's digits, merchant, payee, the bank's note, date and time, reference, balance, fund, units and NAV;
   - the time zone the bank prints in.

   Amounts become minor units with the currency's own decimals (JPY 0, INR and AED 2).
2. **No template matches**: the message goes to **Other messages** with its raw text. The owner adds a transaction from it (the form opens with the text shown above it) or ignores it. From Phase 9c, *"Make template from this"* fixes each new format once.

**Account matching** (v0.27): a message's digits are compared with every active account's last 4 and its cards (§6.1), trailing digits only, since some banks print 3. The bank names the owner types ("State Bank Of India") don't have to match the templates' banks: built-in bank aliases only break a tie between accounts with the same digits, and place a message without digits when the owner has exactly one account of that bank and kind (bank or card). No match gives **Not your account**; a closed card gives **Card is closed** (below).

The 57 built-in templates (`packages/parsers`, measured by `pnpm sms:report` on the owner's history, local only) parse all 1,576 transactions and match none of the other 3,035 messages.

**Time and place** (v0.23):
- **Time:**
  - The time printed in the SMS, read in the bank's time zone (Indian banks IST, Mashreq Gulf time). Without one, the time the Shortcut ran (or the Mac's received time).
  - It is stored on the transaction. The transaction's `date` is the local date of that moment at the phone's UTC offset, so a spend abroad lands on the local date.
- **Place:**
  - The merchant as printed, without payment-processor prefixes (`null*`, `RAZ*`, `Alipay*`).
  - The phone's latitude and longitude, stored on the message and on the transaction made from it.
  - 98% of card SMS arrive within 10 minutes of the spend, so for a spend in a shop the phone's position is where it happened. For an online spend it is only where the owner was.
  - How a location is shown is open (Q13).

**Grouping** (one inbox item per money movement):
- **Twins:** two messages a bank sends for one event merge (e.g. HDFC "NEFT … has been credited to" and "UPDATE: … debited"). The template set lists the pairs.
- **Re-sent alerts:** the same account, amount and printed time to the second is one event. HDFC re-sends old spend alerts weeks later.
- **Transfers between own accounts:**
  - A debit from one own account and a credit of the same amount to another within 3 days become one `transfer`. A card bill payment and its bank debit become one too.
  - A credit may not come more than 10 minutes before its debit when both carry a time.
  - A message naming the destination account (IMPS "To A/c xx1146") must match that account.
  - A payee or bank note naming an account holder (the names on the owner's accounts, §6.1) also suggests a transfer, even when the other side sends no SMS.
- **Investments:**
  - A bank debit and a fund's purchase message within 3 days become one `investment`. A redemption is paired the same way.
  - The fund's amount is net of 0.005% stamp duty, so up to 0.01% may differ.
- **FASTag** (v0.23) is not an account:
  - Money paid to it (a top-up, the annual pass) is an `expense` in Transport › Parking & tolls, merged with the card or UPI payment that paid it.
  - Tolls deducted from its balance are suggested as Ignore, since the top-up already counted them.
- **Refunds** link to the spend they undo (same card, amount and merchant).

**Suggestions:**
- **Type** comes from the template and the grouping: debit → expense, credit → income, refund, transfer, investment.
- **Category:**
  - first, the category the owner confirmed the last time the same payee appeared;
  - then keyword rules (e.g. Swiggy → Food delivery, Uber → Cab & auto);
  - otherwise none.

  On the history, rules alone suggest a category for 40% of items, and 60% with the first step. 14% of messages name no payee at all.

**Deduplication**
- **Raw level** (v0.27): the same text (whitespace collapsed) received within **24 hours** is stored once, so an SMS arriving through the Shortcut, the Mac sweep and a paste is kept once. Text alone isn't enough: identical texts recur for different events (a monthly cashback, a monthly remittance of the same amount), 6 days or more apart in the history.
  - **Re-scans** (v0.29): the Mac sweep sends each SMS with the time it was received, from the Messages database, so scanning days already scanned (or already sent by the Shortcut) adds nothing.
  - A **pasted** copy carries the time it was pasted, not when the SMS arrived. A scan over the days of a message pasted later stores it again; the Inbox then suggests Merge if the pasted one was confirmed.
- **Transaction level:** an item that matches an existing transaction is shown with **Merge** suggested. A match is the same **reference number** where present, otherwise the same account and amount with a date within ±2 days. It merges only when the owner confirms, and keeps links to all its sources. The same match runs the other way on manual **Add** (v0.47, §6.2): a transaction typed by hand that is already in the ledger, e.g. confirmed earlier from the Inbox, is pointed out before it is saved.
  - **Confirm asks first** (v0.62, UX_PLAN.md U8b): confirming an item with a match, from its card, from the form or with Enter, on every device, opens **May already be recorded**: this message as it would be saved, each match with its date, type, accounts and amount, and **Merge** (the main action), **Add anyway** and **Cancel**. Nothing is saved until one is chosen; Cancel keeps what was changed in the form. Unlike on Add, a question is worth its tap here: the message says that the bank already has this payment, so a match is usually the same one.
  - The match is made on **what is about to be saved**: the type's accounts, the amount and the date as changed on the card or in the form, not only as the message had them. The reference number is always the message's.
  - Confirm first loads the transactions around that date again, since another device may have added or removed one. Offline, or without an answer within 4 seconds, what this device has decides and nothing is blocked; Merge itself needs a connection.

**Inbox (the confirmation step)**
- Nothing auto-captured reaches the ledger without the owner (v0.23). Every parsed item lands as `pending`, with a badge in the app.
- The Inbox is a bottom tab with a count badge, in place of Accounts (v0.27); Accounts is reached from Home's account list and from More. From v0.30 Accounts is in the Wealth tab (§6.12).
- Actions: **Confirm** (when the item is complete: an account, a category or the other account), **Edit & confirm** (the transaction form, filled in), **Merge with an existing transaction**, **Ignore** (undone from its toast, v0.27). *Make template* comes in Phase 9c.
- **Not your account** (v0.26): an item whose account or card digits match none of the owner's accounts (a family member's account whose alerts reach the owner's phone, an account the owner doesn't track) is flagged **Not your account ·· 4533**. No account is filled in, **Ignore** is suggested, and Confirm needs an account picked by hand, so it can't be added by accident. Nothing is set up per such account: the flag comes from the digits alone. An item with no digits (some NEFT, fund and FASTag messages) isn't flagged.
- **Closed card** (v0.26): an item paid with a card marked closed still matches its account, and is flagged **Card ·· 3164 is closed**.
- **Other messages:** everything no template parsed, collapsed below the items, with **Add as transaction**, **Ignore** and **Ignore all**.
- **What an item shows** (v0.30, UX_PLAN.md U8): each item is drawn as the record it will create, by the same renderer as a ledger row, from the draft that Confirm saves: category icon, merchant, amount, account logo, date and time. Chips name what is missing or unusual (Category?, Not your account, Possible duplicate). Tapping an item opens the Add/Edit form (§6.2), filled in, as a sheet on the phone or beside the list on the Mac, with the SMS under **From message**. Ignore is also a swipe to the left, with Undo, and can carry a reason (not a transaction, duplicate, not mine, other).
- **Confirm all ready** (v0.30, D9): confirms the complete items without warnings, at most 25 at a time, with one Undo for the batch.
  - **Ready** (v0.38, UX_PLAN.md U8): nothing missing (account, the other account, category), no warning (Not your account, Card closed, Possible duplicate, already partly recorded, Ignore suggested, a foreign amount still to estimate, a locked month), and an expense, income, refund or transfer whose amount is in its account's currency, a transfer between two accounts of the same currency. Fund buys and sells, foreign spends and cross-currency transfers always go through the form.
  - The batch is all or nothing: if one item breaks a rule, nothing is recorded and the Inbox says which.
  - Possible duplicates are looked for again when the batch is confirmed (v0.62). If one has turned up since, nothing is recorded, that item leaves the batch and the rest can be confirmed.
- **Undo on every confirm** (v0.38, owner's choice in U8 planning): the toast after Confirm (one item or a batch) offers **Undo**, which deletes exactly those transactions (soft delete) and returns their messages to the Inbox, recording an `unconfirmed` decision. Undo is refused for a transaction edited since it was confirmed (including a message merged into it) or in a locked month; delete it from Transactions instead.
- **On the Mac** (v0.38): the list on the left and the selected item's form on the right, in the page rather than in a panel over it, so the list stays usable. Keys: `j`/`k` or the arrows move, Enter confirms, `I` ignores, ⌘Z undoes the last Confirm or Ignore. **Paste** opens as a sheet over the Inbox (a dialog on the Mac); `/inbox/paste` still works.
- **The open form is what is saved** (v0.62, UX_PLAN.md U8b): on the Mac, Confirm on the card of the item open on the right confirms that form, with its checks, exactly as the form's own Confirm and Enter do. While the form has unsaved changes:
  - its card says **Edited in the form** instead of Ready or what is missing, its Confirm is enabled, and its quick fixes are off (a pick on the card would replace what was typed);
  - **Confirm all ready** leaves the item out;
  - confirming, merging, ignoring or fixing *another* item, or a new message arriving, leaves the open form as it is;
  - Ignore and Merge of the open item don't ask about the changes, from the card or the form: neither records them.
- **May already be recorded in the form** (v0.62): the form for an item shows a highlighted warning above its buttons, naming the closest match by date, type, accounts and amount ("and N more" when there are several), beside **Merge**. It follows the changes made in the form.
- **All caught up** (v0.38): an empty Inbox says when the last message arrived and through which channel ("Last message 13:05 · iPhone Shortcut"), which also shows that capture works.
- **Message decision log** (v0.30, F12, UX_PLAN.md U2, D10): every decision on a message is recorded as an event, appended and never rewritten: what the app proposed (type, amount, account, category, merchant, date and time, the templates used and where in the text each value was found) and what the owner did (confirmed unchanged, changed which fields and confirmed, from the card or from the form, merged, ignored with an optional reason, undone). The raw message is kept unchanged. The events are kept for good and are exported only to a file the owner saves on the Mac (**Message dataset**, §6.10), as data to train a small local model later. No hosted labelling or training service; no model reads the messages now. The server records every decision, even one sent by an older copy of the app without the proposal: that event then has no proposal and no parser version (v0.31).
- Optional web-push notification to the iPhone PWA: "New transaction to confirm", saying how many waiting items are flagged (v0.26).
- *Later:* opt-in **auto-confirm rules** (e.g. the monthly Netflix charge on the HDFC card).

### 6.8 F8: Statement import

Rewritten in v0.54 (Phases 11 and 12). Statements are the last layer of capture: they add what manual entry, SMS and paste missed, and never duplicate what those recorded. They are **optional**: the app never requires one and never reminds the owner of one. A statement can be imported at any time, for any period: part of a month, overlapping an earlier one, or up to today.

**Reading the file**
- **Excel only** (`.xls` and `.xlsx`), as the owner's banks export it. PDF, password-protected Excel, Apple Numbers and unknown files are refused with a sentence that says what to do instead. At most 5 MB and 2,000 rows.
- **On the device:** the file is read in the browser. It isn't uploaded, and neither it nor its name is kept (Q7). Only the rows the owner adds, and the ones linked to a transaction already in the app, are sent.
- **One parser per bank and per card format**, written for the owner's accounts and recognised from the file's content: HDFC bank, HDFC credit card, Mashreq (personal and business), SBI and Axis bank (v0.61). PNB and the Axis Flipkart card follow when the owner provides statements. There is no generic column picker.
- **Shared parser interface:**
  ```
  detect(table) → true/false (bank name or layout markers, and the exact header row)
  parse(table)  → { account digits, kind, currency, period, opening, closing, rows[] }
  ```
  Amounts are the signed effect on the statement's account, and balances are signed as in the app (card debt is negative). Rows are found by content, never by position.
- **Self-check**, which can't be overridden: each running balance must equal the previous one plus the row's amount, and the printed opening, closing, totals and counts must agree. Mashreq and Axis bank print no totals, so only the running balances are checked, and the screen says so; Axis bank numbers its rows, and those numbers must run from 1 without a gap (v0.61). Without transactions neither prints any balance, so such a file is refused. A card's credits and debits must equal its printed totals, and the total due must be within ₹1 (it is printed rounded). If anything disagrees, nothing is imported and the message names the row or total. Reset balance (§6.1) is the fallback.
- **What a parser hasn't seen** (v0.61): a row is always read for its date, amount, balance and text, also when its text is of an unknown kind. Merchant, name, reference or other account are taken from the text only where the format is known; otherwise the row asks for its category like any other.
- **The account** is found by its digits, bank, kind and currency. If none matches, the owner picks one of the same kind and currency.

**Matching.** Every row and every transaction is compared as its **signed effect on the statement's account**, so a transfer recorded from the other account matches by itself. Adjustments never match. Each row pairs with at most one transaction and the reverse, in this order:
1. a row handled by an earlier import (each has a fingerprint) whose transaction still exists;
2. the same bank reference and the same effect, up to 10 days apart;
3. the same effect, dated within 2 days of the row's booking, value or purchase date;
4. by the same rules, an item waiting in the Inbox;
5. a foreign spend whose amount was estimated, within 6 % of the row;
6. the same effect 3 to 7 days apart: only *possible*.

**References that prove two different payments** (v0.55): when the row and the transaction each carry a reference of the same kind (both all digits and equally long, or both with the same letters in front and equally long) and none agrees, an equal effect is not enough to match: the pair is only *possible*, and any pair without such a conflict goes first. References of different kinds prove nothing, because an SMS and a statement often print different ids for one payment. A waiting Inbox item with such a conflict isn't paired with the row: it stays in the Inbox, and the row is offered by itself.

| State | What the review offers |
|---|---|
| **New** | Add, after changing its type, category, other account, merchant, date or note if needed |
| **In the Inbox** | Add confirms the Inbox item itself, with its SMS, time and place, and the bank's amount |
| **Amount differs** (an estimate) | **Use the bank's amount** |
| **Possible** (some days apart, or conflicting references) | **Same transaction** or **Add as new** |
| **Other side recorded alone** | **Make it a transfer**: the other own account's half (e.g. income on it) becomes a transfer between the two |
| **In the app, not on the statement** | Open. Dated in the statement's last 4 days: "May post later" |
| **Matched** | Open |
| **Closed month**, or before the account starts | Nothing (below) |

These are the only edits offered, never applied by themselves. **Removing a transaction is never suggested.**

**A new row's suggestion**
- Date: the purchase date when the bank prints one, else the booking date. When the purchase date falls in a closed month, or before the account's opening date, and the booking date doesn't, the booking date.
- Type: a transfer when the row names an own account (digits, card, or bank and holder name), an ATM withdrawal to the only cash account, or a card payment received. Otherwise a debit is an expense and a credit is income; a card credit that isn't a payment is a refund, or income for cashback. A transfer whose other account isn't known asks for it; it is never guessed.
- **Salary paid from the owner's business account into the personal one is a transfer** between own accounts, neither income nor spending. Client payments into the business account are income, and its costs are expenses.
- Category: the payee's last confirmed one, then the keyword rules of §6.7. Investments and redemptions need their holding and are added one at a time through Add.
- The bank's reference and text are kept on the transaction, so an SMS that arrives later is flagged as a possible duplicate.

**Closed months.** Rows in an **imported** month, locked or not, are never offered: its spending is already in "Imported expenses" (§6.5), so adding them would count it twice. In a **locked live** month rows are matched for information, and an unmatched one reads "Not recorded; ‹Month› is locked". Nothing about them is stored. A statement entirely in closed months says that there is nothing to add.

**The review** (`/statements`)
1. **Pick** a file (on the Mac, also drop one).
2. **Review** everything that would be added, before anything is saved: *To add*, *To check*, *In the app, not on the statement*, and collapsed *Already in the app* and *Closed months*. A row is ticked when it is complete; one without a category or other account isn't. The amount is the bank's and can't be changed. Unticked rows are left alone and appear again next time.
3. **Add** records the ticked rows **straight in the ledger**, not in the Inbox: the review is the confirmation. They are saved in groups of up to 25, each all or nothing; if one fails, the earlier ones stay and Add continues with the rest.
4. **Done**, with **Undo**: it deletes exactly the transactions this import added and returns Inbox items to the Inbox. It is refused for one edited since, or in a month locked since. The transactions whose amount was corrected, or that became a transfer, go back to what they were, unless they changed since (v0.57). One Undo covers everything added from the file while it was open.

Importing a statement again, or one that overlaps, adds only what is new. The review opens from the account's page, the Inbox menu, More › Data, the sidebar, ⌘K and the month close. No badge, reminder or nudge points to it. It needs a connection, and entries waiting to be sent go first (§7.4).

**Balance.** The review compares the bank's balance with the app's on the statement's last day, or on a later day whose balance the bank prints. Transactions after that day stay on top. The difference is explained line by line: rows to add, amounts to correct, transactions not on the statement (they may post later), a starting balance that is off, and what stays **unexplained**. If something does, the owner can use **Reset balance** (§6.1), prefilled with "Balance per statement, ‹date›". In detail (v0.58):
- The lines are a sum from the app's balance to the bank's, for a card as outstanding amounts. When nothing is left to explain, one line says that they match. Below it: what the app shows once the ticked rows are added, and what is then left; and how many later transactions stay on top.
- A *possible* row that isn't decided counts as the same payment as its transaction.
- **Reset balance** is offered once no ticked row waits to be added, so that nothing is recorded twice. It sets the bank's balance less what other lines explain (rows left out, payments that post later), so only the starting balance and the unexplained part are recorded. Opening it, or a month linked from it, never drops the review without asking.
- When an earlier unaccounted entry has exactly the unexplained amount, the statement's rows probably explain it now: the card names that entry to delete instead of offering a reset. When the last closed month's balance isn't the bank's on that day, it says so with both figures and a link.
- **An account no live month has checked** (v0.59, §6.1): when the statement covers the end of the cash sheet's last month, the difference between the sheet's figure and the bank's on that day is a line of its own, "The cash sheet's November balance was off", not something unexplained. Reset balance then opens with **Correct the starting balance** chosen. A statement that ends before that day can't tell whether the sheet was right, so the card says so and offers no reset; one that starts after it leaves the difference unexplained, with the same question in the sheet.
- **A balance the bank prints for a day after the period** (v0.59; SBI prints the day of the download): what moved between the two days isn't on the file, so it is a line of its own, "After 30 Nov, not on this file". Reset balance leaves it out, so payments the app doesn't know yet never end up in the starting balance or as unaccounted, and the sheet says that payments after the period aren't on this file.
- When the statement covers the last day of an ended, open month, the card offers its balance as that month's closing balance (§6.4), and says when it is saved.
- There is no card when the compared day is in an imported month or before the account starts: those figures are the sheet's. In a locked month the card explains but offers no reset.

**Tests:** each parser runs against the owner's real files, kept locally and skipped when absent, and against synthetic statements.

### 6.9 F9: Stats (was Reports and trends)

Phase 6 builds a **Reports** page (v0.8). v0.30 renames it **Stats** (`/stats`; old `/reports` links redirect with their query) and reworks its presentation (UX_PLAN.md U13). Home shows this month's spending against the budgets (§6.11, §6.12); this month's income moves to Stats and the Transactions list (v0.34). Home's breakdown of spending by original currency is gone: each transaction keeps its own currency in lists, and Stats' currency view shows every figure converted into one chosen currency, not split by original currency (v0.35).

**Stats** (v0.30, U13): a few cards instead of eight stacked charts: the period's key figures (income, spending, saved, savings rate, change in net worth), each against the previous period and the average; where the money went; income against spending month by month; net worth and what drove each month. The period is one control (1M, 3M, 12M, YTD, FY, All, Custom; D15) and the filters are chips.
- **Drill-down on every chart:** tapping a bar or point selects it (it doesn't navigate); a sheet on the phone or a side panel on the Mac shows its figures, the change, the top drivers and links to its transactions, its month or the explanation of a net-worth change. The selection is kept in the URL.
- The page in detail (v0.44): *Controls*, *Key figures and comparisons*, *Cards*, *Selection and drill*, *Imported months*, *Net worth drivers* and *Export* below.
- **Why net worth changed** (U11, U13): a month's change in net worth is explained by its parts: savings, market gain or loss, FX effect and unaccounted money, from last month-end's figure to the next (stored at lock for locked months: §6.4 `fx_effect`, `market_gain`), as one sentence and a waterfall.
  - *The bridge* (v0.41): **Opening** = the previous month's stored month-end net worth (CashAsset Eq, §6.4) → **Saved** = income − counted expense (Total Cash accounts) → **Market** = market gain → **Currency** = FX effect → **Unaccounted** = − unaccounted spend → **Starting balances corrected** (v0.59) = in the first live month after imported ones, how much the balances it opens from differ from the sheet's → **Other changes** = whatever is left → **Closing** = the month's stored month-end figure; for the current month, today's net worth, labelled "so far". Net invested is never a step: it moves money between cash and assets and cancels out (ΔCashAsset Eq = income − counted expense − unaccounted spend + FX effect + market gain).
  - *Other changes* is shown only when it isn't zero: an account opened during the month with an opening balance (it is in neither month-end figure's flows), and for the current month the difference between today's balances, rates and prices and the month's draft. Its drill names these parts.
  - *Starting balances corrected* (v0.59) is shown only when it isn't zero. The opening is the sheet's own total, which stays as it is; the first live month opens from the accounts' right balances (§6.1). The difference is neither saved, spent, gained nor unaccounted. Its drill lists each account with the sheet's figure and the one it opens from. An account the sheet didn't have (a card whose debt was part of a bank's figure) counts with its whole starting balance, so two corrections that offset each other add up to nothing. `other` accounts aren't part of it: the sheet's total never counted them.
  - *Months without every figure*: an imported month has no Currency ("not available": the sheet's Deficit holds it inside Unaccounted), its Market is the sheet's Passive Income. A month whose previous month has no stored figure, or that has ended without being closed, has no waterfall: it links to its close. For the current month while last month isn't closed, the page says so, links to the close and lists the parts it knows.
  - *The sentence*: "Up ₹1.85L so far: you saved ₹62K, investments gained ₹1.31L, currency −₹8K." The three largest known parts by size, zero parts left out; "Currency not available." added for imported months; "No change since 30 Nov." when the figure didn't move.
  - *Drill per part*: Saved → income and spending with the top categories, linking to the transactions; Market → investments and other assets (each `other` account's start and end value), linking to Investments; Currency → each foreign account's revaluation and the conversions between accounts; Unaccounted → each account's gap, linking to the month; Other changes → the accounts opened in the month and the draft difference.

The rules below are unchanged unless a later version says otherwise.

**Controls** (v0.44, U13; replaces "this year" with YTD and FY, D15)
- **Period**, one control: **1M** (the current month so far), **3M** and **12M** (the current month and the 2 or 11 before it; 12M is the default), **YTD** (January to now), **FY** (April to now: the Indian financial year, "FY 2026–27"), **All** (from the first month with data), and **Custom** (whole months, from month to month; swapped when reversed, never past the current month). URL: `period` = `1m`, `3m`, `ytd`, `fy`, `all` or `custom` (12M is left out), with `from` and `to` for Custom. The Reports page's `period=year` reads as YTD, so old `/reports?…` links open the same view.
- **Filters** as chips: Account, Category, Label (`accountId`, `categoryId`, `label`). A period switch keeps them.
- **Currency** as a chip: the base currency (INR) or any currency in use (`currency`; see *Currency view* below).
- **Card views**: Income and spending shows Amounts or the Savings rate (`trend=rate`); Where it went is Ranked or By month (`where=months`). Defaults stay out of the URL.

**Key figures and comparisons** (v0.44)
- The period's **Income**, **Spending**, **Saved**, **Savings rate** and **Net worth** (its change), in whole units, each with its change against the previous period ("▲ 8 % vs previous 12 months", arrow and word, never colour alone; the savings rate in points, "▲ 3.1 pts") and, for periods shorter than 12 months, the 12-month average.
- **The previous period**: the same number of months right before (1M, 3M, 12M, Custom; "vs Nov 2026", "vs previous 3 months"); the same months a year earlier (YTD "vs 2025", FY "vs FY 2025–26"); none for All.
- **A period that ends in the current month is compared fairly**: the previous period's last month counts only today's share of it (its figure × today's day ÷ the days in the current month), and the elapsed time is the whole months plus that share. Months before the first month with data (a close or a confirmed transaction) have no data rather than zero: a previous period that starts before it gives no comparison.
- **The 12-month average**: the mean of the 12 months before the period that have data (at least 3) × the elapsed time. Periods of 12 months or longer show the figure per month instead.
- **Saved** and the **savings rate** count the months that have savings (closed and imported ones), against the same months of the previous period.
- **Net worth**: the latest month-end figure in the period minus the one before the period (All: minus the first one in it); the previous period likewise; the average is the change over the 12 months before the period ÷ 12 × the months covered.
- With a filter set, the card shows only **Spending with these filters**, with its comparisons.

**Month figures** (one row per month; household-wide, so the filters don't change them)

| Figure | Imported months (§6.5) | Live months |
|---|---|---|
| Income | Fixed Income + Other Income from the sheet | Σ confirmed income, at base amounts, on **every account** |
| Spending | Σ expenses − refunds of the month and of the months combined into it (= Counted Expense + Extracted Money + corrections until edited, §6.5) | Σ confirmed expenses − refunds, at base amounts, on every account (the same figure as Home) |
| Unaccounted, recorded | The net of the "Unaccounted" category (normally 0) | The net of the "Unaccounted" category: gaps recorded at close (§6.4) |
| Unaccounted, unexplained | Income − Spending − Savings (= −Deficit until the month's spending is edited, v0.10) | The tally's Unaccounted spend, stored at lock; none while the month is open |
| Savings | Fixed by the sheet: ΔTotal Cash + Invested (= Income − Counted Expense − Extracted − corrections + Deficit) | Income − Spending − unexplained (= ΔTotal Cash + Net invested − FX effect) |
| Savings rate | Savings ÷ Income; none when Income ≤ 0. Shown while unlocked too: the sheet's figures are kept | The same; none while the month is open |
| Total Cash, CashAsset Eq | From the sheet | Stored at lock (§6.4 legacy metrics) |

- A month combined with the next one (§6.5) has no figures of its own. Its transactions count in the next month in every chart, total and drill-down, as on the month page, so the next month's spending matches the sheet (v0.10).
- Editing an imported month's transactions changes its Spending and, by the same amount, its unexplained Unaccounted; its Savings stay the sheet's, because its balances didn't change (v0.10). A forgotten expense added later is therefore no longer counted as unexplained.
- Live spending and income count every account, as Home does. The tally (§6.4) counts only Total Cash accounts, so the two differ only when an `other` account has income or expense rows. "Value change" rows (§6.1) are neither income nor spending anywhere: Home, reports and drill-downs leave them out (v0.21).
- Recorded gaps are already inside Spending, so Savings subtracts only the unexplained part. In every month, Income − Spending − unexplained = Savings.

**Cards** (v0.44, U13; each with a **Table** view of its figures, and a fixed readout under the chart instead of floating tooltips)
- **Income and spending**: Amounts = income and spending bars per month with a dotted rolling 12-month average of spending; Savings rate = the rate as a line with a dotted rolling average. The rolling average takes the months with data among the 12 ending with each month (at least 3), never the current month, which is still partial. Bars group by quarter after 24 months, without the average line.
- **Where it went**: Ranked = the period's categories (top level; sub-categories with a category filter) with their icon, colour, amount and share of the period; By month = the 8 largest stacked per month in their own colours, the rest as "Everything else".
- **Net worth**: the month-end net worth (CashAsset Eq) as a line with Total Cash as a second, dashed one; under it each month's drivers as bars above and below zero (Saved, Market, Currency, Unaccounted, Starting balances corrected where there are any, Other changes) with its net change.
- **Tracking**: Unaccounted per month, recorded gaps and the unexplained rest, imported months included. Is the tracking getting better?
- **Top merchants**, by the merchant field (case-insensitive). Rows without a merchant are counted, not listed; imported history has none.
- **Labels**: spending by label (e.g. each trip's total). A label opens its transactions.
- With an account filter, **‹account›: balance**: that account's month-end balances from its snapshots (imported and live), plus today's balance. The response also carries the ledger's month-end balances for the period's months from the opening date on (v0.40), which the account page uses for months that aren't closed (§6.1).

*Where the Reports charts went (R2)*: Summary tiles → the key figures, with comparisons; Income and spending → Income and spending (Amounts); Savings rate → Income and spending (Savings rate); Spending by category over time → Where it went (By month); Category breakdown → Where it went (Ranked), sub-categories in the selection; Total Cash and CashAsset Eq → Net worth (Total Cash as the second line); Unaccounted → Tracking; ‹account›: balance → the same card with an account filter (also on the account's page, U10); Top merchants and Spending by label → Top merchants and Labels.

**Selection and drill** (v0.44)
- A tap on a bar, a point, a readout or a table row selects it. A **month** (or a quarter's bar) shows its income, spending, saved, savings rate and month-end net worth, each against the month before and the 12-month average, the three categories that changed most, and links: **View transactions**, **View income** (live months), **Open month**, **Explain change**. A **category** (from Where it went, or from a month) shows its spending in that month or the period, its change and average, its sub-categories and top merchants, and **View transactions**. A **merchant** shows its amount, count and share, and **View transactions**. **Explain change** draws the month's waterfall (above) in the sheet; a part opens its drill (base currency only); **Open in Net worth** opens the same month there.
- Breadcrumbs show the path (Stats › Aug 2026 › Food › Swiggy); a sub-category shows its parent before it. The phone shows a sheet, a tablet a dialog, the Mac a pane beside the cards that stays open while other months are clicked.
- **History**: the first selection and each deeper step add a history entry; another item at the same level (another month while a month is shown) replaces it; period and view switches replace. Back, ✕, Esc or a breadcrumb step out the way the drill went in. A link opened directly has nothing to go back to and closes by removing the selection.
- URL: `month` (`YYYY-MM`, or `YYYY-Qn` for a quarter), `cat` (a category id, or `none`), `merchant`, `explain=1` (needs `month`), `part` (needs `explain`).

**Imported months** (v0.44): shaded in every month chart; readouts and sheets say "Imported · totals only". **View transactions** appears only when the selection's spending from transactions isn't zero, and never for an imported month's income.

**Net worth drivers** (v0.44): every month of a report with a month-end figure (and not combined into another) carries its bridge, built from the stored figures by the same rule as the Net worth page: the close's income and counted expense (Saved), its unaccounted spend, market gain and FX effect (none for imported months), the previous calendar month's figure as the opening (skipping months combined into this one, and from before the period when needed), and Other changes for the rest. Reports also return each month's FX effect and market gain. Open months and the current month have none: Stats says "Not closed yet" and links to Net worth for today's figure. In another currency each part is converted at the month's rate and Other changes is recomputed, so the parts still add up.

**Export** (v0.44): **Export monthly summaries (CSV)** in the page's ⋯ menu, with two more columns, FX effect and Market gain. There is no CSV per card: each card's Table view shows its figures.

**Rules**
- Filters apply to the transaction charts (categories, merchants, labels, drill-down, CSV). The month-figure charts are hidden while a filter is set. With a category filter, the breakdown shows its sub-categories.
- Bar charts group by quarter when the period is longer than 24 months; line charts stay monthly.
- The comparisons are a second report over the previous period and the 12 months before (13, for net worth's average); it leaves an account filter's balance out (`withBalance=false`).
- **Drill-down:** tapping a bar selects its month or quarter and shows its figures with links. The spending of a category, label, merchant or month opens exactly the transactions behind it: the date range (including any month combined into it) and the filter, expenses and refunds only. Figures with no transactions behind them (an imported month's income, Total Cash, Unaccounted) open the month page.
- **Currency view:** every figure is converted per month at that month's month-end rate for the chosen currency: the month close's rate when one is stored (§6.4, §6.5), otherwise a month-end rate fetched once and kept for reports only. The current month uses the latest rate. Period totals are the sum of the converted months. The savings rate is the same in every currency.
- Every chart can also be shown as a table of its figures.

**Later:** portfolio allocation and P&L by holding (Phases 7–8); net worth at market value (Phase 8); recurring payments and a month-end reminder (Phase 14). Budgets per category moved to §6.11 (v0.30); alerts near a limit wait for notifications (Phase 10c).

### 6.10 F10: Backup and export

- D1 **Time Travel**: point-in-time restore (about 7 days on the free plan).
- A **weekly automatic backup from the Mac**: a `launchd` job runs `wrangler d1 export` and saves the file to a folder the owner picks (suggested: iCloud Drive, which also makes it an off-site copy), keeping the last 12.
- `pnpm db:backup` exports manually at any time, and always runs before production migrations or imports.
- **Export to CSV** from the app (Phase 6): transactions (the current period and filters) and monthly summaries (the month figures of §6.9, in the currency being viewed). Files are UTF-8 with a byte-order mark, comma-separated, with CRLF line ends and RFC 4180 quoting, so Numbers and Excel open them directly. Amounts are plain decimals at the currency's precision, with no digit grouping; dates are `YYYY-MM-DD`. A text cell that starts with `=`, `+`, `-` or `@` gets a leading `'`, so a spreadsheet never runs it as a formula. The transactions file also names the instrument, platform, quantity and charges of an investment or redemption, and the instrument of a dividend (v0.13).
- **Download backup** (v0.8, Phase 6): a button in the app saves a full backup file, on the Mac or the iPhone. The browser reads every table page by page through the API (soft-deleted rows included) and builds a data-only SQL dump; the Worker only serves pages. To restore: apply the migrations to an empty database, then `wrangler d1 execute --file <backup>.sql`. It complements the weekly Mac backup and doesn't replace it.
- **Message dataset** (v0.30, UX_PLAN.md U2): Backup & export saves one JSON Lines file (`money-manager-messages-YYYY-MM-DD.jsonl`) with one line per message group: the raw messages, what the app proposed, the decision, what was saved and the transaction as it is today (§6.7 Message decision log). A group decided more than once (ignored, undone, then confirmed) is still one line: its latest decision, with the earlier ones in its history; unparsed messages ignored together are one line each (v0.31). It is built in the browser and saved by the owner under `data/` on the Mac; it is never committed or uploaded (R10).
- Backup & export shows when a backup was last downloaded **from the app on any device** (v0.30, U15; "any device" since v0.48): the time is a server setting, `lastBackupAt`, written once the file is saved, from Backup & export or ⌘K's **Download backup** (a cancelled iOS share sheet isn't a save; a browser download can't be confirmed and counts). The card reads "Last backup downloaded 3 days ago" with the exact time; after **30 days**, or with none yet, it is amber with **Overdue** ("No backup downloaded from the app yet"). The Mac's weekly backup and `pnpm db:backup` never talk to the app, so they aren't counted; the card says so.
- **What each export holds** (v0.48, U15), one line each on the page: **Download backup**: every table as SQL, deleted rows included; leaves out the schema (apply the migrations first) and the job log. **Transactions (CSV)**: every transaction from the first month to this month with the columns above; leaves out deleted ones and the messages. **Monthly summaries (CSV)**: the month figures of §6.9. **Message dataset**: every bank message, what the app proposed and what was done, as JSON Lines; saved under `data/` on the Mac, never committed. **How to restore** shows the README's steps.
- Backups run on the Mac rather than inside the Worker because the Workers free plan allows only about 10 ms of CPU per run, and to avoid storage services that may ask for a payment method.

### 6.11 F11: Budgets

Added in v0.30 (D6, D14; UX_PLAN.md U5, U6). Replaces Phase 14's "budgets per category".

- **A monthly limit per top-level category** of kind expense (or both). No limits on sub-categories, no income budgets, no rollover of what's left.
- **Set once, carried forward:** a limit applies from its month to every later month until it is changed. Changing it offers **From this month** (the new limit carries forward) or **Only this month** (the next month returns to the previous limit). Past months keep the limit they had; only the current and later months can be changed. Removing a limit works the same way.
- **Any currency:** a limit can be entered in any currency. It is converted to the base currency once, when saved, by the rate rule of §6.3, and both amounts are shown. It is never re-converted silently: saving the same amount and currency again (to change Due at once, say) keeps the saved rate (v0.33); **Re-convert at today's rate** saves it again at the current rate.
- **Spent** = the category's expenses − refunds in the month, sub-categories included, in the base currency (the figure Home and Stats use; "Value change" left out).
- **Pace:** for a linear limit L in a month of D days, on day d, expected by today = L × d ÷ D. A category marked **Due at once** (rent, fixed bills) expects the whole limit from the 1st. Also shown: what's left, and per day for the days left (today included).
- **Status:** over budget (spent > limit) · spent (spent = limit, e.g. rent paid; v0.33) · over pace (linear, from day 5 of the month, spent > expected) · on track · no limit. A past month counts as complete; a future month as not started, so nothing is expected yet, even for Due at once.
- **Totals:** the total budget is the sum of the limits; spending in categories without a limit (Uncategorized and Unaccounted included) shows as one **Unbudgeted** line.
- **Where:** a **Budgets** page (More on the phone, the sidebar on the Mac) lists every limit with the month's figures and edits them; **Edit limit** in a category's sheet on Home (D14). Home shows each category's spent, limit and expected-by-today (§6.12).

### 6.12 Layout and navigation

Added in v0.30 (D1, D2, D11, D12, D13; UX_PLAN.md §5, U3, U4). The detailed target, wireframes and phases are in [UX_PLAN.md](UX_PLAN.md).

**Three layouts over the same pages**

| Layout | When | Navigation | Add, Edit and details open as |
|---|---|---|---|
| Phone | Width under 640 px, or height under 500 px (a phone held sideways) | Tab bar and a round add button | Bottom sheets that drag to dismiss; closing a month is full screen |
| Tablet or narrow window | 640–1023 px | Icon rail | Centred dialogs; pickers as popovers |
| Desktop | 1024 px and wider (the Mac) | Grouped sidebar, keyboard shortcuts, ⌘K | Side panels beside the list; pickers as popovers |

- The month, the filters, the selection and the open sheet or panel are kept in the URL: Back closes a sheet, a reload keeps the view.
- **Phone tabs** (D1): Home · Transactions · Inbox (badge) · Wealth · More, and a round **Add transaction** button at the trailing end of the tab bar. **Wealth** has three segments: Net worth, Accounts, Investments. **More** lists Budgets, Stats and Month close (planning), Categories and Settings (setup), Backup & export, Import statement (v0.54) and System status (data). Each tab keeps its scroll position.
- **Mac sidebar:** **New** (`N`) and **Go to…** (⌘K), then Home, Transactions, Inbox; *Wealth*: Net worth, Accounts, Investments; *Planning*: Budgets, Stats, Month close; *Setup*: Categories, Settings, Backup & export, Import statement (v0.54), System status. Keys: `N` new transaction, `/` search (on Transactions it focuses the search field; elsewhere it opens ⌘K, which offers "Search transactions for …"; v0.39), ⌘K go to a page or run an action, `j`/`k` move in a list, Enter open or save, Esc close, `?` list the keys. Pages use the width (two columns, tables, list and detail side by side).
- **One job per screen.** **Home** is this month's spending: spent against the total budget with the expected-by-today mark, every category with its spent, limit and pace (§6.11), a card when the Inbox has items, and the latest transactions. Account balances, net worth and investments are not on Home: they move to the Wealth area.
- **Home's figures** (v0.34, UX_PLAN U6): in the base currency only; income is on Stats and in Transactions. No screen adds up spending by original currency any more (v0.35): transactions show their own currency, and Stats' currency view converts the totals into one currency. The categories listed are those with a limit or spending in the month, Uncategorized and Unaccounted included, ordered over budget, then over pace, then by amount; the first 8 show, and **All categories** expands the rest in place. A category's sheet shows its sub-categories (the category's own rows as "Other", D4) and latest transactions, with **Edit limit** (categories that can have one, §6.11) and **Add expense** (the form with the category set).
- **Pages:** `/` Home · `/transactions` · `/add`, `/transactions/:id` · `/inbox` · `/net-worth` · `/accounts`, `/accounts/:id` · `/investments` (was `/portfolio`) · `/budgets` · `/stats` (was `/reports`) · `/months` · `/statements` (v0.54, §6.8) · `/more` and its setup pages. `/reports…` and `/portfolio…` redirect for good, query kept.
- **Nothing disappears:** every feature that exists stays reachable; UX_PLAN.md §5.5 lists what moved where. "Updated just now" and refresh leave the page headers: a banner shows only when offline or a refresh failed, and **Refresh** is in More and ⌘K.
- **Number format** (D2): Indian digit grouping by default for every currency (₹12,34,567.89); International stays as a setting. Exact amounts (paise only when not whole) in lists, balances, month-close figures and prices; whole units in totals, budgets, net worth, P&L and summary tiles; compact (₹50K, ₹1.2L, ₹3.4Cr) only on chart axes and small tiles, never in lists. Never "−₹0": an amount that rounds to zero carries no sign (v0.49). A long amount never wraps. Percentages have one format (v0.49): whole ("34 %") in rows and summaries, one decimal ("34.5 %") where it matters (savings rate, P&L, allocation weights, net worth's change), "<1 %" (or "<0.1 %") for a sliver that would round to zero. Months are written "December 2026", "Dec 2026" or "December" alone, and short month names are the same everywhere ("Sep", not "Sept").
- **Look** (D12): iOS-style surfaces on the phone (grouped lists, large titles, sheets, a floating tab bar), a calm desktop app on the Mac (flat panes, tables, side panels); the system font; the teal accent. Every category has an icon and a colour, every account its logo (§6.1, §6.2).
- **Words** (v0.49, U16): one word per thing on every page. *Add* a new thing ("New" only on the Mac sidebar's button, `N`); *Edit*; *Delete* a transaction or a trade, *Archive* a category or an instrument, *Close* an account or a card, *Ignore* a message, *Remove* a monthly limit; *Lock* and *Unlock* a month; *Unaccounted*; *Uncategorized*; *Monthly limit* (the figure; *Set limit* and *Edit limit* the actions); *Spent* (a figure) and *Spending* (a total or a chart); *Net worth*; *Investments* (never "Portfolio"); *Stats* (never "Reports"); *Month close* (the area) and *Close ‹Month›* (the action); *Refresh* (fetch again), *Retry* (after an error), *Update* (a new version of the app); *Undo*.
- **States** (v0.49, U16): every page that loads data shows a skeleton while it loads, a sentence with one action when there is nothing to show, and the error with **Retry** when loading fails. Offline, a page never opened on this device keeps its skeleton and the banner says "Offline · this page loads when you're back online".
- **Theme** (D11): follows the system by default; Light or Dark can be chosen per device in Settings.
- **Settings** (v0.48, U15) in groups: *Appearance* (Theme, per device; Number format with examples), *Money* (the base currency and how other currencies are converted), *Inbox* (iPhone Shortcut and Mac sweep, linking to their guides; Paste messages), *Data* (Backup & export with the last backup's age, System status with its overall line), *About* (the version, the build's git commit, and its build date). No other settings are added.

---

## 7. Architecture

### 7.1 Overview

```
 iPhone Shortcut ─┐   Mac helpers ───────────────┐
                  │   · SMS sweep (run by hand)  │
                  │   · weekly DB backup ──► iCloud Drive
                  ▼                              ▼
 Mac / iPhone PWA ──HTTPS──►  Cloudflare Access (Google login / service token)
 (React, cached data)                        │
                                             ▼
                              Cloudflare Worker running Hono
                              ├─ /api/*      REST API
                              ├─ static      the built PWA
                              └─ cron        FX rates (prices: on demand)
                                             │  Drizzle ORM
                                             ▼
                                     D1 (SQLite)
```

### 7.2 Technology stack

| Layer | Choice | Notes |
|---|---|---|
| Frontend | **React + Vite + TypeScript**, **Tailwind CSS + shadcn/ui** | Installable **PWA** (vite-plugin-pwa); mobile-first |
| Data in the UI | **TanStack Query** with its cache persisted to IndexedDB; entries not yet sent wait in a separate **outbox** on the device (Phase 13, v0.53) | See §7.4 |
| Charts | **Recharts** (shadcn/ui charts) | |
| Backend | **Hono** on **Cloudflare Workers** | Small Express-like framework; the same code can run on Node if we ever leave Cloudflare |
| Database | **Cloudflare D1** (SQLite) | Managed, always on, free tier far beyond our needs |
| ORM | **Drizzle** | Typed queries and generated migrations; schema kept portable to Postgres |
| Validation | **Zod** | One set of schemas shared by frontend, backend and parsers |
| Auth | **Cloudflare Access** + Google login | No auth code in the app; free for up to 50 users |
| Scheduled jobs | Workers **Cron Triggers** | FX (prices are fetched on demand, v0.16) |
| Backups | `wrangler d1 export`, run weekly on the Mac by `launchd`; D1 Time Travel | See §6.10 |
| Excel files | **SheetJS CE** 0.20.3, vendored in the repository (v0.54) | Reads `.xls` and `.xlsx` statements in the browser, loaded only when a file is picked. The npm registry's version is old and has known vulnerabilities |
| Scripts | Node + `tsx` | Run locally on the Mac |
| Tests | **Vitest** (with the Workers test pool for API tests) | Parser tests against local sample files |
| Package manager | **pnpm** workspaces | |
| Hosting URL | `*.workers.dev` to start | A custom domain can be added later (config change only) |

### 7.3 Repository layout (planned)

```
apps/web                React PWA
apps/api                Hono Worker (API + serves the built PWA + cron handlers)
packages/core           shared types, Zod schemas, money & FX math, tally logic
packages/parsers        SMS templates + statement parsers (pure TS: browser, Worker, Node) — from Phase 9
scripts/                history import (with month-end rates), statement tools
scripts/mac/            Mac helpers: weekly backup (launchd), SMS sweep (run by hand)
scripts/py/             optional local Python helpers
docs/setup/             step-by-step setup guides for the owner
data/                   owner's sheets, statements, sample SMS — NEVER committed
backups/                local database exports — NEVER committed
SPEC.md                 this document (what and why)
IMPLEMENTATION_PLAN.md  phases, checklists, verification
DESIGN.md               technical design, kept current by every phase (from Phase 1)
AGENTS.md               rules for AI agents (CLAUDE.md imports it)
```

### 7.4 Data sync model

- **Phase 2 (first step):** the app's query cache (TanStack Query) is saved to IndexedDB, so screens show the last-known data instantly on open and refresh in the background. Saving needs a connection.
- **Phase 13 (offline entry, v0.53):** adding, editing and deleting a transaction, and confirming or ignoring an Inbox item, work without a connection. The entry is saved in an **outbox** on the device and sent when the app is open and connected (iOS has no Background Sync); until then it shows in lists, balances and the month's spending, marked as waiting. IDs are generated on the device (UUIDv7) and the server records an id once, so sending again never adds twice. The last three months of transactions are kept on the device for browsing. Reports, Net worth, Investments and Month close show the last figures from the server. Everything else needs a connection and says so.
- A rejected entry (locked month, closed account, deleted elsewhere) stays on the device with its reason until the owner fixes, retries or discards it.
- **Inbox offline** (v0.60): a message confirmed or ignored without a connection leaves the Inbox list and its badge at once, and the toast says that it is saved on this device only. Undo works while it waits (nothing is sent) and after it was sent (the server puts the message back). The sync sheet shows an ignored message with its sender and text and offers *Keep in the Inbox*. *Confirm all*, *Merge* and *Paste* need a connection.
- **Handled on another device** (v0.60): when another device confirmed or ignored the message first, this device's entry is refused with "Already handled on another device" and can only be discarded. It shows in no list and counts in no balance or spending, because the other device's decision stands. The device's own entry sent twice is recorded once and isn't refused.
- **Sync first** (v0.60): importing a statement, resetting a balance or updating a value, and locking a month work from the server's figures. While this device has waiting or refused entries they don't go ahead: one line says why, with *Sync now*, or *Review* for a refused entry. What was typed or ticked stays, and the line goes by itself once nothing is unsent. Offline they say that they need a connection.
- **Connected, but the server doesn't answer** (v0.60; a weak signal, a Wi-Fi without internet, an expired login): the app behaves as offline. It shows what is on the device, entries wait, and a refresh that fails never removes data from the device.
- **Foreign currency offline** (v0.60): today's exchange rates of the currencies of the active accounts are kept on the device, so such an entry doesn't ask for a rate.
- Throughout: the server is the source of truth. With a single user, the last write wins (an edit sends only the fields that changed, so edits of different fields on two devices both survive); no CRDTs or multi-device conflict resolution.
- iOS can evict PWA storage. The cache is rebuilt from the server; unsent entries can't be, so the app asks the browser for persistent storage when the first one is saved.

### 7.5 Authentication and access

- **Cloudflare Access** protects the whole app with a **Google login**, restricted to the owner's Google account. The Google OAuth client lives in the owner's existing free Google Cloud project (no billing required).
- The Worker also checks the `Cf-Access-Jwt-Assertion` header on every request, as defence in depth.
- **Machine clients** (iPhone Shortcut, Mac sweep script) use an Access **service token** (`CF-Access-Client-Id` / `CF-Access-Client-Secret` headers). It is scoped to `POST /api/inbox` only, so a leaked token can only add pending items. Tokens can be rotated. The Mac sweep keeps the Client ID and Secret in the Mac's login Keychain, entered from its menu (v0.29).
  - **In Access** (v0.28): the existing application gets a **Service Auth** policy for this one token, next to the owner's Google-login policy. There is no second application for the `/api/inbox` path: each Access application issues its own token to the browser, and two applications on one path would put Paste and the Inbox screen behind a second login that the app's background requests can't complete.
  - **In the Worker:** a token request reaches the Worker as an Access JWT with `common_name` = the token's Client ID, an empty `sub` and no email. The Worker accepts it only when that Client ID is the configured one, and only for `POST /api/inbox`. Every other route, including `GET /api/inbox`, confirm and ignore, still requires the owner's email. The token can add messages but can't read anything.
- Fallbacks, if Access can't be used: app-level Google sign-in handled by the Worker (no Zero Trust, so no payment-method prompt); if only the installed iPhone app has login trouble, Access's one-time PIN by email or using the app in a Safari tab. In Phase 2 the owner activated the Zero Trust Free plan, so Access is used.

### 7.6 Scheduled jobs (Cron Triggers)

| Job | When (IST, approx.) | What |
|---|---|---|
| FX rates | Daily, early morning | Fetch the latest rates and update the current rate per currency |
| Month-end reminder *(later)* | 1st of month | Push notification: "Close last month" |

The weekly backup runs on the Mac (§6.10), not as a Worker cron. Every job run is logged and shown on a "System status" screen. Each job has its own Cron Trigger, because the jobs of one trigger run in one invocation and share its CPU limit.

**On-demand jobs** (v0.16): logged and shown on System status like the scheduled ones, but started by the owner, with no Cron Trigger.

**Job states** (v0.48, U15), shown on System status as an icon and a word, computed in the browser from the last run, the last success and the time now:
- **Failed**: the last run failed, or a run is still `running` after **15 minutes** ("Didn't finish": a Worker stopped mid-run leaves its row running).
- **Late**: a scheduled job whose last success is older than its period plus a grace time: Exchange rates runs every 24 h with 6 h of grace, so it is Late after 30 h. **On-demand jobs are never Late** (they have no period; stale prices are the Investments page's warning, §6.6).
- **Running** (under 15 minutes), **No runs yet** (never run: neutral grey, not green and not a problem), **OK** otherwise.
- Problems are Failed and Late, listed first. The overall line, also More's System status line, reads "All good", "‹Job› is late" / "‹Job› failed" for one problem, "N problems" for several, or "No runs yet" when no job has run.
- **Capture** (v0.48): when the newest bank message from each channel was received (the latest `received_at` among stored messages per channel: iPhone Shortcut, Mac sweep, Paste; "Never" when none), so a Shortcut that stopped sending shows.

| Job | Started by | What |
|---|---|---|
| Stock prices | **Update prices** on the Investments page, or System status | The last few days' closes of every stock that isn't archived, from Yahoo Finance (§6.6). An archived instrument holds nothing |
| MF NAV | The same button (a separate request), or System status | The latest NAV of every fund that isn't archived (mfapi.in, AMFI's file as fallback) |

**Later (Phase 14, owner's idea, v0.14):** fetch prices and exchange rates automatically when a page opens, showing that the data is updating, to replace or back up the button and the FX job (prices moved to a button in v0.16). The fetches still go through the Worker for stocks: Yahoo sends no CORS header and refuses a browser's User-Agent; mfapi.in allows any origin (checked 2026-12-18).

### 7.7 Free-tier budget (re-verified 2026-12-17, Phase 2)

| Service | Free allowance | Expected use |
|---|---|---|
| Workers | 100,000 requests / day (reset 00:00 UTC); 10 ms CPU per request or cron run (time spent waiting on the network doesn't count); 50 subrequests per request; 5 Cron Triggers per account (re-checked 2026-12-18). Static-asset requests are free and unlimited (only `/api` requests count) | ~100 requests / day; light work only; 1 Cron Trigger (FX rates; prices are fetched on demand, v0.16) |
| D1 | 500 MB per database (5 GB total, 10 databases); 5M rows read and 100k rows written / day; Time Travel 7 days | A few MB |
| Cloudflare Access | Free up to 50 users. Cloudflare's setup docs say activating the Zero Trust Free plan asks for payment details, which aren't charged | 1 user + service tokens |
| Google OAuth client | Free | Login only |

Free-tier terms change. Re-check them in Phase 2 and whenever a provider announces changes.

---

## 8. Conceptual data model

The detailed schema goes in `DESIGN.md`. Main entities:

| Entity | Purpose | Key fields |
|---|---|---|
| `account` | Bank, card, wallet, cash, lent | type, currency, last4, cards (debit, add-on or replaced; v0.24), names on the account (v0.23), status, opened/closed dates |
| `category` | Two-level expense and income categories | parent, name, kind, archived, system flag, icon and colour (v0.30, U3) |
| `category_limit` | A category's monthly limit from a month on (v0.30, §6.11, U5) | category, start month, amount and currency (none = no limit), base amount and rate, pacing (linear / due at once) |
| `transaction` | Every money movement | type, date, time (v0.23), account, counter_account, amounts (original / account / counter / base), fx_rate, category, merchant, ref_no, latitude/longitude (v0.23), source, status, is_adjustment |
| `raw_message` | Every captured SMS, as received | channel, sender, body, received_at and the phone's UTC offset, latitude/longitude, text hash, status (pending / confirmed / merged / ignored, v0.27), transaction_id. Parsed in the app, not stored parsed |
| `message_event` | One decision on an Inbox item, append-only (v0.30, §6.7, U2) | kind (confirmed / merged / ignored / restored / unconfirmed), message ids, how they were grouped, template ids and parser version, the proposal with the text spans of each field, the result, the changed fields, confirmed from the form or the card, ignore reason, transaction |
| `sms_template` | The owner's own regex parsing rules (Phase 9c); the built-in ones ship with the app | institution, pattern, field mapping, the bank's time zone, twin templates, active |
| `statement_import` | One import of a statement (v0.54): one per press of Add; neither the file nor its name | account, parser and version, file hash, period, opening, closing, number of rows |
| `statement_line` | One statement row that was added, or linked to a transaction already in the app (v0.54): the raw record behind the transaction. Rows left alone and rows in closed months aren't stored | import, account, fingerprint (unique per account), booking date, signed amount, running balance, bank text, reference, status (added / matched), transaction |
| `label` | Free-text label for trips and events (v0.7) | name; linked to transactions many-to-many |
| `month_close` | One month's close | month, status (open / locked), kind (full / snapshot-only), combined with the next month (imported months), totals, legacy metrics (including the sheet's Invested, Extracted and Counted Expense for imported months), notes |
| `account_snapshot` | Actual balance of an account at month end | month, account, balance, source (manual / statement / import), corrected balance (v0.59: the live starting balance, beside the sheet's figure) |
| `instrument` | Stock or mutual fund | symbol, AMFI code, name, type, sector, price source |
| `folio` | Where a holding is kept (v0.11) | platform or folio name, active / inactive |
| `trade` | Buy / sell / opening position / split, bonus or demerger adjustment | instrument, folio, date, qty (pending for an MF buy until entered), price, charges, linked transaction |
| `price` | An instrument's current price (one per instrument, v0.17) | instrument, date, price, source |
| `month_price` | An instrument's month-end price, stored with the close (v0.17, Phase 8.7) | month, instrument, date, price, source |
| `fx_rate` | Current exchange rate, one row per currency (no history) | currency, rate per USD, rate date, source |
| `report_rate` | Month-end rate kept only for the reports' currency view (v0.8) | month, currency, rate, rate date, source |
| `job_run` | Log of scheduled job runs | job, started/finished, status, message |
| `import_batch` | One run of a history import | source file hash, kind, counts |

The v0.30 additions are additive (new tables and columns only).

All money is stored as **integers in minor units, with a currency code**. All user-data records have `created_at` / `updated_at` / `deleted_at` (for sync) and are soft-deleted or archived, never hard-deleted.

---

## 9. Security and privacy

- All data lives in the owner's Cloudflare account, on the owner's devices and in the owner's backup folder; nothing goes to third parties except price and FX lookups (which carry no personal data).
- Access is gated by Cloudflare Access (Google login) plus JWT verification in the Worker.
- No model, hosted or on-device, reads the owner's messages (v0.23): regex templates on the owner's Worker parse them.
- Statements are read in the browser. The file and its name are never uploaded or stored; only the rows the owner adds or links are (v0.54). Password-protected files aren't opened, so no password is ever asked for.
- The `data/` and `backups/` folders, `.dev.vars`, `.env` files and secrets are excluded from git.
- Service tokens have the smallest possible scope and can be rotated.

---

## 10. Roadmap

The step-by-step plan, with checklists, owner actions and a verification test for every phase, is in **[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)**. Summary:

| Milestone | Phases | Outcome |
|---|---|---|
| **A. Use it every day** | 1 Local MVP (accounts, categories, expenses on the Mac) · 2 Go live (Cloudflare, Google login, iPhone app, backups) | Real expenses recorded daily on Mac and iPhone |
| **B. Replace the cash sheet** | 3 Multi-currency & exchange rates · 4 Month-end close & tally · 5 History import · 6 Reports & trends | Monthly cash sheet retired; history since 2020 in the app |
| **C. Replace the portfolio sheet** | 7 Investments · 8 Automatic prices, Kite holdings check & net worth | Portfolio sheet retired |
| **D. Automatic capture** | 9 Inbox & SMS parsing (9a accounts ready for SMS: cards, grouping; 9b the Inbox; 9c Make template) · 10 Capture channels · 11 Statement import framework · 12 Remaining parsers | Most expenses arrive automatically; month end takes minutes |
| **E. Polish** | 13 Offline-first · 14 Extras backlog | Offline entry, XIRR, CAS import, … |
| **F. UX overhaul** (v0.30) | U0–U16 in [UX_PLAN.md](UX_PLAN.md): decisions, number format, message decision log, design foundation, app shell, budgets, Home, Add, Inbox, Transactions, Accounts, Net worth, Investments, Stats, Month close, setup pages, final pass | An app designed for the iPhone and for the Mac; budgets; a training dataset of message decisions |

The MVP is built and tested locally first (Phase 1) and deployed second (Phase 2). Each phase is small enough for an AI agent to complete, and is verified by the owner before the next one starts.

## 11. Inputs needed from the owner

Placed in `data/` (never committed):

| # | Input | Needed by |
|---|---|---|
| 1 | Live start date and each account's balance on that date | Before daily use (after Phase 14) |
| 2 | Confirmation of the **base currency** (INR assumed) | Phase 3 |
| 3 | **Cash sheet exported as .xlsx**, all tabs, and the **expense app's export** (.xlsx) | Phase 5 (received 2026-12-18, in `data/import/`; re-exported before each re-run and at go-live) |
| 4 | **Portfolio sheet exported as .xlsx**, all tabs (including per-stock tabs) | Phase 7 (received 2026-12-18, in `data/import/`) |
| 5 | **3–5 sample SMS per bank and card**: card spend, UPI debit, ATM withdrawal, salary credit, card bill payment, a foreign-currency transaction. Account numbers may be masked, but the format must be exact. | Phase 9 (received 2026-12-20: the whole message history, exported from the Mac into `data/sms/`, plus pasted Mashreq samples in `data/samples/sms/`) |
| 6 | The list of **credit cards** in use | Phase 9 |
| 7 | **Recent statements per bank and per credit card**, as the Excel file the bank gives, in `data/Statements/` | Phases 11–12 (received 2026-12-23: HDFC bank, HDFC card, Mashreq personal and business, SBI; 2026-12-24: Axis bank; PNB and the Axis Flipkart card still to come) |

## 12. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Free tiers change or shrink | Usage is far below the limits; Drizzle and Hono keep a move to Postgres or Node at about a day of work |
| Workers free plan CPU limit (~10 ms per run) | Heavy work (PDF parsing, imports, backups) runs in the browser or on the Mac; scheduled jobs fetch small payloads; CPU time is measured with `wrangler tail` |
| Cloudflare asks for a payment method (Zero Trust, R2) | Free plans aren't charged; R2 is optional; the no-card fallback is app-level Google sign-in (Access one-time PIN also needs Zero Trust) |
| Login doesn't stick inside the installed iPhone app | Tested early in Phase 2; fallbacks: longer Access session, Safari tab, app-level Google sign-in |
| iPhone Shortcut automations don't always fire | Mac `chat.db` sweep, statements; the month-end tally catches anything left |
| Banks change SMS or statement formats | Templates are data, not code; "make template" flow; parser self-check and fixture tests |
| The phone filter drops a real transaction SMS (it has no money word, or contains an OTP, future-debit or mandate phrase) | The money words are generic and the drop phrases narrow; checked against the whole history (no transaction lost); `scripts/sms/check-filter.mjs` re-checks it after each export, and a format with no money word gets a word added; statements and the month-end tally catch the rest |
| Unofficial price sources break, or refuse Cloudflare's servers (Yahoo, mfapi.in) | Stocks: checked from Cloudflare first in Phase 8; prices entered by hand meanwhile, with a warning when they're old. MFs: AMFI's official file as fallback |
| D1 is Cloudflare-only (lock-in) | Portable schema via Drizzle; weekly full export; CSV export |
| Data loss | D1 Time Travel (~7 days) + weekly backup from the Mac to iCloud Drive + manual export before risky changes |
| Leaked service token | Scoped to `POST /api/inbox`; inbox items need confirmation; token rotation |
| iOS evicts PWA storage | The server is the source of truth; the cache rebuilds automatically |
| Legacy sheet formulas misread | Import script verifies every month against the sheet; mismatches block the import |

## 13. Success criteria

- Every month since June 2020 is visible in the app and matches the old sheet (apart from the owner-approved corrections in §6.5).
- At least 90% of expenses arrive automatically (SMS, statements) and only need a tap to confirm.
- Month-end close takes **under 15 minutes**, with unaccounted spend close to zero.
- The portfolio value and P&L update daily with no manual price entry.
- Running cost stays at **₹0 a month**, apart from an optional domain later.

## 14. Open questions

| # | Question | Needed by | Status |
|---|---|---|---|
| Q1 | Which credit cards are in use (bank, variant, currency)? | Phase 9 | Open |
| Q2 | Base currency: INR? | Phase 3 | Resolved 2026-12-18: INR; currencies in use INR, AED, USD |
| Q3 | OK to keep a small Google Sheet as the stock-price feed? | Phase 8 | Resolved 2026-12-18 (v0.14): no Google Sheet. Yahoo Finance, with prices entered by hand as the fallback; Phase 8 checks it works from Workers |
| Q4 | Exact formulas for *Extracted Money*, *Counted Expense* and *Deficit*, and which month each sheet row describes | Phase 5 | Resolved 2026-12-18: see the legacy table (§6.4) and §6.5 |
| Q5 | Is SMS forwarding to the Mac (Text Message Forwarding) enabled? | Phase 10 | Open |
| Q6 | Which banks and cards send email alerts to Gmail? | Phase 10 | Resolved 2026-12-19 (v0.22): none sends one for every debit, so there is no email channel |
| Q7 | Keep copies of statements in R2, or parse and discard? | Phase 11 | Resolved 2026-12-23 (v0.54): parse and discard; neither the file nor its name is stored (decided by the agent for the owner, to review) |
| Q8 | Are split or shared expenses needed (e.g. a bill shared with a friend)? | Phase 14 | Open |
| Q9 | Is capital-gains or tax tracking wanted? | — | Out of scope for now |
| Q10 | Initial category list | Phase 1 | Resolved 2026-12-17: two-level starter set (see DESIGN.md) |
| Q11 | Live start date (recommended: the 1st of a month) | Before daily use (after Phase 14) | Deferred 2026-12-17: the owner starts daily use only after all phases are built |
| Q12 | After a partial sell of a stock, Zerodha's average (first-in-first-out) and the app's (weighted average cost) differ: match Kite's cost, switch the app to first-in-first-out, or show the difference for information? (v0.19) | At the first partial sell | Open |
| Q13 | How is a transaction's location shown (map, place name, nearby merchant)? Latitude and longitude are stored from v0.23 | After Phase 9 | Open |

## 15. Decision log

| Date | Decision | Reason |
|---|---|---|
| 2026-12-17 | Web app installed as a **PWA** on Mac and iPhone; no native app | One codebase, free, enough for the use case |
| 2026-12-17 | Host on **Cloudflare** (Workers + D1 + Access; R2 optional) | Generous free tiers, always on, no servers to maintain, one account |
| 2026-12-17 | **Hono + D1 + Drizzle** chosen over Node/FastAPI + PostgreSQL | No cold starts (important for Shortcut POSTs), zero ops, no second provider; Drizzle keeps a later move to Postgres cheap. Neon Postgres + Hyperdrive was the runner-up |
| 2026-12-17 | **TypeScript end to end**; Python only as local scripts | Parsers must run in browser, Worker and scripts; Python hosting free tiers sleep or need billing |
| 2026-12-17 | **Cloudflare Access with Google login** for auth | No auth code to write; free; supports service tokens for automation |
| 2026-12-17 | **No live bank APIs**; capture through SMS, email and statements | Owner's requirement; Account Aggregator access isn't free |
| 2026-12-17 | **Custom parser per bank and per card statement** | Formats differ; per-parser self-check gives reliable data |
| 2026-12-17 | **Auto-captured transactions stay pending until confirmed** | Owner's requirement; accuracy over automation |
| 2026-12-17 | **Full ledger + month-end snapshot reconciliation** | Shows exactly where the money goes and where tracking leaks |
| 2026-12-17 | **Multi-currency** with per-transaction original, account and base amounts, daily FX, and a separate FX-effect line | Mashreq (AED) and foreign card spends; avoids false "spend" from rate moves |
| 2026-12-17 | Start on the **workers.dev** URL | Free; a custom domain can be added later without code changes |
| 2026-12-17 | **Build incrementally: local MVP first, then deploy**, then one phase at a time per IMPLEMENTATION_PLAN.md, each verified by the owner before the next | Owner's preference: value early, less risk, phases sized for AI agents |
| 2026-12-17 | **AI agents follow AGENTS.md and IMPLEMENTATION_PLAN.md**; DESIGN.md is a living technical reference created in Phase 1 and updated by every phase | Agents in different tools share the same rules; the owner can follow progress |
| 2026-12-17 | **UI: Tailwind CSS + shadcn/ui, TanStack Query, Recharts** | Well-known, accessible components; simple data fetching with a persisted cache; React-friendly charts |
| 2026-12-17 | **Caching in two steps**: persisted query cache from Phase 2; local database with delta sync and offline entry in Phase 13 | Data on the device early, without building sync before it's needed |
| 2026-12-17 | **Backups run on the Mac** (weekly `wrangler d1 export` to iCloud Drive) instead of a Worker cron to R2 | Workers free plan CPU limit; R2 may need a payment method; iCloud gives an off-site copy |
| 2026-12-17 | **MF NAV primary source: mfapi.in per scheme; AMFI file as fallback** | Small responses fit the free plan's CPU limit; same AMFI data |
| 2026-12-17 | **Card payments, lending and repayments are stored as transfers**; month-end gaps are recorded as expenses in the system category "Unaccounted" | Fewer special cases; gaps stay visible in reports |
| 2026-12-17 | **Transactions dated before an account's opening date are rejected**; the balance is opening balance + transactions on or after the opening date | Keeps balances and the month-end tally unambiguous (owner's choice, Phase 1) |
| 2026-12-17 | **Daily use starts only after all phases are built**, not at the end of Milestone A. Phases are still built, deployed and verified in order, but with test data. Before daily use, the owner picks the live start date (Q11), the production database is cleared of test data (with a backup and the owner's approval), the weekly Mac backup job is installed (built in Phase 2, `scripts/mac/install-backup.sh`), and real accounts are entered | Owner's choice (Phase 2); until then production holds only test data, so there is nothing worth backing up |
| 2026-12-17 | **Corrected the implied-spend formula**: the FX effect is *added* (a gain lowers implied outflow), with precise definitions added | v0.1 had the sign wrong |
| 2026-12-18 | **Exchange rates are stored per USD as integers scaled by 10¹⁰**; conversion uses integer (BigInt) maths with half-away-from-zero rounding, crossing via USD | Exact and reproducible (R13); 10 decimal places is more than any source gives |
| 2026-12-18 | **Only the latest rate per currency is kept (no daily history); each transaction stores the rate it used and its base amount** | Owner's choice: the transaction is the record, so a daily series would be stored but never read. Daily history, on-demand historical fetches and a backfill command were built first and removed as over-engineered |
| 2026-12-18 | **The latest rate is used if at most 7 days old, shown and editable; otherwise the owner enters it.** No averaging | An average isn't a rate anyone got; asking only when rates are missing keeps entry fast |
| 2026-12-18 | **Month-end rates are stored with each month's close** (Phase 4) and fetched once per month for imported history (Phase 5) | The tally's FX revaluation needs one rate per month, not per day |
| 2026-12-18 | **Transactions store the received side's base amount (`counter_base_amount`) and an estimated/actual flag (`amount_is_estimate`)** | Phase 4's conversion difference needs both sides; foreign spends are often entered before the card's actual charge is known |
| 2026-12-18 | **Until Phase 7, Net invested = transfers from Total Cash accounts into `other` accounts, minus transfers back**; SIPs are recorded as transfers to an "Investments" account of type `other`, and the sheet's "Wallets/Other" is a `wallet` account | Owner's choice (Phase 4): automatic, no manual figure, and the per-account identity stays exact. Phase 7 replaces it with real investment transactions |
| 2026-12-18 | **Month-end rates are prefilled from a dated source for the month's last day**, the latest rate as fallback, editable; the first closed month also stores an opening rate | Closing usually happens days after month end, when the latest rate has moved; the FX revaluation needs the previous month's rate |
| 2026-12-18 | **Locking stores the tally's figures; a locked month also blocks edits to account opening balances and dates that would change it** | Locked months must not change silently (§6.4) |
| 2026-12-18 | **The legacy metrics follow the full cash sheet (Q4):** a row dated early in M+1 is M's close; Deficit = Invested + Extracted + Counted Expense − Total Reduction; Asset Value was the portfolio's market value; Passive Income was market gain; legacy Total Cash includes card debt | Read from all 77 rows of the sheet and confirmed by the owner (Phase 5 planning). The v0.6 reading came from the first two rows, where Counted Expense was 0; HDFC and Axis were always entered net of their cards' dues |
| 2026-12-18 | **Passive income is reported in two parts: realized (interest, dividends, booked profit) and market gain** | Owner's choice: the sheet mixed them, and a market gain that hasn't been realized isn't money received |
| 2026-12-18 | **Extracted Money is an expense** (Gifts & donations); **real estate is an expense** in a new Property category, never an asset; real-estate purchases the sheet left out of Counted Expense are added as Property expenses in the import (owner-approved corrections, kept in the git-ignored import configuration) | Owner's choice: the app tracks only what has a known value at any moment; it keeps management simple and can be revisited later |
| 2026-12-18 | **The expense app's history is imported** (expenses and refunds only, since October 2023) onto one closed "Imported expenses" account; its trip ledgers become labels; its categories are mapped onto the app's, with "Other" as the catch-all | Gives real category history from October 2023; the export never says which account paid, and the owner keeps a real account for every expense only from go-live |
| 2026-12-18 | **Labels** on transactions (trips, events); a short category list, with **Property** and **Other** added | Owner's choice: specifics such as a trip are labels, not categories; too many categories are hard to manage |
| 2026-12-18 | **Imported history uses the owner's own exchange rates** (the sheet's formulas, the expense app's rate per expense); nothing is fetched for history | Supersedes "fetched once per month for imported history" above: only the owner's rates reproduce the sheet's numbers within ±₹1 |
| 2026-12-18 | **The history import is re-run until go-live; at go-live the last imported month's balances are entered split by real account** (each card separately), with the same total | The owner keeps using the sheets and the expense app until all phases are built (v0.4); replaces "the last imported month's balances must equal the live opening balances" |
| 2026-12-18 | **Investments direction (details in Phases 7–8):** holdings snapshots instead of a trade ledger; stock holdings from an owner-started Kite sync (a narrow exception to the "no broker APIs" non-goal); mutual funds updated by hand; Yahoo Finance for stock prices; every mutual fund except the HDFC Sensex index fund; PassiveTrack not imported | The owner doesn't keep buy history; the broker applies splits and bonuses itself; Kite Connect's Personal plan is free, Groww has no free mutual-fund API |
| 2026-12-18 | **Reports count income and spending on every account**, as Home does; imported months take income from the sheet | One rule for imported and live months: imported expenses sit on the `other` account "Imported expenses", which the tally's Total Cash scope would leave out. Live figures differ from the tally only when an `other` account has income or expense rows |
| 2026-12-18 | **Savings rate = (Income − Spending − unexplained Unaccounted) ÷ Income**, only for closed and imported months | Owner's choice (Phase 6 planning): money that went missing still counts as spent, so the rate equals (ΔTotal Cash + Net invested − FX effect) ÷ Income. Recorded spending alone would overstate savings, especially before October 2023, when Counted Expense was an estimate |
| 2026-12-18 | **The Unaccounted chart includes imported months, as −Deficit**; live months show recorded gaps and the unexplained rest separately | Owner's choice: shows the trend since 2020; a live-only chart would stay empty until daily use starts |
| 2026-12-18 | **Reports can be viewed in another currency at each month's month-end rate**: the close's rate when stored, otherwise one fetched once and kept in a small `report_rates` table | Owner's choice to include the §6.3 currency view in Phase 6. One rate per currency per month, read only by reports: it doesn't bring back the daily history removed in v0.5, and it never changes a month's close |
| 2026-12-18 | **Labels can change on transactions in locked months** | Owner's choice (Phase 5): labels never change totals, so tagging old transactions (e.g. a past trip) shouldn't need an unlock |
| 2026-12-18 | **Imported months can be unlocked; locking one again keeps the sheet's figures**; the import refuses to re-run while one is unlocked and overwrites edits to imported rows | Owner's choice (Phase 5): history can be corrected in the app (e.g. recategorising an expense), while the sheet's figures stay the reference for the legacy metrics |
| 2026-12-18 | **Imported rows have stable ids; a re-run upserts them and soft-deletes the rest** | Keeps soft delete only (R15) and the unique indexes on months, snapshots and rates, without duplicating rows across runs |
| 2026-12-18 | **In-app "Download backup"**: the browser builds a data-only SQL dump from paged API reads | Owner's choice (an idea from Phase 2): a backup from the iPhone too. The Worker only serves pages, so it stays within the free plan's CPU limit (R19); the SQL format restores with the existing wrangler tooling |
| 2026-12-18 | **Reports fold a skipped (combined) month's transactions into the next month** | Owner's choice (v0.10): the month page already does this (Phase 5), and it keeps the next month's spending equal to the sheet's Counted Expense + Extracted Money |
| 2026-12-18 | **An edited imported month keeps the sheet's Savings; its unexplained Unaccounted absorbs the change in spending** | Owner's choice (v0.10): the balances didn't change, so neither did the savings; an expense added later explains part of the Deficit. The month page uses the same rule |
| 2026-12-18 | **Investments are a trade ledger, with Kite as a check (supersedes v0.7's holdings snapshots)**: stocks import their buy lots from the sheet's per-stock tabs and the owner records later trades in the app; mutual funds start from opening positions, and the units of new buys are entered by hand; holdings are kept per folio, which can be inactive; Direct plans, Growth option (both Axis Small Cap folios included); the Kite check in Phase 8; ITC Hotels' cost from the 86.49 / 13.51 demerger split; closed positions and the HDFC Sensex index fund not imported | Phase 7.1 found dated buy lots for every held stock, reproducing the sheet exactly. Kite's API gives quantity and average price but no buy history, so it can check the ledger but not replace it. Bank messages don't carry MF units. The owner holds one scheme in two folios and keeps inactive holdings |
| 2026-12-18 | **Portfolio screen (v0.13):** reached from the sidebar, More and a Home card; trades without a transaction are limited to opening positions, splits or bonuses and corrections; imported trades are read-only; pending units can be entered in a locked month unless a locked month's booked profit would change | Owner's choices (Phase 7.7 planning): the bottom bar keeps its five slots; buys and sells must move cash, so they stay transactions; the only demerger so far came with the import; units arrive after a month is often closed, and they change only later sells' cost, so the guard protects exactly the stored figures |
| 2026-12-18 | **A buy or sell is one transaction whose trade follows it**; the amount is the cash moved, charges are part of it, and a mutual-fund buy may leave its units pending | One entry per buy, matching the bank debit (so the month's tally balances) while the holding keeps cost and charges apart like the sheet; units arrive days later from the fund platform |
| 2026-12-18 | **Stock prices from Yahoo Finance only, with prices entered by hand as the fallback; no Google price sheet** (Q3, v0.14) | Owner's choice (Phase 8 research): keeping a sheet in step with the portfolio is a maintenance chore. NSE's end-of-day file and broker data tokens cover Indian stocks only, while Yahoo also covers other markets (e.g. US stocks) if they're added. Manual prices already exist (Phase 7.7) |
| 2026-12-18 | **Scheduled price and rate jobs stay for now; fetching on demand when a page opens is a Phase 14 optimisation** | Owner's idea (v0.14): no dependence on scheduled jobs, and fresher data whenever the app is used. Deferred so that Phase 8 reuses the job pattern built for exchange rates in Phase 3 |
| 2026-12-20 | **No model reads the owner's messages, hosted (Workers AI) or on-device (Apple's Use Model); regex templates parse them and the owner reviews every result** (v0.23; replaces §6.7's parsing chain steps 2–3) | Owner: a third-party hosted model must not read the messages. Templates parse the whole history (1,576 of 1,576 transactions with 57 templates), so a model isn't needed. A local model on the Mac may be considered later |
| 2026-12-20 | **The phone filter drops only one-time codes, future debits and mandate messages, and checks no sender, bank name, amount or currency; the Shortcut triggers on any message containing a space** (v0.23) | Owner: the phone side must not be rigid, so a new card, format or currency (e.g. JPY on a trip) is never missed. Checked against the history: no transaction dropped. iOS allows one text condition and has no "any message" trigger, and `.` missed 12 real transactions |
| 2026-12-20 | **Every message that passes the filter reaches the server and nothing reaches the ledger without the owner; unparsed messages are listed for the owner to add or ignore**; matches with existing transactions are only suggested for Merge (v0.23) | Owner's choice: manual review of everything, with the regex only pre-filling fields; personal chats that pass the filter are accepted |
| 2026-12-20 | **Transactions from an SMS keep the time printed in the message (read in the bank's time zone) and the phone's latitude and longitude; how a location is shown is decided later (Q13)** (v0.23) | Owner: the time and place help remember an expense. Banks print their home zone's time; arrival times on the history confirm it (median gap 0.1–2 minutes) |
| 2026-12-20 | **FASTag is not an account: money paid to it is an expense in Parking & tolls, and tolls deducted from its balance are ignored** (v0.23) | Owner's choice: one fewer account to keep in step; ignoring the tolls avoids counting the money twice |
| 2026-12-20 | **Transfers between own accounts are found by pairing a debit with an equal credit in another own account within 3 days, and by the names recorded on the owner's accounts** (v0.23) | Owner: a debit from one own account plus the matching credit to another is a transfer, not an expense. The names cover a transfer whose other side sends no SMS; the owner records them when setting up the accounts |
| 2026-12-20 | **Debit cards are not accounts: a bank account lists its debit cards' last 4 digits, and a credit card account its add-on or replaced cards; within one institution no two active accounts share digits** (v0.24) | A debit card has no balance of its own; it only identifies the bank account that paid. Mashreq's debit-card SMS carry only the card's digits, so without the link the parser can't tell which of two Mashreq accounts paid. Old digits are kept so older messages still match |
| 2026-12-20 | **Accounts are grouped by type (Bank accounts, Credit cards, Wallets, Cash, Lent, Other assets) on the Accounts screen, Home and every account picker** (v0.24) | Owner: find accounts easily once each card is its own account. Grouping by type needs no new field |
| 2026-12-21 | **The phone filter also requires a money word (debit, credit, paid, sent, received, card, account and others, §6.7); it still checks no sender, bank name, amount or currency** (v0.25; narrows the v0.23 filter row) | Owner: a bank login alert reached the server. The words stay generic so a new bank or wording still passes. Checked against the history: 2,531 sent instead of 3,659, no transaction lost, and every login or password-reset alert dropped |
| 2026-12-21 | **A card is closed, not removed, when it is blocked or replaced; an inbox item whose digits match none of the owner's accounts is flagged "Not your account" and needs an account picked by hand to be confirmed** (v0.26) | Owner: a blocked card must stay so older records still refer to it, while cards closed before the app aren't worth adding. Some alerts on the phone belong to accounts that aren't the owner's or aren't tracked; the owner handles them by hand in review, wants them flagged so they aren't added by accident, and wants no per-account setup for them |
| 2026-12-21 | **Parsing, matching and grouping run in the app over stored raw messages; the server stores messages and decisions and writes a transaction only on Confirm; accounts are matched by digits first, with bank aliases** (v0.27) | The Worker's CPU limit (R19) rules out grouping hundreds of messages per request; nothing needs re-processing when accounts change; no pending rows enter the ledger, whose queries already count only confirmed rows. The owner's institution names don't match the templates' bank keys |
| 2026-12-21 | **The Inbox replaces Accounts in the bottom bar; Make template and the Templates screen move to Phase 9c** (v0.27) | Owner's choice: the Inbox is a daily queue, Accounts is opened rarely. The 57 built-in templates read every transaction in the history, so the Inbox ships sooner without them |
| 2026-12-21 | **The same SMS text within 24 hours is one message** (v0.27; replaces "sender + body + timestamp") | Channels report different times for one SMS and a paste has none; identical texts recur for different events days apart (monthly cashback, remittances) |
| 2026-12-21 | **`POST /api/inbox` also takes a single message as a flat object, and reads the UTC offset from `receivedAt`** (v0.28) | In Shortcuts, a flat JSON body is one row per variable, while `{ messages: [ { … } ] }` needs an Array holding a Dictionary. A wrong nesting level fails silently in a background automation, which would only show as missing transactions. The ISO 8601 date the Shortcut sends already carries the offset. For the same reason the endpoint forgives the forms a Shortcut field produces (an empty string, a number as text), and a flat message defaults to `shortcut`: a 400 there loses the SMS with no visible error. A `Z` time leaves the offset empty because `toISOString()` always ends in `Z`, whatever the device's zone |
| 2026-12-21 | **The service token is a Service Auth policy on the existing Access application, and the Worker accepts it only for `POST /api/inbox`** (v0.28) | Cloudflare issues one browser token per Access application (`aud`). A second application for `/api/inbox` would need its own login, which the installed app's background requests can't complete. Its overlap with the whole-app application isn't documented either. The Worker check (tested) is the scope: a leaked token can only add pending messages and can't read any |
| 2026-12-21 | **The Mac sweep is run by hand from a terminal console, not hourly by `launchd`: the owner types how many days back to scan, and no position is saved; the server's raw deduplication drops what is already stored. The service token is kept in the Mac's Keychain** (v0.29; replaces the hourly job of v0.22–v0.28) | Owner: they run it when they choose (daily, weekly or monthly) and decide how far back. The server already stores one copy of a text within 24 hours of the same time, and a scan sends each SMS with its received time, so a re-scan needs no state on the Mac. The terminal app gets Full Disk Access once, rather than a background job. The Keychain keeps the secret encrypted and out of the repo, as for the backup job's Cloudflare token |
| 2026-12-21 | **Milestone F, the UX overhaul (v0.30): the owner accepted every recommendation D1–D15 of UX_PLAN.md §7** | Owner's review of the app on 2026-12-21: it looks like a web page resized for each screen, Home mixes spending with wealth, Add has too many fields, and the Inbox doesn't show what will be recorded. The decisions below shape every screen, so they are settled once before anything is rebuilt |
| 2026-12-21 | **D1 Navigation: phone tabs Home · Transactions · Inbox · Wealth · More, with a round add button beside the tab bar; Wealth = Net worth · Accounts · Investments; on the Mac a grouped sidebar** (v0.30, §6.12) | One job per tab; Accounts and Portfolio were hidden in More. Five tabs is the most an iPhone tab bar shows; the add button stays within thumb reach without taking a tab |
| 2026-12-21 | **D2 Number format: Indian grouping by default for every currency; whole units in totals, exact amounts in lists and balances; compact only on chart axes and small tiles** (v0.30, §6.12) | Owner reads amounts in lakhs and crores. Mixed paise in totals made figures side by side inconsistent. "Cr" also means credit on Indian statements, so compact figures stay out of lists |
| 2026-12-21 | **D3 Add offers Expense · Income · Transfer up front; Refund, Buy and Sell investment under More; Record refund on an expense; Invest and Redeem also on an instrument's page** (v0.30, §6.2) | Three types cover almost every entry; six in a grid slowed every add. Rarer types stay one tap away (Apple HIG, NN/g: three segments at most up front) |
| 2026-12-21 | **D4 "Other" at the sub-category level records the parent category itself, shown as "Food › Other"** (v0.30, §6.2) | No new rows under every category, and totals per category are unchanged |
| 2026-12-21 | **D5 A sub-category under several categories is a separate sub-category with the same name, shown with its parent** (v0.30, §6.2) | Already allowed by the schema. Linking one sub-category to several parents would make totals per parent ambiguous |
| 2026-12-21 | **D6 Budgets: a monthly limit per top-level category, carried forward until changed (from this month or only this month), entered in any currency and converted once when saved; linear pace with Due at once for fixed bills; no rollover and no income budgets; the total is the sum of the limits plus Unbudgeted** (v0.30, §6.11) | The owner's request (set once, moves to every month, any currency, spent vs limit vs linear pace). Dated rows carried forward keep history without a month-start job. Converting once matches how transactions are converted. Rollover and sub-category limits can be added later |
| 2026-12-21 | **D7 Bank logos are downloaded once from public-domain or CC0 sources or the institution's own site icon and bundled with the app; a coloured monogram otherwise; never fetched at runtime** (v0.30, §6.1) | Works offline, needs no API key, and no third party learns which banks are used. Brandfetch's free tier forbids storing its logos; logo.dev needs a key |
| 2026-12-21 | **D8 Amount entry: an in-app keypad with + − × ÷ on touch screens; a text field that accepts sums on the Mac** (v0.30, §6.2) | The iPhone's decimal keyboard has no operators and overlays part of the form in a home-screen web app |
| 2026-12-21 | **D9 Inbox bulk confirm: "Confirm N ready" for complete items without warnings, at most 25 at a time, with one Undo** (v0.30, §6.7) | Most items need only a glance; complete items with no warning are safe to batch, and Undo replaces a confirmation dialog |
| 2026-12-21 | **D10 Message decision log kept for good; exported only to a file saved on the Mac; no hosted service** (v0.30, §6.7, §6.10) | The data is for training a small local model later; every decision counts, and nothing private leaves the owner's devices (R10) |
| 2026-12-21 | **Message dataset: one line per message group (latest decision plus history); every decision logged, even without the client's proposal** (v0.31, §6.7, §6.10) | Each line is one training example with no de-duplication; no decision goes unrecorded while an older cached app is still open |
| 2026-12-21 | **A category's colour is set on the top-level category and shared by its sub-categories; each category has its own icon** (v0.32, §6.2) | One colour per family keeps lists and charts readable; the icon tells sub-categories apart (owner, U3 Session C planning) |
| 2026-12-21 | **D11 Theme follows the system, with Light or Dark per device in Settings** (v0.30, §6.12) | The system default stays; a per-device override costs little |
| 2026-12-21 | **D12 iOS-style surfaces, the system font, and the existing teal accent** (v0.30, §6.12) | Looks like an app on the iPhone; the teal is already the app icon and theme colour |
| 2026-12-21 | **D13 Add and Edit open as a side panel from 1024 px, a centred dialog at 640–1023 px, a sheet on phones** (v0.30, §6.2) | On the Mac the list stays visible while entering; on the phone a sheet keeps the page underneath and its scroll position |
| 2026-12-21 | **D14 Limits are edited on a Budgets page and with Edit limit in a category's sheet on Home** (v0.30, §6.11) | One place to plan the month, and a shortcut where a category's spending is seen |
| 2026-12-21 | **D15 Stats and Investments offer both YTD (January–December) and FY (April–March); realised P&L is shown for the FY** (v0.30, §6.6, §6.9) | A calendar year suits spending trends; the Indian financial year (April–March) is the one that matters for realised gains |
| 2026-12-22 | **Home shows base-currency totals only; its category list holds the categories with a limit or spending, system ones included, ordered by urgency, 8 then All categories in place** (v0.34, §6.12) | Owner's choices (U6 planning): Home answers how the month's spending is going, in one currency; Stats already has a currency view, so the per-currency toggle moves there. Uncategorized and Unaccounted are real spending, so Home shows them even though they can't have a limit |
| 2026-12-22 | **Correction: no screen adds up spending by original currency after U6** (v0.35, §6.9, §6.12) | v0.34 assumed Stats' currency view was the per-currency breakdown; it converts the totals into one currency instead. Recorded as it is built; whether to add a by-original-currency view (e.g. on Stats in U13) is the owner's call |
| 2026-12-22 | **Add remembers the last account per type; the currency chip never switches the account** (v0.36, §6.2) | Owner's choices (U7 planning): a foreign spend on the usual card is the common case abroad, and switching accounts silently from the currency chip would record it on the wrong account. Per type, because income and transfers usually start from a different account than spending |
| 2026-12-22 | **Inbox: Undo on every Confirm; Confirm all ready limited to items in their account's currency, without trades; the Mac shows the form beside the list in the page** (v0.38, §6.7) | Owner's choices (U8 planning): every Inbox action can be undone the same way; items that need an exchange rate, units or a fund go through the form, and the batch then needs no rate lookup, so 25 items stay within the Worker's query limit; a form in the page keeps the list usable from the keyboard |
| 2026-12-22 | **Transactions: day groups with each day's net spending, a summary of the filtered list, filter chips with sheets over the same URL parameters, sort by amount, and on the Mac a table with the Edit form beside it (`?txn=`)** (v0.39, §6.2, §6.12) | Decided by the agents building U9 for the owner (2026-12-22, to review): the day totals and the summary use Home's spending rule so the figures agree; keeping the URL parameters keeps every inbound link working; the form in the page is the pattern the owner chose for the Inbox (v0.38), so `j`/`k` keep working while it is open |
| 2026-12-22 | **Accounts: credit cards read "Outstanding" or "In credit"; the list's summary is Cash and Card debt; the account page's actions (Add, Transfer or Pay bill, Update value, ⋯ Edit and Close, Close card with Undo); the month-end trend takes the closed figure, else the ledger's** (v0.40, §6.1, §6.2, §6.9) | Decided by the agents building U10 for the owner (2026-12-22, to review): a minus sign on a liability confuses, and an overpaid card must not read as debt; the summary answers "how much cash, how much owed" while Net worth (U11) has the full composition; each action has one place, and Undo replaces a confirmation where nothing is lost (a closed card is kept, v0.26); snapshots alone would leave every month that isn't closed empty, and the ledger figures come from transactions the report already loads |
| 2026-12-22 | **Net worth page: change since the latest stored month-end; composition in six classes (Cash, Stocks, Mutual funds, Lent, Other assets, Card debt) with shares of the assets; the bridge from the previous stored month-end through Saved, Market, Currency, Unaccounted and Other changes to the closing or today's figure; no waterfall without a stored opening; imported months without Currency; history of stored month-ends with ranges and a month's waterfall at `?month=`** (v0.41, §6.6, §6.9) | Decided by the agent building U11 for the owner (2026-12-22, to review): one "today" figure on the page, and a residual so the bridge always adds up; an open previous month gives no usable market figure (its Asset Value isn't stored), so splitting from it would mislead; the sheet's Deficit already contains FX, so a 0 there isn't a measured 0; balances by account are Accounts' job, the composition answers what the wealth is made of |
| 2026-12-22 | **Tally: an `other` account opened during the month isn't market gain; Net invested in other assets kept with the tally; the current month's draft uses the latest stored rate, fetching only when none is stored** (v0.41, §6.4) | Decided by the agent building U11 for the owner (2026-12-22, to review): otherwise adding an asset reads as an investment gain on the Net worth page; the market drill needs the other assets' part; the draft and the hero then use the same rates (so the bridge's residual is 0) and the Net worth page no longer makes an outbound rate request on every visit. Locked months keep their stored figures |
| 2026-12-22 | **Investments: since month-end = current value − (the reference month-end's value + net invested since), a Kite correction counted as invested; the reference month-end is the last ended month with stored month-end prices, else the one before; a holding without a current price is valued at its latest month-end price, else at cost, labelled and counted, in every total, net worth and the current month's draft; the stale rule stays 3 working days, now flagged per row and counted; allocation as bars by type, stocks by sector and funds by fund category; realised P&L for the FY with the calendar year and all time beside it** (v0.42, §6.4, §6.6) | Decided by the agent building U12 for the owner (2026-12-22, to review): values (not prices) make the figure immune to splits and bonuses, and a correction must not read as a market gain; early in a month, before the close's price step, the month before still gives a correct, dated figure, and nothing is fetched on a page load (R19); zero understates net worth far more than the last known price; prices are fetched only on demand, so "older than the last trading day" would flag nearly every holding most mornings; a treemap reads poorly with 5–30 holdings and would need a dependency; D15 asks for the FY first and both periods offered |
| 2026-12-19 | **No email capture channel; bank messages arrive by SMS (iPhone Shortcut, Mac sweep) or paste, and statements are the safety net** (v0.22; drops the Gmail → Apps Script channel, Q6) | Owner: the banks and cards don't send an email alert for every debit, so email can't back up SMS, and the script would be one more thing to maintain. The `email` value of a transaction's `source` stays (no schema change) but is unused |
| 2026-12-19 | **Update value on every account, with a required reason** (v0.21): the difference is one adjustment on the chosen date, in "Unaccounted" on Total Cash accounts and in a new system category "Value change" on `other` accounts, which is neither income nor spending. It also settles how an `other` account's value is entered between closes (Phase 8.7) | Owner's choice: when a balance is wrong, override it and note why. As a transaction it keeps the ledger, the month close and the reports in agreement, and reuses the locked-month rules, editing and the history. Money missing from a cash account is still spending nobody recorded, so it stays visible as Unaccounted |
| 2026-12-19 | **Live months' Asset Value = holdings at month-end prices + `other` accounts' closing balances** (v0.21); a month locks only with a price for every held instrument, fetched in its own request when the close opens and editable until the lock | Market gain becomes real (Phase 8.7). Fetching about 30 prices during the month page's own load would break the Workers 10 ms CPU limit |
| 2026-12-19 | **Corporate actions are fixed by an agent session, not by the owner** (v0.20): the Kite check states each condition it can't resolve under Needs an agent session, Copy for the agent copies them, and the `/kite-fix` skill fixes the numbers in the production database after a backup. Splits and bonuses go to the agent too; Match Kite is for missed or mistyped buys | Owner's choice: Kite holds the true numbers and the owner doesn't want to enter corporate actions. The demerger cost split (option B) needs the company's published ratio, which an agent can look up |
| 2026-12-19 | **Kite is the source of truth for stock quantities and costs; the Kite check offers Match Kite; no tradebook import** (v0.19). Exceptions: a demerged stock keeps the app's cost split; a stock with a partial sell is decided at the first one. The check also takes Kite's last price | Owner's choice after the first Kite login: Kite holds the broker's own records. The demerger exception (owner, 2026-12-19) because Zerodha counts the demerged part of the parent's cost twice (seen on two of the owner's stocks). Kite's API has no trade history, and every quantity already matches, so a tradebook import isn't worth building |
| 2026-12-19 | **The portfolio sheet is retired; the app is the record for investments** (v0.18). The Kite check's differences are fixed in the app with corrections, not by editing the sheet and re-importing | Owner's choice: the sheet is no longer maintained, and the owner moves to the app gradually. The first Kite login (Phase 8.3) found 4 differences, all errors or gaps in the sheet |
| 2026-12-19 | **One current price per instrument; month-end prices stored with the month close** (v0.17; replaces v0.13's one price per instrument per day) | Owner's choice, for consistency with exchange rates (one current rate per currency, month-end rates with the close). Only the current price and month-end prices are used: holdings, net worth and the stale warning use the current one, Asset Value the month-end ones. Daily rows would only have been a by-product |
| 2026-12-22 | **Locked imported months don't block opening-balance or opening-date changes** (v0.43) | Owner's choice: imported accounts start at opening balance 0 dated mid-2020, and every imported month is locked, so their starting point couldn't be set without unlocking ~78 months or recording an Unaccounted adjustment. Imported months keep the sheet's figures and open from snapshots, so nothing they store changes |
| 2026-12-22 | **Stats: periods 1M, 3M, 12M, YTD, FY, All and Custom over the same URL parameters; key figures against the previous period (YTD and FY: the same months a year earlier) and the 12-month average, the previous period's last month prorated when the period ends today; each month's net-worth drivers from the stored figures through the Net worth page's bridge; selections pushed per drill level and replaced at the same level; links only to non-empty transaction lists; CSV gains FX effect and Market gain** (v0.44, §6.9) | Decided by the agent building U13 for the owner (2026-12-22, to review): old links and drill-downs keep working; a year to date compares with the same months last year, not the months before January, and comparing 5 days of a month with a whole month would read as a 70 % drop (Budgets already pace linearly, D6); Stats and Net worth must tell the same story from the same stored figures, and the live tally is too heavy to run for every month of a report (R19); clicking through months on the Mac mustn't stack dozens of history entries; imported months have totals only |
| 2026-12-22 | **Month close as a checklist that saves per row; Lock in the checklist needs every gap resolved while the API's rule stays; Record as unaccounted asks for a reason kept in the note; credit cards asked as the outstanding amount** (v0.45, §6.4; decided by the agent for the owner during U14, to review) | Research 05 §5: a gap that is as easy to wave through as Matches goes unfound, and every gap can be resolved in one step (Find it or Record). Saving on Enter or leaving the field, not per keystroke, keeps the live tally's Worker CPU down. A reason needs no migration in the note. Cards read as "Outstanding" everywhere since U10, and the iPhone's decimal pad has no minus key |
| 2026-12-22 | **The month review: figures from the monthly report against M−1 and the 12-month average (at least 3 months); biggest changes and unusual items with a 1 % of spending floor and a 1.5× ratio; "matched without an adjustment" for tracking; fixed neutral sentences** (v0.45, §6.4; decided by the agent for the owner during U14, to review) | One definition across months (the report's), thresholds that keep small categories from shouting, and an honest tracking measure the data supports (the first balance typed isn't stored). Neutral wording after research 05 §5 (Monzo's 2026 apology for judgemental summaries) |
| 2026-12-23 | **Manual Add points out a transaction that may already be recorded, with an inline line above Save that never blocks it; same rule as the Inbox's Merge suggestion, shared in core** (v0.47, §6.2, §6.7; UX_PLAN.md U7b, built after U14) | Owner: closes the deduplication gap where a transaction confirmed from the Inbox (SMS, later a bank's push notification) is typed again by hand. Inline rather than a confirm dialog, so equal genuine purchases cost no extra tap |
| 2026-12-23 | **The last backup is one server setting `lastBackupAt` written after a saved download (page or ⌘K), Overdue after 30 days; not per device as v0.30 said** (v0.48, §6.10; decided by the agent for the owner during U15, to review) | The backup is of the server's data, so a download on the iPhone should clear the Mac's warning too. A cancelled share sheet isn't a backup; a browser download can't be confirmed and counts. The Mac's weekly backup never talks to the app, so it isn't counted |
| 2026-12-23 | **Job states Failed (incl. a run still running after 15 min) · Late (a scheduled job past its period + grace: Exchange rates 24 h + 6 h) · Running · No runs yet · OK; on-demand jobs never Late; Capture from the latest `received_at` per channel** (v0.48, §7.6; decided by the agent for the owner during U15, to review) | Research 05 §6: problems first, a word with every state, "No runs yet" isn't green. On-demand jobs have no period, and stale prices already warn on Investments. A Worker killed mid-run leaves a `running` row forever. The Inbox's "Last message" (v0.38) uses the same column |
| 2026-12-23 | **Categories reorder in an Edit mode with ↑/↓ and drag, saved on Done through one all-or-nothing request per group (`PUT /api/categories/order`, the exact set of active non-system siblings, else 409); a restored category goes to the end; Home and Budgets keep their status and amount order, the category order breaks ties** (v0.48, §6.2; decided by the agent for the owner during U15, to review) | Research 05 §6: move up/down beside drag for accessibility; one atomic request can't leave half an order, and the exact-set check catches a category added elsewhere meanwhile. U6's Home order was the owner's choice |
| 2026-12-23 | **Logo files may be provided by the owner; they are committed as small copies, and also shown on mutual fund holdings and the Kite check** (v0.52, §6.1, §6.6; amends D7) | Owner's choice: the owner made the images. The full-size originals (28 MB) stay out of git in `data/logos/`; the copies total about 103 kB, cached by the service worker. The owner accepts that the set of files hints at the institutions used, although the registry is kept broad |
| 2026-12-23 | **Keyboard focus is kept** (v0.50, U16): Esc in a search field leaves it without clearing it; ⌘Enter works from any field of Add; a closed Add or Edit returns focus to its opener | Decided by the agent for the owner (to review): a keyboard-only run through Add, the Inbox, Transactions and Stats lost its place at each of these points |
| 2026-12-23 | **"Other" is reserved as a sub-category name; sub-category names used elsewhere are suggested** (v0.48, §6.2, D4, D5; decided by the agent for the owner during U15, to review) | D4 makes the sub-level Other the parent itself, so a real "Food › Other" row would mean two things; reusing a name across parents is allowed (D5) and suggesting it keeps names consistent |
| 2026-12-23 | **A closed account's hero is neutral (card colour, muted name and balance, the logo kept); a day total that rounds to ₹0 shows nothing; one percent and month format; one word per thing; Retry on every load error; offline, a never-loaded page says it waits for the connection** (v0.49, §6.1, §6.2, §6.12; decided by the agent for the owner during U16, to review) | UX_PLAN U16's consistency pass: the brand colour made a closed account look active; "−₹0" read as a real figure; pages wrote the same share as "36 %" and "36.0 %" and the same month as "Sep" and "Sept"; "Try again", "Reload" and "New" were second words for Retry, Update and Add; Home, Budgets and the Inbox had an error without Retry; a skeleton under "Offline" didn't say why it stayed |
| 2026-12-19 | **Prices are fetched on demand with an Update prices button on the Portfolio page, not by Cron Triggers; the month close fetches the month's last-day prices itself** (v0.16; supersedes the scheduled price jobs of v0.14) | Owner's choice before the first deploy: an account has only 5 Cron Triggers on the free plan, and the price jobs would have taken 2. Month-end values stay exact because Yahoo (`range=1mo`) and mfapi.in (`?startDate&endDate`) serve past dates. Trade-off: current values are as fresh as the last press, with the 8.5 warning when they're old |
| 2026-12-19 | **`other` accounts count in net worth, at a value the owner provides** (v0.15) | Owner's choice (Phase 8.7): assets outside the portfolio are part of net worth, and the app has no way to value them by itself. In the local data no `other` account is open (the closed "Imported expenses" account belongs to the expense-app import), so nothing is counted twice |
| 2026-12-18 | **The Kite check stays minimal**: quantities are compared, averages are shown for information, and the owner fixes differences by hand, including by setting a holding to a quantity and average price | Owner's choice: the app isn't meant to be a full stock-management system. Zerodha's average is FIFO and the app's is the weighted average cost, so averages legitimately differ after a partial sell. Setting a holding by hand is how the sheet handled splits and bonuses |
| 2026-12-23 | **Offline entry through an outbox over the cached data, instead of a Dexie copy of every table with a delta endpoint** (v0.53, §7.4; Phase 13; replaces the second step of "Caching in two steps"; decided by the agent for the owner, to review) | A full copy would repeat about 3,600 lines of server calculations in the browser and use the last of the size budget. An outbox leaves working pages as they are, needs no migration or new library, and covers what is needed offline: entering, editing, deleting and browsing recent transactions. Trade-off: offline, reports show their last figures and older months open only if they were viewed before |
| 2026-12-23 | **Statements: parsers for HDFC bank, HDFC card, Mashreq and SBI now; PNB, Axis bank and the Axis Flipkart card when their statements arrive; no generic column picker** (v0.54, §6.8) | Owner's answer: he will provide the other statements later. A parser written and tested on a real file is reliable; one written without a sample isn't |
| 2026-12-23 | **SBI is read from the plain Excel file the bank gives** (v0.54, §6.8) | Owner's answer: the bank's file is Excel without a password, and the Numbers file came from opening it. So there is no Numbers reader and no password prompt |
| 2026-12-23 | **Salary from the business account into the personal one is a transfer** (v0.54, §6.8) | Owner's answer: both accounts are his. Client payments into the business account are the income and its costs are expenses; counting the salary too would count the same money twice |
| 2026-12-23 | **The owner imports the real statements into production himself** (v0.54, §6.8) | Owner's answer. Agents test with synthetic statements only |
| 2026-12-23 | **Statement rows go straight to the ledger, not to the Inbox** (v0.54, §6.8; decided by the agent for the owner, to review) | The review shows exactly what will be added and the owner ticks it, so sending the rows on as `pending` would mean confirming everything twice. Undo takes an import back |
| 2026-12-23 | **Excel only, read with a vendored SheetJS 0.20.3; no PDF and no CSV** (v0.54, §6.8, §7.2; decided by the agent for the owner, to review) | Every statement provided is Excel. A PDF reader is large and there is nothing to test it on; one can be added in front of the same parsers. SheetJS is the only maintained library that reads both `.xls` and `.xlsx`; its fixes for two known vulnerabilities were never published to npm, so the official file is kept in the repository, checked by its hash |
| 2026-12-23 | **Reset balance replaces Update value and splits the difference: a wrong start corrects the opening balance, the rest is Unaccounted** (v0.54, §6.1; decided by the agent for the owner, to review) | Imported accounts start at opening balance 0, while their months open from the sheet's balances. Recording the whole difference as Unaccounted would put years of starting error into December's spending and show an opposite gap at its close. A corrected start changes no month, tally or stats figure |
| 2026-12-23 | **Reset balance measures the starting balance at the account's latest actual balance, not only the previous month's** (v0.56, §6.1; decided by the agent for the owner, 2026-12-23, to review) | Until December is closed, a January reset had nothing to compare with and would have recorded an imported account's whole starting error as January spending. Months still open in between get a hint, not a block: the owner may not want to close them first |
| 2026-12-23 | **Rows in imported months are never offered, and the review never suggests removing a transaction** (v0.54, §6.8; decided by the agent for the owner, to review) | An imported month's spending is already recorded as one total, so its rows would count twice. A transaction that isn't on a statement has often just not posted yet, so the owner opens it and decides |
| 2026-12-23 | **Equal amounts whose bank references prove two different payments are not matched by themselves** (v0.55, §6.8; decided by the agent for the owner, to review) | Matching them would hide a payment that is missing. The owner sees the pair as *possible* and decides, so nothing is added twice either. Only references of the same kind are compared: SMS and statements often print different ids for one payment |
| 2026-12-23 | **A gap that a later reset or gap entry already covers is moved to its month, not recorded again** (v0.58, §6.4; decided by the agent for the owner, to review) | Money missing in December, reset in January and recorded again at December's close was counted twice. The total recorded since the last actual balance is right; only its month is wrong. So the action moves the gap's part and leaves the rest where it is. It never happens by itself |
| 2026-12-23 | **An unrecorded gap of an open month keeps the starting balance from being corrected** (v0.58, §6.1; decided by the agent for the owner, to review) | With December's closing balance entered but its gap not recorded, a January reset took the gap for a wrong start; recording the gap afterwards then left the balance too low |
| 2026-12-23 | **An imported month-end balance is not a check: the first check of an imported account corrects its starting balance, stored beside the sheet's figure** (v0.59, §6.1, §6.5, §6.8, §6.9; decided by the agent for the owner, 2026-12-23, to review) | A rehearsal with the real files showed that several of the sheet's November balances don't match the banks. The first reset would have recorded that as December income or spending, though it is from before the live start. The corrected figure gets its own column next to the sheet's: imported months, the import's re-runs and Undo need the original, while the first live month needs the right one. Overwriting the figure would lose it at the next re-run |
| 2026-12-23 | **What moved after a statement's period is named and never reset** (v0.59, §6.8; decided by the agent for the owner, 2026-12-23, to review) | SBI prints the balance of the download day under a statement that ended earlier. Its difference is made of real payments that come with the next statement |
| 2026-12-23 | **An Inbox entry that another device already handled counts nowhere and can only be discarded** (v0.60, §7.4; decided by the agent for the owner, to review) | The other device's confirm is already in the server's figures, so counting this one too would double it, and its ignore means it isn't a transaction. Sending it again can never succeed |
| 2026-12-23 | **Statement import, Reset balance, Update value and Lock month wait for refused entries too, not only waiting ones** (v0.60, §7.4; decided by the agent for the owner, to review) | A refused entry is still missing from the server's figures. Going ahead would record its amount as unaccounted money, or lock its month without it |
| 2026-12-24 | **Axis bank's parser is built from a statement with two rows, both credits; texts of other kinds are read only where the bank's SMS, the file's own legend or public sources show the format, and are marked unverified** (v0.61, §6.8; the parser: owner's request; how it treats unseen texts: decided by the agent for the owner, to review) | Waiting for a statement with payments would leave the account without import. Amounts, dates and balances don't depend on the text and are checked, so a text that isn't understood costs only a suggestion. A guessed name or reference could match the wrong payment |
| 2026-12-24 | **A credit card's credit balance refunded to the bank account is a transfer from that card** (v0.61, §6.8; decided by the agent for the owner, to review) | It is the owner's own money moving between two of his accounts, not income. Without a card with those digits in the app, the row asks for its account |
| 2026-12-24 | **Axis bank statements are read as INR** (v0.61, §6.8; decided by the agent for the owner, to review) | The file prints no currency. The owner's account is a rupee account, and the statement's account must have the same currency in the app, so it can't be imported into one in another currency |
| 2026-12-24 | **Confirming an Inbox item that may already be recorded opens a dialog with Merge, Add anyway and Cancel** (v0.62, §6.7; owner's request. Manual Add keeps its line that never blocks, v0.47) | The owner confirmed an item from its form and got a second copy of a transfer already in the ledger. A chip on the card and a Merge button in the form are easy to miss, and Confirm went straight through |
| 2026-12-24 | **Confirm on the card of the item open in the form saves the form** (v0.62, §6.7; owner's request) | The card saved the message's own reading, so a category changed in the form was lost without a word |
| 2026-12-24 | **While the open form has changes, its card shows "Edited in the form", has no quick fixes, and Confirm all ready skips the item; Ignore and Merge don't ask about the changes** (v0.62, §6.7; decided by the agent for the owner, to review) | One place holds the changes, so nothing can save an older version of the item or replace what was typed. Ignore and Merge record none of the item's fields, and Ignore has Undo |
| 2026-12-24 | **Confirm waits up to 4 seconds for the server's transactions, then decides with the device's copy** (v0.62, §6.7; decided by the agent for the owner, to review) | An old list would miss a transfer added on the other device. A weak signal must not hold the entry back |
| 2026-12-23 | **Undo of a statement import also puts back the transactions it corrected** (v0.57, §6.8; decided by the agent for the owner, to review) | One button means the whole import: leaving the corrected amounts behind would need a list of what stayed changed. One changed since keeps its new values, and the app says so |

## 16. Glossary

| Term | Meaning |
|---|---|
| **PWA** | Progressive Web App: a website that can be installed on the home screen and behaves like an app (offline cache, icon, push notifications) |
| **Cloudflare Worker** | Backend code that Cloudflare runs on its servers on demand; no server to manage |
| **Hono** | A small web framework for writing API routes, similar to Express or FastAPI |
| **D1** | Cloudflare's hosted SQLite database |
| **Time Travel** | D1's built-in point-in-time restore (about 7 days on the free plan) |
| **Drizzle ORM** | A TypeScript library for typed database queries and migrations |
| **TanStack Query** | A library that fetches data for the UI and caches it (here, also saved on the device) |
| **shadcn/ui** | A set of ready-made, accessible UI components built on Tailwind CSS |
| **R2** | Cloudflare's file storage (like S3) |
| **Cloudflare Access** | Cloudflare's login gate in front of an app; supports Google login and service tokens |
| **Service token** | A machine credential (two headers) that lets scripts and Shortcuts call the API without a browser login |
| **Cron Trigger** | A scheduled run of the Worker (e.g. daily price fetch) |
| **launchd** | macOS's built-in scheduler for background jobs |
| **AMFI / NAV** | Association of Mutual Funds in India / Net Asset Value: the official daily price of a mutual fund unit |
| **CAS** | Consolidated Account Statement (CDSL/NSDL/CAMS/KFintech) listing all holdings |
| **XIRR** | Annualised return that accounts for the timing of each investment |
| **Unaccounted** | The gap between what balances say was spent and what the ledger recorded |
| **Minor units** | Amounts stored as whole paise, fils or cents (₹12.34 → 1234) to avoid rounding errors |

## 17. Changelog

| Date | Version | Change |
|---|---|---|
| 2026-12-24 | v0.62 | §6.7 Inbox (UX_PLAN U8b): confirming an item that may already be recorded asks first (Merge, Add anyway, Cancel), on the values about to be saved and a fresh list; a highlighted warning in the item's form; on the Mac the open form is what any Confirm of that item saves, and its changes survive actions on other items; Confirm all ready checks again (decision log). |
| 2026-12-24 | v0.61 | §6.8 Axis bank statements (Phase 12e): the row numbers as an extra check, how texts a parser hasn't seen are treated, a card's refunded credit balance as a transfer, INR when no currency is printed. §11 (decision log). |
| 2026-12-23 | v0.60 | §7.4 Offline entry in detail: the Inbox offline with Undo, a message already handled on another device, *Sync first* for statement import, Reset balance, Update value and Lock month, the server out of reach although the device is online, and exchange rates kept on the device (decision log). |
| 2026-12-23 | v0.59 | §6.1 The first check of an imported account corrects its starting balance: the sheet's month-end figure is not a check, and the corrected one is stored beside it. §6.8 the balance card names that difference, and what moved after the statement's period. §6.9 the bridge's *Starting balances corrected*. §6.5 re-runs keep the correction. §8 (decision log). |
| 2026-12-23 | v0.58 | §6.8 Balance in detail (when Reset balance is offered, what it sets, when there is no card). §6.4 a gap already covered by a later reset is moved to its month. §6.1 an unrecorded gap of an open month keeps the starting balance from changing (decision log). |
| 2026-12-23 | v0.57 | §6.8 The review: Undo also puts back the transactions whose amount or type the import corrected, and covers everything added from the file (decision log). |
| 2026-12-23 | v0.56 | §6.1 Reset balance: the starting balance is measured at the account's latest actual balance in any earlier month; a hint when months in between are still open; an open month with its own gap also keeps the starting balance from changing (decision log). |
| 2026-12-23 | v0.55 | §6.8 matching: an equal amount within the date window is only *possible*, not matched, when references of the same kind differ (decision log). |
| 2026-12-23 | v0.54 | Phases 11 and 12 planned: §6.8 rewritten (Excel only, read on the device and discarded; self-check; one-to-one matching; closed months; the review adds straight to the ledger, with Undo; the balance compared and explained). §6.1: Update value becomes Reset balance, which corrects a wrong starting balance separately from what is unaccounted; the account page gains Statement. §6.4: Import statement on the balance rows. §6.7 channel table, §7.1, §7.2 and §7.7 (SheetJS in, R2 out), §8 (`statement_import`, `statement_line`), §9, §11, Q7 resolved, decision log. |
| 2026-12-23 | v0.53 | Phase 13 planned as offline entry with an outbox (§7.2, §7.4, decision log): no Dexie, no delta endpoint, no migration. |
| 2026-12-17 | v0.1 | First draft, summarising the initial brainstorm |
| 2026-12-17 | v0.2 | Roadmap replaced by milestones A–E and phases 1–14, detailed in IMPLEMENTATION_PLAN.md. Backups moved to the Mac. Free-tier figures corrected (D1 per-database size, Time Travel ~7 days, Workers CPU limit). Implied-spend formula sign fixed and precise tally definitions added. Adjustments and card payments clarified. UI libraries chosen. MF price source order swapped. Inputs and open questions mapped to phases. |
| 2026-12-17 | v0.3 | Opening-date rule for account balances (§6.1). Q10 resolved: two-level starter categories. |
| 2026-12-17 | v0.4 | Daily use deferred until all phases are built; Q11 (live start date) and owner input 1 move to "before daily use". Free-tier figures re-verified (§7.7). Installing the weekly backup job moves to go-live. |
| 2026-12-18 | v0.6 | §6.4: accounts in a month, Total Cash vs `other` accounts, Net invested from transfers to `other` accounts until Phase 7, tally income and expense on Total Cash accounts, month-end and opening rates, gaps and locking rules, the app's reading of the legacy metrics. |
| 2026-12-18 | v0.5 | Q2 resolved: base currency INR; currencies INR, AED, USD. §6.3: latest rate per currency only (no daily history), the rate stored on each transaction, the 7-day freshness rule with owner entry as fallback, estimated vs actual amounts, both sides of cross-currency transfers, how amounts are shown, an FX-effect example, month-end rates stored at close. |
| 2026-12-18 | v0.7 | Q4 resolved: §6.4 legacy table rewritten from the full cash sheet (Total Cash includes card debt, Deficit, Extracted Money, Counted Expense, Asset Value, Passive Income as realized + market gain). §6.5 rewritten: which month a row describes, columns → accounts, irregular rows, the owner's rates, owner-approved corrections (amounts kept out of tracked files), the expense app import (Imported expenses account, category mapping, labels, adjustments that add up to the sheet), re-runs until go-live and the go-live cut-over. §6.2: labels; Property and Other categories; a short category list. §6.3: no rates fetched for history. §6.6 and Q3: investments direction for Phases 7–8. §1, §2 (Kite exception), §6.1, §8, §11, §13 updated to match. |
| 2026-12-18 | v0.8 | §6.9 rewritten for Phase 6: the Reports page (period, filters, currency), month figures for imported and live months (report scope = every account, savings and savings rate, recorded and unexplained Unaccounted), the charts (including spending by label and an account's balance over time), filters, quarterly bars for long periods, drill-down, the currency view at month-end rates. §6.10: CSV format and an in-app Download backup. §5, §6.2, §6.3 and §8 (`report_rate`) updated to match. |
| 2026-12-18 | v0.9 | Phase 5 decisions: labels can change in locked months (§6.2, §6.4); imported months can be unlocked and keep the sheet's figures when locked again; re-run rules with stable ids (§6.5). |
| 2026-12-18 | v0.10 | Phase 6 checked against what Phase 5 built: in reports, a combined month's transactions count in the next month; an edited imported month keeps the sheet's Savings, and its unexplained Unaccounted absorbs the change in spending (§6.5, §6.9); imported months show their figures and savings rate while unlocked. |
| 2026-12-22 | v0.34 | §6.12 Home's figures (UX_PLAN U6): the base currency only, with spending by original currency on Stats; the categories listed (a limit or spending, system ones included), their order, the first 8 and All categories; the category sheet. §6.9 notes where the per-currency view went (owner, U6 planning). |
| 2026-12-22 | v0.35 | Correction to v0.34 (U6 session B): Stats' currency view converts every figure into the chosen currency; it is not spending by original currency. §6.9 and §6.12 now say that no screen adds up spending by original currency after Home's "By currency" left. |
| 2026-12-22 | v0.36 | §6.2 Add and Edit (UX_PLAN U7 planning): the default account is the last one used for that type; the currency chip records a spend in another currency on the same account and never changes the account. |
| 2026-12-22 | v0.37 | §6.2 Add and Edit as built (UX_PLAN U7): tapping a category with sub-categories picks it and opens its sub-categories; the save button stays enabled and names what's missing; the Account and Date chips sit above the amount, with a message's time on the date chip; `?merchant=` prefills a new transaction (Record refund). |
| 2026-12-22 | v0.38 | §6.7 Inbox (UX_PLAN U8 planning): which items are ready for Confirm all ready, the batch all or nothing, Undo on every confirm and when it is refused, the Mac's list and form side by side with keys, Paste as a sheet, All caught up with the last message. |
| 2026-12-22 | v0.39 | §6.2 The list (UX_PLAN U9): day groups with sticky headers and the day's net spending, the summary of the filtered list, filter chips and their sheets over the same URL parameters, the drill-down range chip, search, sort by amount, Export CSV, and on the Mac the table with the Edit form beside it (`?txn=`, keys). §6.12: `/` focuses the search on Transactions and opens ⌘K elsewhere. Amended in U9 Session C: leaving the page with unsaved changes in the Transactions or Inbox form asks first. |
| 2026-12-22 | v0.40 | §6.1 Account card and page (UX_PLAN U10): how a card reads ("··4321", "Outstanding" or "In credit", "≈" in the base currency), the list's summary line Cash · Card debt and group subtotals, the page's actions (Add, Transfer or Pay bill, Update value, ⋯ Edit and Close, Close card with Undo, the closed banner with Reopen), the month-end trend (closed figure, else the ledger, today), the Mac's two panes. §6.2 `?toAccountId=` prefills a transfer's To. §6.9 the account balance in reports also carries the ledger's month-ends. |
| 2026-12-22 | v0.41 | §6.6 The Net worth page (UX_PLAN U11): today's figure and its change since the latest stored month-end, what it's made of in six classes with links, why it changed, history with ranges, a month's waterfall, the Mac's month-by-month table. §6.9 the bridge: its steps, Other changes, months without every figure, the sentence and the drill per part. §6.4 an `other` account opened during the month adds its opening value to the previous Asset Value (not market gain); Net invested in other assets; the current month's draft uses the latest stored rate. |
| 2026-12-22 | v0.42 | §6.6 the Investments page (UX_PLAN U12): segments, header figures (since month-end with its definition and reference month-end, realised P&L for the FY with the calendar year and all time), holdings rows and table, sorting, allocation by type, sector and fund category; every price with its date, the stale flag and count; a held instrument without a current price valued at its latest month-end price, else at cost (was: left out), also in net worth and in the current month's draft (§6.4); an instrument's month-end prices on its page. |
| 2026-12-22 | v0.43 | §6.4, §6.5: locked imported months no longer block changes to an account's opening balance or opening date; locked live months still do. |
| 2026-12-23 | v0.46 | §6.4 the review's sentence no longer repeats itself when spending more than was earned drove net worth down: "…Net worth fell ₹1,62,000, mostly because of that." (UX_PLAN U14 Session D). |
| 2026-12-23 | v0.47 | §6.2 Add: **May already be recorded** (UX_PLAN U7b): an inline, non-blocking line above Save when the ledger has a transaction on the same account with the same amount within ±2 days. §6.7 the transaction-level match also runs on manual Add. |
| 2026-12-23 | v0.49 | UX_PLAN U16 Session B: §6.1 a closed account's card at the top of its page is neutral; §6.2 a day total that rounds to ₹0 shows nothing; §6.12 number format (no sign on an amount that rounds to zero, one percent format, one spelling of month names), **Words** (one word per thing) and **States** (skeleton, empty with one action, error with Retry; offline never-loaded pages). |
| 2026-12-23 | v0.50 | UX_PLAN U16 Session C (accessibility): §6.2 Add's ⌘Enter saves and starts the next one from any field, and a closed form gives focus back to what opened it; the Mac's Transactions search leaves on Esc with the search kept. Every control on a touch screen is at least 44 × 44 px (R21, now checked on every page). |
| 2026-12-23 | v0.51 | UX_PLAN U16 Session D: Milestone F (U0–U16) built and awaiting the owner's review; no behaviour change. Technical only, for the record: the unused `GET /api/summary` was removed in U16 (Home stopped calling it in U6; this spec never named it). |
| 2026-12-23 | v0.52 | Institution logos: 13 files provided by the owner (§6.1, amends D7); a parent bank's file serves its fund house and card issuer; fund holdings and the Kite check show logos (§6.6). |
| 2026-12-23 | v0.48 | UX_PLAN U15: §6.2 categories' order (Edit mode, ↑/↓ and drag, saved on Done; system last; restored to the end; Home and Budgets use it among equal rows), "Other" reserved as a sub-category name, name suggestions, the Categories page; §6.10 the last backup on any device (`lastBackupAt`, Overdue after 30 days) and what each export holds; §7.6 job states (Failed, Late with period + grace, Running, No runs yet, OK; on-demand never Late; 15 minutes for a stuck run) and the Capture line; §6.12 Settings groups. |
| 2026-12-22 | v0.45 | §6.4 the month-close checklist in detail (UX_PLAN U14): sections and `?section=` (old `?step=` links mapped), saved as you go (Matches, a typed balance on Enter or leaving the field, All remaining match), credit cards as the outstanding amount, Find it and Record as unaccounted with a reason kept in the note, Record value change for `other` accounts, Lock in the checklist once no gap is left (the API's lock rule unchanged), the review's definitions (comparisons with M−1 and the 12-month average, biggest changes, unusual categories and expenses, budgets, tracking with matched without an adjustment, neutral sentence templates). |
| 2026-12-22 | v0.44 | §6.9 Stats in detail (UX_PLAN U13): the period control (1M, 3M, 12M, YTD, FY, All, Custom; `period=year` reads as YTD), filter and currency chips, card views; key figures with the previous period, the fair comparison of a period ending today and the 12-month average; the cards and where each Reports chart went (R2); selection, drill, breadcrumbs and history; imported months; each month's net-worth drivers (reports gain `fxEffect`, `marketGain`, the bridge and the first month with data; `withBalance=false`); the CSV's FX effect and Market gain columns. |
| 2026-12-22 | v0.33 | §6.11 Budgets as built (UX_PLAN U5): a **Spent** status when spending equals the limit; a future month expects nothing yet, Due at once included; saving a limit's same amount and currency keeps its saved rate. |
| 2026-12-21 | v0.32 | §6.2 a category's colour is set on the top-level category and shared by its sub-categories; every category has its own icon, a sub-category's defaulting to one suggested from its name, else its parent's (owner, U3 Session C planning). |
| 2026-12-21 | v0.31 | §6.7 the server logs every Inbox decision, also from an older app without the proposal (no proposal, no parser version); §6.10 the Message dataset has one line per message group, with the latest decision and the earlier ones as its history (owner, U2 planning). |
| 2026-12-21 | v0.30 | Milestone F, the UX overhaul ([UX_PLAN.md](UX_PLAN.md)): the owner accepted D1–D15 as recommended (decision log). §4 one app, two designs; §5 F9 renamed Stats, new F11 Budgets and F12 Message decision log; §6.1 logos (D7), account cards and pages; §6.2 category icons and colours, "Other" (D4), shared sub-category names (D5), the new Add and Edit (D3, D8, D13); §6.3 currency chip; §6.4 the close as a checklist then a review; §6.6 Portfolio renamed Investments, net worth on its own page, YTD and FY (D15); §6.7 items shown as their record, Confirm all ready (D9), message decision log (D10); §6.9 Stats with drill-down and why net worth changed; §6.10 Message dataset, last backup time; new §6.11 Budgets (D6, D14); new §6.12 Layout and navigation (D1, D2, D11, D12); §8 `category_limit`, `message_event`, category icon and colour; §10 Milestone F. |
| 2026-12-21 | v0.29 | §6.7 channel 2: the Mac sweep is a terminal console run by hand (`pnpm sms:sweep`): how many days back, counts and an optional list, a confirm, no saved position; raw deduplication covers re-scans, and a pasted copy carries the paste time; §4, §7.1, §7.3 no hourly job; §7.5 the token in the Mac's Keychain. |
| 2026-12-21 | v0.28 | §6.7 what a channel sends: one flat message (channel `shortcut` by default) or a list, the UTC offset read from `receivedAt` (`Z` leaves it empty), empty strings and numeric-text coordinates accepted; §7.5 a Service Auth policy on the existing Access application, and the Worker accepting the token (by its Client ID) only on `POST /api/inbox`. |
| 2026-12-21 | v0.27 | §6.7 where the work runs (the app parses, the server stores), account matching by digits with bank aliases, raw duplicates within 24 hours, Ignore with Undo, the Inbox tab in place of Accounts, Make template moved to Phase 9c; §8 `raw_message` status, `sms_template` for the owner's own templates; §10 9c. |
| 2026-12-21 | v0.26 | §6.1 closing a card (kept on the account, open cards counted, closed cards still count for shared digits); §6.7 Inbox flags "Not your account" and "Card is closed", and the notification counts flagged items. |
| 2026-12-21 | v0.25 | §6.7 phone filter: a message is sent only if it also contains a money word (generic: no bank, sender or currency); §6.7 channel 1, §12 filter risk. |
| 2026-12-20 | v0.24 | §6.1: cards on an account (a bank account's debit cards, a credit card's add-on or replaced cards), no shared digits within an institution, accounts grouped by type. §6.7 digits matched against cards; §8 `account`. The names on the account are built with the cards in Phase 9a. |
| 2026-12-20 | v0.23 | SMS capture from the owner's message history (§6.7 rewritten): no model reads messages (Workers AI and Use Model removed, also from §7.1, §7.2, §7.7 and the glossary); the Shortcut's space trigger and phone filter (one-time codes, future debits, mandates); templates as data with the bank's time zone; Other messages for unparsed ones; time and latitude/longitude on SMS transactions; grouping (twins, re-sent alerts, own-account transfers, investments, FASTag as an expense, refunds); category suggestions; Merge only on confirmation. §6.1 names on the account; §6.2 fields; §8, §9, §11 input 5, §12 filter risk; Q13 (how locations are shown). |
| 2026-12-19 | v0.22 | No email channel (Q6 resolved): the Gmail → Apps Script channel removed from §6.7 (channel table, deduplication); §1, §2 G2, §4, §5 F7, §7.1, §7.3, §7.5, §7.7, §8 `raw_message`, §12 and §13 updated to match. |
| 2026-12-19 | v0.21 | Phase 8.7: Update value on every account with a required reason (§6.1; "Unaccounted" on Total Cash accounts, "Value change" on `other` accounts, neither income nor spending §6.9); an `other` account's month-end gap recorded as a value change; live Asset Value from month-end prices and the `other` accounts' closing balances, and a month-end price needed to lock (§6.4); net worth between closes (§6.6). |
| 2026-12-19 | v0.20 | Corporate actions fixed by an agent session (§6.6 Stock check against Kite: Needs an agent session with each condition, Copy for the agent, the `/kite-fix` skill; Match Kite for plain differences). |
| 2026-12-19 | v0.19 | Kite is the source of truth for stock quantities and costs (§6.6 Stock check against Kite rewritten: Kite quantity = quantity + t1_quantity, cost compared, Match Kite, the demerger and partial-sell exceptions, Kite's last price, no tradebook import). |
| 2026-12-19 | v0.18 | The portfolio sheet is retired (§6.6 trades without a transaction, imported instruments; decision log): imported trades are fixed with corrections, a missed demerger is a correction plus an opening position, the portfolio import isn't re-run. |
| 2026-12-19 | v0.17 | Phase 8: one current price per instrument (§6.6 Prices and price sources, §8 `price`); month-end prices stored with the close (§6.4 definitions, §8 `month_price`). |
| 2026-12-19 | v0.16 | Phase 8: prices fetched on demand (§6.6 price sources, §7.6 on-demand jobs, §7.1, §7.2, §7.7: 1 Cron Trigger); the month close fetches month-end prices (§6.4 Asset Value). |
| 2026-12-19 | v0.15 | Phase 8: `other` accounts count in net worth at a value the owner provides (§6.4 Asset Value, §6.6 net worth; how it's entered between closes is settled in 8.7). §7.6: the price jobs cover every instrument that isn't archived. |
| 2026-12-18 | v0.14 | Phase 8 planning, from the price-source research: §6.6 price sources rewritten (Yahoo Finance for stocks with manual prices as the fallback, no Google Sheet, dates of stored prices, the manual fallback); the Kite check kept minimal (quantities compared, averages shown); a correction can be entered as a holding's new quantity and average price. §7.6: jobs, and on-demand fetching as a Phase 14 idea. §7.7: Cron Trigger limit; the Google Sheets row removed. §10, §12 and Q3 updated to match. |
| 2026-12-18 | v0.13 | Phase 7.7: the portfolio screen and instrument page (§6.6): navigation, adding instruments and folios, archiving, trades without a transaction (opening, split or bonus, correction), the locked-month rule for trades and pending units, manual prices; §6.10 transactions CSV gains instrument, platform, quantity and charges |
| 2026-12-18 | v0.12 | Phase 7.6: how a buy, a sell and a dividend are recorded (§6.6): amounts, charges, quantities, pending units, currency and inactive-folio rules, the trade following its transaction; Net invested includes investments and redemptions (§6.4); booked profit in realized passive income; adding instruments and folios moves to 7.7 |
| 2026-12-18 | v0.11 | Phase 7.1 answers: §6.6 rewritten (trade ledger with opening positions, corporate actions including demergers, folios and inactive holdings, MF units entered by hand, Direct plans with the Growth option, Kite as a read-only check, shares of the whole portfolio, what isn't imported, import acceptance). §2 non-goal exception, §8 (`folio`, trade kinds) and §10 (the Kite check in Phase 8) updated to match. |
