# MoneyManager

A personal money manager: accounts, expenses, income, transfers and (in later phases) month-end tally, investments and automatic capture from bank SMS and statements.

| Document | What it is |
|---|---|
| [SPEC.md](SPEC.md) | What the app does and why (source of truth) |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Build phases, checklists and how to verify each one |
| [DESIGN.md](DESIGN.md) | How it's built: tables, endpoints, screens, calculations |
| [AGENTS.md](AGENTS.md) | Rules for AI agents working on the code |

**Current state:** Phases 1–7 are in production. Phase 8 is in production and waiting for the owner's verification: **Update prices**, **Set to**, the **Kite check**, price warnings, **Reset balance**, net worth on Home and month-end prices. Besides what's described below, the app holds the cash-sheet history since 2020 (Phase 5), reports and CSV export (Phase 6), and the portfolio with its trades, imported from the portfolio sheet (Phase 7). The app is online at `https://money-manager.<subdomain>.workers.dev` behind a Google login (Cloudflare Access) and installs on the iPhone. Totals are in INR. A transaction in AED or another currency is valued at the current exchange rate when saved and keeps that rate. A daily job updates the current rates (More → System status). **More → Month close** closes a month: enter each account's real balance, see the gap per account and the overall tally (income, counted expense, invested, FX effect, unaccounted, plus the old sheet's figures), explain or record gaps as "Unaccounted", and lock the month. **Import statement** and **Reset balance** (Phases 11 and 12) are built and wait for the deploy and the owner's verification. It holds test data only: daily use starts once all phases are built (SPEC v0.4).

**Milestone F, the UX overhaul** ([UX_PLAN.md](UX_PLAN.md)), is built and waits for the owner's review: a spending-first Home with budgets, a faster Add, an Inbox that shows what will be recorded, Wealth (Net worth, Accounts, Investments), Stats with drill-down and Month close as a checklist and a review, each designed for the iPhone and for the Mac.

## Screens

Made with `pnpm screens` from the end-to-end test database (made-up data, never the owner's).

<p>
  <img src="docs/screens/phone-home.jpg" width="250" alt="Home on the iPhone: this month's spending against the limits, with a bar per category">
  <img src="docs/screens/phone-add.jpg" width="250" alt="Add on the iPhone: type, account and date chips, the amount, suggested categories and the keypad">
  <img src="docs/screens/phone-inbox-dark.jpg" width="250" alt="The Inbox on the iPhone in dark mode: bank messages shown as the rows they would record">
</p>

*iPhone: Home, Add, the Inbox (dark).*

![Transactions on the Mac: the ledger as a table with the Edit form beside it](docs/screens/desktop-transactions.jpg)

*Mac: Transactions with a transaction open beside the list.*

![Net worth on the Mac in dark mode: today's figure, what it's made of, why it changed and its history](docs/screens/desktop-net-worth-dark.jpg)

*Mac: Net worth (dark).*

![Stats on the Mac: key figures for the last 12 months, income and spending by month, where it went](docs/screens/desktop-stats.jpg)

*Mac: Stats.*

## Prerequisites

- **Node.js 22.19 or newer** (24 recommended; see `.nvmrc`). Check with `node -v`.
- **pnpm** through Corepack, which comes with Node. Run once:

  ```sh
  corepack enable
  ```

  The project pins its pnpm version in `package.json`, so Corepack fetches the right one.

## Setup

```sh
pnpm install                                        # install dependencies
cp apps/api/.dev.vars.example apps/api/.dev.vars    # local settings (skips the login check on localhost)
pnpm db:reset:local                                 # create the local database, migrate, add starter categories
pnpm dev                                            # start the API (:8787) and the web app (:5173)
```

Open **http://localhost:5173**. To try the phone layout, narrow the browser window or use Chrome's device toolbar (⌥⌘I, then the phone icon).

Your local data lives in `apps/api/.wrangler/state/` and survives restarts of `pnpm dev`. It's separate from production.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | API Worker on http://localhost:8787 and web app on http://localhost:5173 (which forwards `/api` to the Worker) |
| `pnpm test` | Unit and API tests: core logic, API (in the Workers runtime) and web helpers |
| `pnpm test:e2e` | End-to-end tests: drives the real app in your installed Google Chrome (about 30 s). Uses its own ports (5199, 8799) and its own throwaway database, so your data is untouched; it can run while `pnpm dev` does. `e2e/40-cold-start.spec.ts` also makes a build in a temporary folder and starts the app from it without a network |
| `pnpm test:e2e:report` | Open the HTML report of the last end-to-end run (screenshots and traces of failures) |
| `pnpm screens` | Screenshots of every page and gallery entry on a phone (430 × 932), a tablet (834 × 1194) and a Mac (1440 × 900), light and dark, into `test-results/screens/`, with an accessibility check on each: axe (WCAG 2.2 AA), one main landmark and one h1, and 44 px touch targets on the phone and tablet (DESIGN.md §24). Times in IST. Uses the end-to-end database and ports |
| `pnpm --filter @mm/web logos` | Make the small bank and fund-house logos the app bundles from the originals in `data/logos/` (git-ignored); see `apps/web/src/assets/institutions/SOURCES.md` |
| `pnpm --filter @mm/web assets` | Regenerate the iPhone launch images in `apps/web/public/splash/` (light and dark) from `public/splash/logo.svg`; paste any new `apple-touch-startup-image` links it prints into `index.html` |
| `pnpm typecheck` | TypeScript checks in every package |
| `pnpm lint` | ESLint |
| `pnpm format` | Prettier (writes changes); `pnpm format:check` only checks |
| `pnpm build` | Build the web app (then check its size budget) and dry-run bundle the Worker |
| `pnpm size` | Check the last web build against the size budget (DESIGN.md §24 *Performance*): prints each chunk's raw and gzip size and fails above a budget or when the offline cache misses a file |
| `pnpm db:migrate:local` | Apply new database migrations to the local database |
| `pnpm db:seed:local` | Add starter categories and default settings (safe to repeat) |
| `pnpm db:reset:local` | **Delete the local database** and recreate it (migrate + seed) |
| `pnpm import:history --dry-run` | Read the cash sheet and the expense export, verify them, and write the report and SQL to `data/import/out/` without touching any database |
| `pnpm import:history` | The same, then apply to the local database and read it back (`--persist-to <dir>` for another local database) |
| `pnpm import:portfolio --dry-run` | Read the portfolio workbook, check every holding and total against the sheet, and write the report and SQL to `data/import/out/` without touching any database |
| `pnpm import:portfolio` | The same, then apply to the local database and read it back (same flags as `import:history`) |
| `pnpm sms:report` | Parse and group your exported SMS in `data/sms/` with the built-in templates and print counts only (`--accounts <file>` adds account matching from a `wrangler d1 execute --json` account list) |
| `pnpm sms:sweep` | The Mac SMS sweep console: send the bank SMS the iPhone Shortcut missed, from the days you choose, to the Inbox (below) |

### The Inbox (Phase 9b, redesigned in U8)

Bank SMS become transactions only when you confirm them. Copy one or more messages, open **Inbox → Paste** (a sheet over the Inbox; `/inbox/paste` still works), leave a blank line between messages and add them. The same text within 24 hours is stored once, so pasting twice is safe.

Each item is one money movement: a bank's two messages for one NEFT, or a debit and a credit between your own accounts, show as one item. The app reads the messages in the browser with the built-in templates (`packages/parsers`); no server or AI reads them. Each item looks exactly like the transaction it will become (category icon, merchant, amount, account logo, time), grouped by day, newest first, with chips for what's missing or unusual.

- **Confirm** records it in one tap; **Confirm N ready** records every complete item (up to 25) after showing them in a sheet. Every Confirm has **Undo** in its toast, which deletes exactly those transactions and puts the messages back (not after you've edited the transaction, or in a locked month).
- **Category?** or **Account?** alone is fixed on the card with a picker; anything else shows **Review**. Tapping an item opens the Add form filled in, with the SMS under **From message** and Ignore and Merge beside Confirm.
- **Merge** (on **Possible duplicate**) shows this message and the transaction already recorded before linking them.
- **May already be recorded** (U8b): when the ledger already has the same amount on the same account within 2 days, the item's form says so in a highlighted box, and **Confirm** (card, form or Enter) stops and asks: **Merge** links the message to the transaction you have, **Add anyway** records another one, **Cancel** goes back with your changes kept. The app looks at the server's transactions first; offline it uses what the device has.
- **Ignore** (or swipe the item to the left) has Undo; the arrow beside it gives a reason (Not a transaction, Duplicate, Not mine, Other) for the Message dataset. Items flagged **Not your account ··1234** or **Card ··1234 is closed** suggest Ignore.
- **Other messages** (promos, OTPs, new formats) sit collapsed under the items: **Add as transaction**, **Ignore** (or swipe), **Ignore all**. Making a template from one comes in Phase 9c.
- **All caught up** says when the last message came and how ("Last message 13:05 · iPhone Shortcut"), so you can see capture works.
- **On the Mac** the list is on the left and the selected item's form on the right. Confirm on that item's card saves what the form shows, and its card says **Edited in the form** while there are unsaved changes; working on other items leaves them alone. Keys: `j`/`k` or ↓/↑ move, Enter confirms, `I` ignores, ⌘Z undoes the last Confirm or Ignore (listed under `?`).

Accounts moved from the tab bar to **More** (and the sidebar); Home's account list still opens it.

### Budgets (Phase U5)

**More → Budgets** (the sidebar on the Mac) gives each top-level expense category a monthly limit.
- **Setting a limit:** tap a category, enter the limit and **Save**. **From this month** carries it to every later month until you change it; **Only this month** leaves the next month on its previous limit. Past months keep the limit they had and can't change.
- **Another currency:** tap the currency (e.g. **INR → AED**). The limit is converted to INR once, when saved, and both amounts show. **Re-convert at today's rate** converts it again.
- **Due at once:** for rent and fixed bills, the whole limit is expected from the 1st instead of evenly through the month.
- **What the page shows:** each category's spent / limit with a bar, where the tick is what an even pace would have spent by today. Statuses: On track, Over pace (from day 5), Over budget, or Spent (exactly the limit). At the top are the month's totals, what's left per day, and spending in categories without a limit (**unbudgeted**).
- **Removing a limit:** **Remove limit**, from the month shown.
- **On the Mac:** type a limit straight into the table and press Enter.

After pulling this phase, run `pnpm db:migrate:local` (migration `0012`).

### Home (Phase U6)

Home shows how this month's spending is going, in INR:
- **At the top:** what you've spent against the total of your limits, with a bar whose tick marks what an even pace would have spent by today, what's left per day, how far over pace you are, and spending in categories without a limit (**unbudgeted**). The month row shows **Day 21 of 31**. Without limits it shows the month's spending and **Set monthly limits**.
- **Cards:** **N messages to review** when the Inbox has items, and **‹Last month› is ready to close** while last month is open.
- **Categories:** every category with a limit or spending, Uncategorized and Unaccounted included: over budget first, then over pace, then by amount. 8 show; **All categories (N)** shows the rest.
- **Tap a category:** its sub-categories (its own transactions as "Other"), its latest transactions with **See all**, **Edit limit** and **Add expense** (the form opens with that category).
- **On the Mac:** two columns: the categories as a table where you type a limit and press Enter, and a chart of this month's spending day by day against last month and your limits' pace.
- **Past months** (‹): the final figures, without the pace tick or the per-day amount.
- Income and spending by original currency are no longer on Home: income is on **Stats** and in **Transactions**; each transaction shows its own currency.

### Add and edit (Phase U7)

**＋** (on the Mac, **N** or **New transaction**) opens Add as a sheet over the screen you're on (a side panel on the Mac); the screen stays as it was underneath.
- **The quick path:** type the amount, tap a category, **Add expense**. The account is the last one you used for that type (expense, income, or a transfer's From) and the date is today.
- **Type:** Expense, Income and Transfer up front; **⋯** holds Refund, Buy investment and Sell investment. Transfer offers **Pay card bill**, **Lend** and **Get repaid**.
- **Amount:** on the iPhone the keypad adds up sums (120+45 = 165); on the Mac the field accepts them too. Tap the currency (**INR**) to record a spend in USD or AED on the same account: the line under the amount shows the estimate and the rate; **Actual charge** takes what the bank actually charged (now or later, from Edit).
- **Account and date:** the chips above the amount; tap to change.
- **Category:** the suggestions, or **All** for the icons. A category with sub-categories shows them, plus **Other** for the category itself ("Food › Other"). On the Mac, type to search.
- **Details:** merchant, note and labels, collapsed; its line says what's filled in.
- **May already be recorded** (U7b): when the ledger already has a transaction with the same amount on the same account within 2 days (say, one confirmed from the Inbox), a line above the save button names it ("Swiggy · ₹450 · Yesterday"). Tap it to open that one, or save anyway: nothing is blocked. Not shown on Edit; an Inbox message has its own warning and question (above).
- **Edit** (tap a transaction): the same form, with **⋯** for **Record refund** (expenses) and **Delete transaction**, and the bank message under **From message** when it came from the Inbox.
- **Keys on the Mac:** Enter saves, ⌘Enter saves and starts the next one (from any field), Esc closes; once closed, focus goes back to what opened it. Leaving with unsaved changes (Esc, ✕ or Back) asks first.

No migration in this phase.

### Transactions (Phase U9)

The list reads like a banking app: transactions grouped by day, newest first, each day with its net spending (expenses minus refunds, in INR, by the same rule as Home; a list filtered to income shows each day's income).
- **Summary:** under the month, "34 transactions · Spent ₹48,250 · In ₹1,20,000" for whatever the filters show.
- **Filters:** the chips **Account**, **Category**, **Type** and **Label** each open a sheet; a set chip reads "Category: Food" and its ✕ clears it. Tapping a category with sub-categories filters by it at once and shows them, so you can narrow to one. **Clear filters** clears them all. Links from Home, Net worth and Stats open the list with their chips set; a Stats date range shows as its own chip (✕ goes back to months).
- **Search:** 🔍 on the iPhone (the field is always there on the Mac); it matches the merchant or the note. ⌘K's "Search transactions for …" lands here too.
- **Sort and export:** ⋯ (on the Mac, the **Date** and **Amount** column headers) sorts by amount, largest first, as one list with each row's date; ⋯ or the **Export CSV** button exports what the filters show.
- **Edit:** on the iPhone a tap opens the form as a sheet. On the Mac the list is a table and a click opens the form beside it, so the list stays where it was; Save, Delete or Esc closes the form and Back does too.
- **Keys on the Mac:** `j`/`k` (or ↓/↑) move between rows, and switch the open form to the next one; Enter opens; Esc closes; `/` searches (Esc leaves the search and keeps it; on other pages `/` opens ⌘K); **N** adds. With unsaved changes in the form, switching, closing or leaving the page (Back, the sidebar, ⌘K) asks first; the Inbox's form does the same.

No migration in this phase.

### Accounts (Phase U10)

Every account is a card: its bank's logo (or its initials on a colour; mutual funds show their fund house's the same way), its name, the last 4 digits ("··4321"), its balance, and the rupee value under a foreign one ("≈ ₹…"). Credit cards show **Outstanding ₹X** (or **In credit** when overpaid).
- **The list** (Wealth → Accounts): "Cash ₹A · Card debt ₹B" on top, then the accounts by type, each group with its subtotal; settled Owed balances and closed accounts are collapsed. **Add** opens the account form (a side panel on the Mac).
- **An account's page**: the card, **Add** (a transaction on it), **Transfer** (from it; on a credit card **Pay bill**, a transfer to it), **Reset balance** (**Update value** on an `Other` account), **Statement** (bank accounts and cards; imports one); ⋯ has **Edit account** and **Close account**. Then its **balance at month-end** for the last 12 months (a closed month's figure, else the ledger's; tap a bar or use **Table**), its **cards** (Close card acts at once, with Undo), and its 10 latest transactions with **See all**. A closed account shows when it closed and **Reopen account**.
- **On the Mac** the list stays on the left and the selected account shows on the right; `j`/`k` (or ↓/↑) move through the list, and Back leaves it in one step.
- Every account picker (Add, transfers, the Inbox, the Transactions filter) uses the same cards.

No migration in this phase.

### Owed (Phase 15)

Money that left your accounts but isn't your expense, or isn't yet. Each person or company has a balance per currency under **Accounts → Owed**: "Owes you AED 200", "You owe AED 50" or "Settled". It is for other people and companies, not for a business of yours that is in the app. Four cases, one way to record them:

| Case | When you pay | Later |
|---|---|---|
| Spending your employer refunds | All of it is owed: your spending is 0 | **Got paid back**: a transfer, not income |
| Something bought for someone | The same | The same |
| A shared bill | Their part is owed, the rest is your spending | The same |
| Rent paid ahead, or a deposit | That part is owed, the rest is your spending | Each month **Use for an expense**; a deposit comes back with **Got paid back** |

- **When you pay:** in the expense's form open **Someone owes me part of this**: who (a new name makes the balance), how much and what for. The payment stays one transaction with its full amount, so its SMS and statement row still match; only your part counts as spending.
- **When one payment received is for two things** (salary with a travel claim in it): in the income's form open **Part of this pays back what I'm owed**. Only the rest is income.
- **On a balance's page** (Accounts → the name), each opens the form filled in: **Got paid back** (the whole balance), **Use for an expense** (as the last one taken from it, e.g. a month's rent), **Lend more** and **Write off** (what is left becomes your expense). When you owe them, **Pay back**. ⋯ has **Reset balance**, **Edit account** and **Close account**.
- **Its entries** say what each did to the balance: "Deposit +AED 6,500 of AED 9,000", "Rent −AED 2,000", "Paid back −AED 420". Tapping an owed part opens its payment.
- **In Transactions** a payment is one row with its full amount and "AED 200 owed by ‹name›" under it; a payment that is all owed is muted. Totals count your part only. The CSV has the owed part as a row of its own, and **Part of** holds its payment's id.
- **Month close** fills these balances in from the app and shows each one's last entry, so a month's rent you didn't take is noticed.

After pulling this phase, run `pnpm db:migrate:local` (migration `0015`).

### Net worth (Phase U11)

Wealth → Net worth answers "what do I own and owe, and why did it change?":
- **The figure**: today's net worth in INR, its change since the last closed month-end ("▲ ₹1,85,000 (1.5 %) since 30 Nov") and the date of the prices and rates behind it.
- **What it's made of**: one bar of your assets (Cash, Stocks, Mutual funds, Owed, Other assets) with card debt beside it, and a row per class with its value and share. Cash, Owed, Other assets and Card debt open Accounts at that group; Stocks and Mutual funds open Investments. Balances by account are on **Accounts**, the holdings on **Investments** (Net worth no longer lists them).
- **Why it changed**: one sentence and a waterfall from last month-end's figure to today's: **Saved** (income − spending), **Market** (investments and other assets), **Currency** (foreign balances and conversions), **Unaccounted**, and **Other changes** for whatever those don't explain (an account opened this month, today's balances against the month's draft). Tap a bar for what it's made of, with links to the transactions, Investments or the month. Until last month is closed, it says so and links to **Close ‹month›**.
- **History**: net worth at each closed (or imported) month-end, this month dashed; **1Y · 3Y · 5Y · All**; tap a month (or pick it in **Table**) for its own waterfall. On the Mac the figure and its bar sit on the left, the waterfall and history on the right, and **Month by month** below lists each month's opening, parts and closing.
- Imported months have no Currency figure: the sheet kept currency moves inside its deficit, so it reads "not available".

No migration in this phase.

### Stats (Phase U13, was Reports)

More → Stats (Planning → Stats on the Mac) answers "how am I doing over time?":
- **Period**: **1M · 3M · 12M · YTD · FY · All**, or **Custom** months. YTD runs from January, FY from April (the Indian financial year). Filter chips **Account**, **Category**, **Label** and the currency narrow it; **Clear filters** clears them. Old `/reports` links open the same view.
- **Key figures**: income, spending, saved, savings rate and the change in net worth, each against the previous period (a period that ends today is compared with the same share of the previous one) and, for periods under 12 months, the 12-month average. With a filter, only the filtered spending.
- **Income and spending** (or **Savings rate**): bars by month with a dotted 12-month average. **Where it went**: categories ranked by spending, or stacked **By month**. **Net worth**: month-end net worth and Total Cash, with each month's drivers (saved, market, currency, unaccounted, other) as bars above and below zero. **Tracking**: unaccounted money by month. **Top merchants** and **Labels**. With an account filter, that account's balance.
- **Tap to drill**: a bar, a point, the readout under a chart or a row in its **Table** opens a sheet (a pane beside the cards on the Mac) with that month's, category's or merchant's figures and links: **View transactions**, **View income**, **Open month**. From a category go on to its sub-categories and merchants; the trail above the title steps back, and so does Back.
- **Explain change**: in a closed month's sheet, the waterfall of its net-worth change (as on Net worth); tap a part for what it's made of, or **Open in Net worth**.
- **Imported months** (the cash sheet's history, to 2025) are shaded and read "Imported · totals only", without links to empty lists.
- **Export**: ⋯ → **Export monthly summaries (CSV)**, now with **FX effect** and **Market gain**. Every card has a **Table** view with the exact figures.

No migration in this phase.

### Month close (Phase U14)

More → Month close (Planning → Month close on the Mac; Home and ⌘K's "Close last month" open the same checklist):
- **The months list**: one row per month with its month-end net worth and the change against the month before; **Ready to close** on an ended month that's still open (the row opens its checklist) and **Open** on an unlocked imported month. Older years and the imported cash-sheet months (one group, e.g. "2019–2025 · imported") are folded.
- **The checklist** (`/months/‹YYYY-MM›/close`, full screen on the iPhone, two columns on the Mac with the live tally on the right): **Balances**, **Exchange rates**, **Prices** and **Gaps**, in any order, saved as you go, so it can be left half-done. Tap **Matches** when a balance matches, or type the real one (a credit card's outstanding amount, as a positive figure) and see the difference while typing; Enter or leaving the field saves it. **All remaining match** saves every balance not yet entered. Missing month-end prices are fetched on opening; "Market gain so far" follows any price you change.
- **Gaps**: **Find it** opens Add for that account, dated the month's last day, over the checklist; save and the gap is recomputed. **Record as unaccounted** asks for a reason, kept in the adjustment's note. An `Other` account's change of value is **Record value change** (one tap).
- **Import statement** on a bank or card row: a statement that includes the month's last day also gives its closing balance (see below). It's optional.
- **A gap already covered**: if you reset the balance in a later month before closing this one, the same money is already recorded there. The row then says so and offers **Move ₹X to ‹Month›** instead of Record, so it counts once, in the right month (with Undo).
- **Lock ‹Month›** is available once every balance, rate and price is in and no gap is left; it asks for optional notes. Old `?step=` links still open the checklist (at Gaps for review and lock).
- **The review** (a locked month's page): one neutral sentence ("You saved ₹62,000 (31 % of income). Net worth rose ₹1,85,000, mostly from market gains."), **Key figures** against last month and the 12-month average, **Why net worth changed** (the waterfall), **Budgets**, **Biggest changes**, **Unusual** (categories well above their average and the largest expenses), **Tracking** (unaccounted money and how many accounts matched without an adjustment), then **Details** (accounts, tally, sheet figures, rates, categories). **⋯ → Unlock month** reopens it with a reason. An open month shows how far its close has got; an imported month keeps the cash sheet's figures.

No migration in this phase.

### Categories, Settings, Backup & export, System status (Phase U15)

- **Categories** (More → Categories): Expense or Income; each category with its icon, this month's spending and its limit ("₹8,200 this month · limit ₹10,000", "₹600 over" in red), sub-categories indented, archived ones folded. Tap a category for its sheet: **Monthly limit** (opens the limit editor for this month), name, icon, colour, **Add sub-category**, **Archive**. **Edit** reorders: **↑ / ↓** on each row or drag the grip; a category moves with its sub-categories; **Done** saves, **Cancel** discards. The order is the Add form's and Budgets'; Home keeps its own (over budget, over pace, amount) and uses it only between equal rows. Adding a sub-category suggests names used under other categories ("Fuel · Transport"); "Other" can't be a sub-category name (Food › Other already means Food itself).
- **Settings**: Appearance (Theme for this device, Number format), Money (INR and how other currencies are converted), Inbox (the iPhone Shortcut and Mac sweep guides, Paste messages), Data (Backup & export with the last backup's age, System status with its line), About (the build's git commit and date).
- **Backup & export**: a card with the last backup downloaded from the app on any device ("Last backup downloaded 3 days ago"); none yet or over 30 days: amber, **Overdue**. The weekly Mac backup and `pnpm db:backup` aren't counted. Each export says what it holds and leaves out; **How to restore** shows the commands below.
- **System status**: one line ("All good", "1 problem"), problems first; each job's state in words (**OK**, **Late**: Exchange rates with no success for 30 h; **Failed**, or "Didn’t finish" when a run stays running for 15 min; **Running**; **No runs yet**). Stock prices and Fund NAVs run on demand, so they're never Late. **Capture** shows when the newest bank message arrived from the iPhone Shortcut, the Mac sweep and Paste, so a Shortcut that stopped sending shows. Recent runs are folded.

No migration in this phase.

### One app throughout (Phase U16, Session B)

- **Same words and numbers on every page**: Add, Edit, Delete, Archive, Close, Ignore, Retry, Undo; Investments and Stats (never Portfolio or Reports). Percentages read "34 %" in rows and "34.5 %" where the decimal matters (savings rate, P&L, allocation); months "Dec 2026" ("Sep", not "Sept"). An amount that rounds to ₹0 has no sign, and a day whose total rounds to ₹0 shows none.
- **Loading, empty and failed**: every page shows a skeleton while it loads, one sentence and one action when there's nothing to show, and the error with **Retry** when loading fails. Offline, a page never opened on this device says "Offline · this page loads when you're back online".
- **A closed account** reads as closed at the top of its page: plain card colour, name and balance greyed, the Closed badge.
- Categories and accounts show their icon or logo wherever they're listed (Net worth's breakdowns, the month close's gaps, Stats' top changes too). On a category's sheet, **Monthly limit** or **Add sub-category** asks before dropping a name, icon or colour you haven't saved.

No migration in this phase.

### Without a connection (Phase 13)

- **What works:** the app opens; the last three months of transactions can be browsed; you can add, edit and delete transactions (in a foreign currency too, for the currencies of your accounts), and confirm or ignore Inbox messages. They count in lists, balances and the month's spending at once, marked as waiting. Stats, Net worth, Investments and Month close show their last figures.
- **Sending:** by itself while the app is open and connected (an iPhone sends nothing in the background). The line under the page title says how many wait; tap it for the **Sync** sheet, which lists them. Each is recorded once, also when an answer got lost.
- **Needs attention:** an entry the server refuses, e.g. because its month was locked meanwhile, stays in the Sync sheet with the reason: **Edit**, **Retry** or **Discard**. "Already handled on another device" (an Inbox message) counts nowhere; discard it.
- **Send first:** importing a statement, **Reset balance**, **Update value** and **Lock month** wait until nothing is waiting or refused on this device, because their figures come from the server. What you typed or ticked stays.
- **Needs a connection:** Confirm all, Merge and Paste in the Inbox, and everything else.

No migration in this phase.

### Message decision log and dataset (Phase U2)

Every Inbox decision is recorded: what the app proposed (its draft, the templates used and where in the SMS each value was found) and what you did (confirmed as is, changed which fields and confirmed, from the card or the form, merged, ignored, undone). A transaction made from a message shows it under **From message** on its edit page.

More → Backup & export → **Message dataset** saves `money-manager-messages-<date>.jsonl`: one line per message group, with the messages, the proposal, your latest decision and the earlier ones, what was saved and the transaction as it is today. It is for training a small model on the Mac later. **Save it under `data/`** (git-ignored); never commit or upload it (R10). Format: DESIGN.md §17.

### Mac SMS sweep (Phase 10b)

The iPhone Shortcut sends bank SMS as they arrive ([guide](docs/setup/iphone-shortcut.md)). For the ones it missed, run `pnpm sms:sweep` on the Mac whenever you like and type how many days back to look. It reads those days from the Messages database, applies the Shortcut's filter, shows how many it found (and lists them if you ask), and after you confirm, sends them to the Inbox. The server skips every message it already has, so scanning the same days twice is safe. The service token is kept in your login Keychain (menu option 2).

Once: turn on Text Message Forwarding (or Messages in iCloud) and give your terminal app Full Disk Access. Steps and what each answer means: [docs/setup/mac-sms-sweep.md](docs/setup/mac-sms-sweep.md). How it works: DESIGN.md §23.

### History import (Phase 5)

The import reads `data/import/import-config.json` (git-ignored, never committed): the two file names, which sheet column is which account, the category map and keyword rules, placeholder months and the corrections you approved. `scripts/import/import-config.example.json` shows the shape with synthetic values; copy it into `data/import/` to start. File paths in the config are relative to the config file. `--config <file>` and `--out <dir>` override the defaults.

Each run writes, into `data/import/out/` only: `report.md` (every month's checks, corrections, combined months, the category mapping and counts by currency and label), `import.sql`, and `read-back.txt` if the database doesn't match after applying. The terminal shows counts only. Any mismatch stops the run before anything is applied.

Re-running is safe: imported rows keep stable ids, so a run updates them in place, and rows that no longer come out of the files are soft-deleted. It refuses to run while an imported month is unlocked, or when a month it would import has a close of its own. `pnpm import:history --remote` imports into production after a typed confirmation and a backup (`pnpm db:backup`); ask first (AGENTS.md).

### Portfolio import (Phase 7)

The import reads `data/import/portfolio-config.json` (git-ignored): the workbook's file name, the date of the sheet's prices, each Summary stock's name and sector (from the fixed sector list) and whether its first or every lot is an opening position, each fund row's AMFI scheme code, platform (the folio) and active or inactive status, and the demergers with the parent's cost share. `scripts/import/portfolio-config.example.json` shows the shape with synthetic values.

It reads the Summary tab's equity block (to its total row) and its mutual-fund block (from the "Fund Symbol" header), and the buy and sell lots of each held stock from the tab named in its row. Other tabs are listed in the report and not imported. A Buy at price 0 becomes a bonus; a demerger moves the configured share of the parent's cost to the child, in place of the sheet's placeholder cost. Each fund row becomes an opening position in its folio, priced at the sheet's NAV.

Each run writes `portfolio-report.md` (results, corrections to confirm, totals, every holding against its Summary row, instruments and folios, sector allocation), `portfolio-import.sql` and, if the database doesn't match after applying, `portfolio-read-back.txt`, all into `data/import/out/`. The terminal shows counts only. A holding that doesn't match its row (quantity exactly, amounts within ±₹1) or a sheet row the config doesn't describe stops the run before anything is applied. Re-running is safe, as with the history import. `--remote` imports into production after a typed confirmation and a backup; ask first (AGENTS.md).

After the import, the **Investments** page (Wealth → Investments; was Portfolio) shows the holdings, totals and allocation (UX_PLAN U12: **All · Stocks · Mutual funds**, sortable rows on the phone and a sortable table on the Mac, since month-end and realised P&L for the financial year); an instrument's page shows its value, P&L, month-end prices and realised P&L, and records buys, sells, dividends, splits, corrections, prices and pending fund units (DESIGN.md §6–7). The portfolio sheet is retired (SPEC v0.18, 2026-12-19): the import isn't run again, and holdings are fixed in the app.

### Net worth, Reset balance and month-end prices (Phases 8 and 11)

- **Net worth** (Home's card until U4, now Wealth → Net worth, Phase U11): cash (every account but `Other`) + the portfolio at current prices + the `Other` accounts (gold, property…), in INR. A holding without a current price counts at its last month-end price, else at cost, and the page says how many (U12).
- **Accounts → an account → Reset balance** (a button on the account's page): when the app's balance is wrong, enter the right one, the date and why. Before you save, the sheet says what it will do. If the account's starting balance was off, that is corrected, which is neither income nor spending. Whatever is left is recorded on that day as one **Unaccounted** transaction. The toast has Undo. If an earlier month is still open, close it first when you can: the app can't tell which month missing money belongs to, so it counts in the month of the date you give.
- On an `Other` account (gold, property…) the button is **Update value**, and the difference is a **Value change**, never income or spending. This is how its value is kept current between month closes.
- **Investments**: "Prices as of …" beside Update prices; a price more than 3 working days old shows ⚠ and its date on its row, and the page counts them ("⚠ 2 prices stale", a tap sorts by price date). A holding without a price reads "30 Nov month-end price" or "At cost" (U12).
- **Month close → Prices** (was Balances → Month-end prices): the prices of what you held on the month's last day, fetched when the checklist opens (Yahoo for stocks, mfapi.in for funds; else the current price). Change any that's wrong; every held instrument needs one before the month locks. They make the month's Asset Value and market gain real (DESIGN.md §4, §21). Stats shows Total Cash and net worth by month.

### Import statement (Phases 11 and 12)

Adds what SMS and typing missed, from the Excel file your bank gives you. It's optional: import one whenever you like, for any period, or never.

**Which files:** HDFC bank and HDFC credit card (`.xls`), Mashreq personal and business (`.xlsx`), SBI (the original Excel file), Axis bank (`.xls`). PNB and the Axis Flipkart card follow once there are sample statements. Axis bank was built from a statement with only two rows, so on the first one with payments check what each row is suggested as. PDF, files with a password and Apple Numbers files are refused, with a sentence saying what to do instead. For SBI pick the file as downloaded, not a copy saved from Numbers.

1. Open **Import statement**: **Statement** on an account's page, or from the Inbox, More → Data, the sidebar, ⌘K, or a row of the month close. Pick the file, or drop it on the Mac. It's read on your device and is not uploaded or kept.
2. **Review.** Nothing is saved yet.
   - **To add**: rows the app doesn't have, including ones waiting in the Inbox. Complete rows are ticked; one without a category or other account asks for it. Tap a row to change its type, category, merchant, date or note. The amount is the bank's.
   - **To check**: an estimated amount the bank charged differently, a possible match (**Same transaction** or **Add as new**), or a transfer with only one side recorded.
   - **In the app, not on the statement**, **Already in the app** and **Closed months** are for information.
3. **Add N** records the ticked rows. **Undo** takes all of them back. Importing the same file again adds nothing twice.

**The balance** on the review compares the bank with the app on the statement's last day. If they differ, it lists why, line by line, down to what isn't explained. Once no ticked row waits, **Reset balance** opens with the date, balance and reason filled in. If an earlier unaccounted entry has exactly that amount, it names the entry to delete instead, so the money isn't counted twice.

**For a month close:** when the statement includes the last day of an ended month that is still open, **Use ₹X as ‹Month›'s closing balance** fills it in.

If a statement "doesn't add up", nothing is imported and the message names the row or total; use Reset balance instead. Rows in imported or locked months are never added.

### Cards, names and account groups (Phase 9a)

- **Accounts** lists accounts by type (Bank accounts, Credit cards, Wallets, Cash, Owed, Other assets), each group with its total in INR; every account picker uses the same groups.
- **Accounts → a bank account → ⋯ Edit account → Debit cards**: the last 4 digits of each debit card on it, with an optional name. A debit card isn't an account; this is how a card-only SMS (e.g. Mashreq's "Debit Card ending 3164") will find its account in Phase 9b. On a credit card the same list holds add-on or replaced cards. When a card is blocked or replaced, tick **Closed** instead of removing it: it stays on the account so older records still find it, and the row counts only open cards. Remove only a card that never appears in your records.
- **Names on the account**: as the bank prints them, for spotting transfers between your own accounts.
- Two active accounts of one institution can't share digits; the form says which account already has them.

### Kite check and corporate actions (Phase 8)

Investments → **Check with Kite** logs in to Kite (Zerodha), reads the holdings, and compares each stock with the app; Kite's figures are the truth (DESIGN.md §20). It needs `KITE_API_KEY` and `KITE_API_SECRET`: in `apps/api/.dev.vars` locally, `pnpm wrangler secret put …` in production. Kite's redirect URL is `<app>/api/kite/callback`; one Kite app holds one, so it points at production or at `http://localhost:5173`.

**Match Kite** fixes a plain difference. Splits, bonuses, demergers, mergers and stocks on one side only are listed under **Needs an agent session**: tap **Copy for the agent**, run `/kite-fix` in Claude Code in this repository and paste. The skill (`.claude/skills/kite-fix/SKILL.md`) looks the action up, shows the rows it will add, backs up production and writes them; then check with Kite again.

### Production

| Command | What it does |
|---|---|
| `pnpm run deploy` | Build and deploy the app (refuses if production migrations are pending). Not `pnpm deploy`: that's a built-in pnpm command |
| `pnpm db:migrate:remote` | Back up, then apply pending migrations to the production database |
| `pnpm db:seed:remote` | Add missing starter categories and settings to production (safe to repeat) |
| `pnpm db:backup` | Export the production database to `backups/YYYY-MM-DD.sql` (git-ignored). `--dir <folder>` and `--keep <n>` are optional |
| `pnpm logs` | Live logs from the deployed Worker |
| `pnpm wrangler <command>` | Run Wrangler for the Worker, e.g. `pnpm wrangler login`, `pnpm wrangler secret list` |

Ask before anything that touches production (AGENTS.md). One-time setup guides: [Google login client](docs/setup/google-oauth.md), [Cloudflare Access](docs/setup/cloudflare-access.md), [iPhone install](docs/setup/iphone-install.md). How login, caching and deployment work: DESIGN.md §11–13. Exchange rates and scheduled jobs: DESIGN.md §14. Stats, CSV and the in-app backup: DESIGN.md §17.

### Scheduled jobs

The exchange-rate job runs every day at 01:00 UTC (06:30 IST) in production. More → System status shows its state (Late after 30 h without a success), its last run and **Run now**. To trigger the schedule locally:

```sh
cd apps/api && pnpm exec wrangler dev --test-scheduled      # in one terminal
curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=0+1+*+*+*"   # in another
```

### Weekly backup (install at go-live)

A launchd job backs up the production database every Sunday at 11:00 (or at the next wake) and keeps the newest 12 files. It's built but not installed yet: production holds only test data until daily use starts.

```sh
scripts/mac/install-backup.sh                       # default folder: iCloud Drive › MoneyManager Backups
scripts/mac/install-backup.sh "/path/to/folder"     # or choose a folder
launchctl kickstart gui/$(id -u)/com.moneymanager.backup   # run once now to test
tail ~/Library/Logs/MoneyManager/backup.log
scripts/mac/uninstall-backup.sh                     # remove the job (backup files stay)
```

Run the installer from your normal terminal (it records where Node is). The job uses your `wrangler login` session, which can expire. For a sturdier setup, create a Cloudflare API token limited to **Account › D1 › Edit** (dash.cloudflare.com › My Profile › API Tokens) and store it in the Keychain: `security add-generic-password -s money-manager-cloudflare -a "$USER" -w` (paste the token at the prompt). The job uses it automatically.

### Restore from an in-app backup (Phase 6)

More → Backup & export → **Download backup** (or ⌘K) saves `moneymanager-backup-<date>.sql`: every row of every table (deleted ones included), **without the schema** and without the job log; the page then shows when it was saved. It adds to the weekly backup above; it doesn't replace it. The same commands are under **How to restore** on the page (`RESTORE_STEPS` in `apps/web/src/routes/backup.tsx`: keep both in sync). To restore it, apply the migrations to an empty database first, then run the file:

```sh
cd apps/api
# Check it locally first, in a throwaway folder:
pnpm exec wrangler d1 migrations apply DB --local --persist-to /tmp/mm-restore
pnpm exec wrangler d1 execute DB --local --persist-to /tmp/mm-restore --file ~/Downloads/moneymanager-backup-<date>.sql
pnpm exec wrangler d1 execute DB --local --persist-to /tmp/mm-restore --command "SELECT COUNT(*) FROM transactions"
```

Restoring into production means a new, empty D1 database (`pnpm wrangler d1 create …`, then pointing `database_id` in `apps/api/wrangler.jsonc` at it), `pnpm db:migrate:remote`, then the same `execute` with `--remote` instead of `--local --persist-to …`. Ask first (AGENTS.md). Within the last 7 days, D1 Time Travel is simpler: DESIGN.md §13.

### Database schema

To change the database schema: edit `apps/api/src/db/schema.ts`, run `pnpm --filter @mm/api db:generate` to create a new migration, then `pnpm db:migrate:local`. Never edit a migration that has already been applied.

## Project layout

```
apps/api        Hono API on Cloudflare Workers + D1 database; also serves the web app in production
apps/web        React web app (Vite, Tailwind, shadcn/ui, TanStack Query)
packages/core   Shared types, validation, money and exchange-rate maths, balances, summaries,
                month-end tally, history-import rules (pure, tested)
packages/parsers Bank SMS templates, parsing, account matching and Inbox items (pure, tested;
                runs in the browser)
scripts/import  The history and portfolio imports (`pnpm import:history`, `pnpm import:portfolio`):
                .xlsx readers, SQL, checks, fixtures
scripts/sms/    SMS tools: the phone filter, the parse report, fixture masking (local only)
scripts/mac/    Weekly backup job (launchd); sms-sweep/, the Mac SMS sweep console (`pnpm sms:sweep`)
docs/setup/     One-time setup guides (Google, Cloudflare Access, iPhone, iPhone Shortcut, Mac SMS sweep)
data/           Your private files: never committed (see data/README.md)
```

## Troubleshooting

- **`pnpm: command not found`**: run `corepack enable`, then open a new terminal.
- **Port 5173 or 8787 already in use**: another `pnpm dev` is probably running. Stop it with Ctrl+C in its terminal.
- **"Can't reach the server"** in the app: the API isn't running. Start `pnpm dev` from the project folder (not from `apps/web`).
- **"The login check is not configured"** locally: `apps/api/.dev.vars` is missing. Copy it from `.dev.vars.example` and restart `pnpm dev`.
- **Wrangler says "Not logged in"** or the token expired: run `pnpm wrangler login`.
- **Blank page after a deploy** (desktop): hard-reload with Cmd+Shift+R. On the iPhone, close and reopen the app.
- **Start over with an empty database**: `pnpm db:reset:local`.
- **The form asks for a rate** ("1 AED in INR"): the stored rate is over 7 days old and no rate source answered. Enter the rate from your bank or app; or open More → System status → Run now and check the job's message.
- **"N transactions in another currency aren't counted yet: they have no rate"** on Home or Budgets: open each one and save it; it's valued at the current rate.
- **"November 2026 is locked"** when saving a transaction: that month is closed. Open More → Month close → the month → **⋯ → Unlock month** (give a reason), make the change, then close it again.
- **Month close asks for a month-end price**: no source had a price for the month's last 10 days and there is no current price. Enter the closing price for that day from your broker or the AMFI site.
- **Month close asks for a month-end rate**: no rate source answered for the month's last day and no current rate is stored. Enter the rate (1 AED in INR) from your bank or a rate site for that date.
- **Investments in the tally**: until Phase 7, record a SIP or share purchase as a transfer to an account of type **Other** (e.g. "Investments"); the tally counts it as invested, not spent. Wallets belong in type **Wallet**, so they stay in Total Cash.
- **Errors about `statement_imports` locally after pulling**: run `pnpm db:migrate:local` (migrations `0013` and `0014`).
- **Errors about `month_closes` locally after pulling**: run `pnpm db:migrate:local`.
- **Errors about `fx_rates` or `base_rate` locally after pulling**: run `pnpm db:migrate:local`. If migration `0001` was applied in an earlier form, run `pnpm db:reset:local` (it empties the local database).
