# MoneyManager: UX overhaul plan (Milestone F)

| | |
|---|---|
| **What this is** | The plan to redesign how the app looks and works on the iPhone and on the Mac: what changes, in what order, and why. Each phase is sized for one agent session (S) or a few (M, L) |
| **Read with** | [SPEC.md](SPEC.md) (behaviour, the source of truth) · [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) (rules R1–R24 in §3, Definition of Done in §4, phase template in §6) · [DESIGN.md](DESIGN.md) (how it's built) · research notes in [docs/ux/research/](docs/ux/research/) |
| **Status** | **Milestone F built, awaiting the owner's review** (2026-12-23): U0–U16 🔍; U3 🟨 for the iPhone Drawer trial (logos added 2026-12-23); deploys and the on-device checks are open. What to check and where the agent's decisions are: §1, *Milestone F built: summary for the owner*. (Proposed 2026-12-21; the owner accepted every decision in §7 as recommended, SPEC.md v0.30.) |
| **Sources** | The owner's review of the app on 2026-12-21 (§2); an audit of the code and of screenshots at 430 × 932 (iPhone 15 Pro Max) and 1440 × 900 (§3); web research per area, December 2026 ([docs/ux/research/](docs/ux/research/), summarised in each phase) |

## How to use this plan

- **U-phases run exactly like the phases in IMPLEMENTATION_PLAN.md**: the same rules (R1–R24), the same Definition of Done, the same completion record. Until U0 has updated SPEC.md, SPEC.md wins wherever the two disagree.
- **Starting a phase** (fresh agent session):
  ```
  Read AGENTS.md, SPEC.md, IMPLEMENTATION_PLAN.md, DESIGN.md and UX_PLAN.md.
  Implement Phase U<N> of UX_PLAN.md, following the "Rules for AI agents" in IMPLEMENTATION_PLAN.md §3.
  Read the research notes the phase links to. Start by summarising what you will build and listing anything you need from me.
  ```
- **One phase at a time**, in the order of §1, each verified by the owner before the next (R1, R24). Phases marked *parallel-safe* touch disjoint files and may run in separate worktrees if the owner asks for it.
- **Nothing disappears silently** (R2): every feature that exists today stays reachable. When a phase moves something, its 🧪 steps say where it went.
- **Tests follow the screens**: E2E specs find elements by accessible name (`getByLabel('Amount')`, `getByRole('button', { name: 'Add expense' })`, `getByRole('navigation', { name: 'Main' })`). Keep those names where the meaning is unchanged; when a control changes kind (a native `<select>` becoming a sheet), update `e2e/helpers.ts` and the affected specs **in the same phase**. Every phase adds or updates E2E tests for what it changes (AGENTS.md).
- **Screens are checked at two sizes**: 430 × 932 (iPhone 15 Pro Max, touch) and 1440 × 900 (Mac, pointer), in light and dark. From U3 on, each phase adds its screens to the Playwright screenshot set (U3.9) and the agent looks at the images before handing over (R23).
- **Agents tick checklist items** as they finish them, so a later session can resume. Deviations go in the completion record; behaviour changes go in SPEC.md first (R4).

---

## 1. Status dashboard

| Phase | Name | Size | Depends on | Status | Verified on |
|---|---|---|---|---|---|
| U0 | Decisions and spec | S | — | 🔍 | |
| U1 | Indian number format everywhere | S | U0 | 🔍 | |
| U2 | Message decision log (data for a future model) | M | U0 | 🔍 | |
| U3 | Design foundation: tokens, components, category icons, bank logos | L | U1 | 🟨 | |
| U4 | App shell and navigation | M | U3 | 🔍 | |
| U5 | Budgets: monthly limits per category | M | U4 | 🔍 | |
| U6 | Home: this month's spending | M | U5 | 🔍 | |
| U7 | Add and edit a transaction | L | U4 | 🔍 | |
| U8 | Inbox: see what will be recorded | M | U2, U7 | 🔍 | |
| U9 | Transactions list | M | U7 | 🔍 | |
| U10 | Accounts | M | U4 | 🔍 | |
| U11 | Net worth | M | U10 | 🔍 | |
| U12 | Investments (was Portfolio) | M | U4 | 🔍 | |
| U13 | Stats (was Reports) | L | U11 | 🔍 | |
| U14 | Month close | M | U5, U10, U11 | 🔍 | |
| U7b | Add: may already be recorded | S | U7, U14 | 🔍 | |
| U8b | Inbox: Confirm saves the open form, and asks about duplicates | S | U8, U7b | 🔍 | |
| U15 | Categories, Settings, Backup & export, System status | M | U4 | 🔍 | |
| U16 | Final pass: accessibility, performance, consistency | M | U1–U15 | 🔍 | |

**Status values** as in IMPLEMENTATION_PLAN.md: ⬜ Not started · 🟨 In progress · ⏸️ Waiting on owner · 🔍 Ready for your review · ✅ Done.

**Build order:** U0 → U1 → U2 → U3 → U4 → U5 → U6 → U7 → U8 → U9 → U10 → U11 → U12 → U13 → U14 → U7b → U15 → U16 → U8b.

**Why this order**
1. **U0 first.** A handful of choices (§7) shape every screen: the tab bar, what Add offers, how budgets behave, where logos come from. Settling them once avoids rebuilding screens.
2. **U1 and U2 are small and independent of the redesign**, and each pays off at once. U2 goes early on purpose: every day without it is a day of the owner's decisions on messages that isn't recorded.
3. **U3 and U4 come before any page.** Every later page then uses the same tokens, components, icons, logos and navigation, so no page is redesigned twice.
4. **U5–U9 are the daily screens**, in the order of the owner's feedback: Home with budgets, then Add, the Inbox and the list.
5. **U10–U12 are the wealth area**: accounts, net worth, investments.
6. **U13–U14 explain the money**: Stats reuses the net-worth figures of U11; the month review reuses budgets (U5) and account cards (U10).
7. **U15–U16 finish**: setup pages, then one pass over accessibility, performance and consistency.

**Where it fits with IMPLEMENTATION_PLAN.md**
- Phases 8 and 9a are built and await the owner's 🧪 verification; that can happen at any time.
- 9c (Make template), 10c (notifications), 11–12 (statements) and 13 (offline) don't depend on this plan. Recommended: U0–U9 first, then 9c and 11, because they add actions to the redesigned Inbox (U8) and Month close (U14) rather than to screens about to be replaced.
- Phase 14's **Budgets** item moves here (U5). Its **Worker CPU** item gets a head start from U6: Home stops loading every account balance on each visit.
- **Parallel-safe** after U4 (disjoint files): U10 ∥ U12, U12 ∥ U15, U13 ∥ U15.

### Milestone F built: summary for the owner (2026-12-23)

Every phase is built and waits for your review (🔍), except **U3** (🟨: the iPhone sheet trial U3.4; your logo files are in since 2026-12-23). U8 Session C to U16 were built by agents while you were away (2026-12-22/23); where a phase asked you to decide something, the agent took the recommended option and wrote it down.

**Where the agent's decisions are:** a bullet **"Decided by the agent for the owner (…, to review)"** in the completion record of U8, U9, U10, U11, U12, U13, U14, U7b, U15 and U16 (U16 has one per session), and the matching rows of SPEC.md's decision log (§15, marked "decided by the agent for the owner"). Accept them, or name the ones to change, in your feedback round. Small follow-ups that wait for your call are listed in IMPLEMENTATION_PLAN.md under Phase 14: "Milestone F follow-ups (owner's feedback round)" and the "Worker CPU" row.

**Before you check:** 🙋 approve the deploy of what isn't deployed yet (U16 has no migration; the API loses the unused `/api/summary`); in production set **Settings → Number format → Indian** once (it keeps `international` until changed); on the iPhone delete the Home Screen icon and add it again from Safari (iOS reads the status-bar style and launch images only at install).

**What to verify, phase by phase** (the full steps are each phase's 🧪; on the iPhone unless it says Mac):
- **U0–U1:** SPEC v0.30 lists your decisions; amounts read ₹12,34,567, totals whole, list amounts exact, axes ₹1.2L; International still works.
- **U2:** paste an SMS, change its category, confirm → **From message** on the transaction; Backup & export → **Message dataset** has its line.
- **U3:** category icons on rows; your logos on accounts, fund holdings and the Kite check, a monogram for the rest; Theme follows with no white flash; a sheet drags down and Back closes it (U3.4 🙋).
- **U4:** under the status bar, nothing hidden; large titles collapse; slides on push and Back, one animation on an edge swipe; keyboard pushes the tab bar away; landscape still the phone layout. Mac: sidebar, **N**, **⌘K**, **?**, an 800 px window shows the rail.
- **U5:** Budgets: a limit **From this month** and **Only this month**, a limit in AED, **Due at once**, removing a limit from a later month.
- **U6:** Home: spending against limits, per day, bars; a category's sheet with **Edit limit** and **Add expense**; "1 message to review". Mac: table and chart.
- **U7 and U7b:** Add in four taps after the amount; a USD spend and its **Actual charge**; the keypad's sum; Pay card bill, Lend, Get repaid; **Record refund**. Mac: **N**, Tab, type-ahead, Enter; ⌘Enter for another. Same amount on the same account within 2 days → **May already be recorded**.
- **U8:** pasted messages read like ledger rows; **Category?** → Ready; swipe to ignore and **Undo**; **Confirm N ready** and Undo. Mac: `j`/`k`, Enter, `I`. Check that the item form opening with the keypad feels right.
- **U9:** day totals, filter chips, search. Mac: the table with the form beside it, `j`/`k`, `/`.
- **U10:** Accounts with logos, ··4321, Outstanding; an account's page (card, month-ends, transactions); Add and Transfer from it. Mac: list and page side by side.
- **U11:** Net worth: figure, change since month-end, what it's made of, Why it changed, History → a month's waterfall. Mac: the month table.
- **U12:** Investments: value, gain, segments, sort, stale-price ⚠; Mac: sortable table and totals; Kite check and Update prices.
- **U13:** Stats 12M key figures; a month's sheet → View transactions; Where it went → a category → a merchant; Explain change; a 2023 month "Totals only"; each card's Table.
- **U14:** Home's "‹Month› is ready to close" → the checklist (Matches kept after leaving, a wrong balance and **Find it**, **All remaining match**, Lock) → the review; the months list with the older years folded.
- **U15:** Categories (Edit → reorder, by drag too on the iPhone); Settings' groups; **Download backup** → "just now"; System status in words, Capture per channel.
- **U16:** nothing under the status bar or home indicator; sheets drag down; the keyboard never covers the field; rotate and back; a dark cold start without a white flash; Airplane mode opens cached pages; Mac: add an expense, review the Inbox and fix a transaction with the keyboard only; with **VoiceOver** on the iPhone, move through Home, Add and the Inbox (names read sensibly, toasts announced; Month close announces the difference as you type a balance); a filter chip and its ✕ each take their own tap; every page looks like one app.

The consolidated on-device checklist, with U4's nine device steps, is in U16's completion record.

---

## 2. What the owner asked for (2026-12-21)

The owner's notes (`tod0.md`, 2026-12-21), restated precisely, with the phase that delivers each. This table is the acceptance list for the milestone. FB numbers name feedback items; SPEC's F1–F10 name features.

| # | Feedback | Phase |
|---|---|---|
| FB1 | Show numbers in the Indian number system | U1 |
| FB2 | Home shows the current month's spending so far, for every category | U6 |
| FB3 | A monthly limit per category, set once and carried to every following month until changed; entered in any currency and converted to the base currency internally, as transactions are; for each category show the amount spent so far, the limit, and what would have been spent by today if spending were linear through the month | U5, U6 |
| FB4 | Home is for managing expenses: add or fix an expense quickly and see this month's spending. No account list, portfolio or investment figures there; recent transactions if there is room | U6 |
| FB5 | Inbox: see at a glance exactly what each message will add. Tapping an item opens the same form as Edit, prefilled, so anything can be changed | U8 |
| FB6 | Add: drop the "Redeem" type unless it's really needed. No "Paid in another currency" option: tap the currency on the amount (e.g. "INR") to change it, and the app converts. Show categories only; after one is tapped, show its sub-categories only, with "Other" at both levels. A sub-category may appear under more than one category. Merchant matters little: when filled in, keep it collapsed and expandable. Overall: professional, quick, pleasant | U7 |
| FB7 | For every captured message, keep the raw message and what was done with it (what it became, or that it was ignored), as data to train a small model later | U2 |
| FB8 | Rework the whole experience so it works well in a laptop browser and on a phone, each designed for its screen rather than one layout resized, and looks like a mobile app, not a web page | U3, U4, every page |
| FB9 | Redesign Accounts: each account as a card, used wherever accounts appear, with its bank's logo (from the internet) so it's recognisable at a glance | U3, U10 |
| FB10 | Rename Portfolio to Investments: a page only about stocks and mutual funds, designed separately for mobile and desktop | U12 |
| FB11 | A Net worth page: bank accounts, credit cards, investments and every other asset in one unified, professional view | U11 |
| FB12 | Rename Reports to Stats; rethink its UX and which charts it shows; clicking a chart point shows what happened there, with drill-down (e.g. why net worth fell in a month) | U13 |
| FB13 | Rethink the month close: more value from the page, easier to read, more professional | U14 |
| FB14 | Rethink Categories, Settings, Backup & export and System status | U15 |
| FB15 | Rethink where everything sits across the app, researched for laptop and phone separately: adding expenses, seeing what's happening with the accounts, overall visibility | U0, U4 |

---

## 3. Where the app is today

Audit of the code (`apps/web/src`, ~12,800 lines) and of the running app with the owner's local data, at 430 × 932 and 1440 × 900.

**Structure and layout**
- Every screen is one centred column, `max-w-3xl` (`max-w-6xl` on Portfolio), on every screen size. The desktop is the phone layout with wide empty margins; nothing uses the width (no side panels, no multi-column dashboards, no tables except Portfolio's holdings).
- Phone tab bar: Home · Transactions · ＋ (Add) · Inbox · More (`components/app-shell.tsx`). Accounts, Portfolio, Reports, Month close, Categories, Settings, Backup & export and System status are all one level down in More, a plain list.
- Desktop sidebar: the same five items in tab order (Add transaction as a filled button between Transactions and Inbox; More listed although its items follow it), then Accounts, Portfolio, Reports. Month close and the setup pages are only inside More.
- Add, Edit and the Inbox's Edit are full pages; returning loses the scroll position of the page you came from. Dialogs become bottom sheets on phones (`components/ui/dialog.tsx`) but can't be dragged to dismiss and have no detents.
- Many headers carry "Updated just now" and a refresh button (`SyncIndicator`), which reads as a web page and adds noise on every screen.

**Visual language**
- Plain bordered cards on a near-white background, grey uppercase section titles, outline buttons and chips; the teal accent is used for the tab bar's ＋ and for links.
- No visual identity for categories (no icons, no colours) or accounts (no logos). Transaction rows lead with a generic arrow per type (`components/transaction-row.tsx`).
- Filters are native `<select>`s: four on Transactions (two rows on a phone), five on Reports.
- Empty states are dashed boxes with a small icon; loading is grey bars.

**Numbers**
- Digit grouping is international by default (`DEFAULT_SETTINGS.digitGrouping = 'international'` in `packages/core/src/schemas.ts`): ₹1,234,567.89 rather than ₹12,34,567.89. An "Indian" option exists in Settings.
- Chart axes ignore that setting: `compactTick` in `apps/web/src/lib/chart-format.ts` always gives K and M ticks (500K, 1M, 1.5M), never lakh or crore.
- Decimals are inconsistent: totals show paise when they aren't whole, so a tile reading ₹1,234,567.89 sits next to one reading ₹987,654 (Reports). Long P&L figures wrap mid-number on the phone, the percent sign falling onto its own line (Portfolio).
- System status prints dates with the browser's `toLocaleString()`.

**Screen by screen**
- **Home** (`routes/home.tsx`): month picker; spending and income totals; spending by category (bars); every account balance grouped by type; net worth with its parts; an Investments card; the last 10 transactions. No budgets, no pace, no prompt for the Inbox. On a month with nothing recorded yet, the first screen is an empty dashed box followed by a list of balances.
- **Add / Edit** (`routes/transaction-form.tsx`, 1,328 lines): six types in a 3 × 2 grid (Expense, Income, Transfer, Refund, Invest, Redeem); three shortcut chips (Pay card bill, Lend, Get repaid); the amount with a static currency label; a "Paid in another currency" chip that opens a second currency select and amount; about 25 category chips (six recent ones labelled "Parent › Child", then every top-level category, then the chosen category's sub-categories); a native account `<select>`; a native date input; merchant, note and labels, all expanded. The sticky Save button covers the category chips while scrolling.
- **Inbox** (`routes/inbox.tsx`): each card shows a title (merchant, else category, else type), the type, day and time, the amount, badges (flags, account name, "2 messages"), the raw SMS clamped to two lines, inline selects for anything missing, and Confirm / Edit / Merge / Ignore. The category and the account that will be recorded aren't shown together as the resulting record; Edit opens the full-page form and comes back.
- **Transactions** (`routes/transactions.tsx`): month picker, search, four native selects, rows grouped by day; no daily totals.
- **Accounts** (`routes/accounts.tsx`): list rows (name, type, balance) in groups with totals; add/edit in a long dialog with cards, names and Update value. No account page of its own: tapping an account on Home opens the filtered transaction list.
- **Portfolio** (`routes/portfolio.tsx`, `instrument.tsx`): totals card, stocks and funds cards, Check with Kite and Update prices, warnings, a Holdings / Allocation switch, rows on phones and the sheet's eleven columns on wide screens.
- **Reports** (`routes/reports.tsx`, 1,130 lines): native selects for period, currency and three filters; summary tiles; eight charts stacked in one long column, each with a Table view; tapping a bar selects a month and shows links. Net worth appears only as one line in "Total Cash and net worth", with no explanation of a month's change.
- **Month close** (`routes/months.tsx`, `month-close.tsx`): a list of months with "Imported" and "Locked" badges on every row; the month page is tables of figures (accounts, tally, sheet figures, categories); the wizard has three steps (Balances, Review, Lock).
- **More, Categories, Settings, Backup & export, System status**: plain lists and cards. Settings shows digit grouping and a base-currency note that still refers to Phase 3 ("Until then, totals are shown separately for each currency").

**Technical facts that shape the plan**
- Data reaches screens only through hooks in `apps/web/src/data/` (R18); redesigns change screens and components, not the data layer.
- The main JavaScript chunk is ~763 kB: `@mm/parsers` loads on every screen for the Inbox badge (Phase 9b known issue). Recharts is already split into the Reports chunk.
- `GET /api/summary` (Home) loads every confirmed transaction to compute all account balances on each request (`apps/api/src/routes/summary.ts`); the Phase 14 "Worker CPU" item measured it at 7–19 ms of CPU.
- `GET /api/reports` month figures (`ReportMonth` in `packages/core/src/reports.ts`) carry income, spending, recorded and unexplained unaccounted, savings, net invested, Total Cash and CashAsset Eq, but not the FX effect or market gain that explain a change in net worth. `month_closes` stores both for locked months (`fx_effect`, `market_gain`).
- Category totals in the summary are rolled up to top-level categories (`CategoryTotal` in `packages/core/src/schemas.ts`).
- Sub-categories already may share a name across different parents: names are unique only among active siblings (DESIGN.md §3 `categories`).
- The parsers already name each message's bank (`Parsed.institution`, keys such as `hdfc`, `axis`, `sbi`, `pnb`, `mashreq`, `dcb`, `indiapost` in `BANK_ALIASES`, `packages/parsers/src/match.ts`) and its template (`Parsed.template`).
- E2E: 79 tests in 18 specs, run in order against one database. Nine assertions use amounts of ₹1,00,000 or more in international grouping (`01-owner-scenario`, `10-reports`); `03-categories-settings` tests the Indian option.

---

## 4. Principles

These hold in every phase. A phase that has to break one says so in its completion record.

1. **Two designs, one app.** The phone (touch, one hand, sheets, a tab bar) and the Mac (pointer and keyboard, a sidebar, several panes) get layouts designed for each, over the same routes, hooks and components. Components switch by viewport and pointer, not by scaling.
2. **One job per screen.** Home: this month's spending. Transactions: the ledger. Inbox: review captured messages. Wealth: what you own and owe. Stats: understand the trends. Month close: reconcile and review a month. Setup pages: configure.
3. **Recognisable at a glance.** Every category has an icon and a colour; every account shows its bank's logo; every amount follows the same sign and colour rules (R22).
4. **Numbers come first.** Indian grouping, tabular figures, one decimal policy (whole rupees in totals, exact amounts where they matter), large amounts that never wrap.
5. **Summaries first, details on request.** The default view answers the common question; details sit one tap away (disclosure, sheet, side panel), never in a wall of fields.
6. **The fast path is short.** An expense in three taps after typing the amount: smart defaults (today, the last account, a suggested category), nothing optional in the way.
7. **Calm and professional.** One accent colour, restrained use of colour for meaning, consistent spacing and motion, no decorative clutter, no web-page chrome.
8. **Native where it counts.** Safe areas, sheets that can be dragged, tab bars that remember scroll position, no input zoom, instant feedback on tap, the system pickers where they are better.
9. **Accessible.** 44 px tap targets (R21), contrast, labels on every control (the E2E suite depends on them too), reduced motion respected.

---

## 5. Target structure

### 5.1 Three layouts over one set of routes

| Layout | When | Navigation | Where Add, Edit and details open |
|---|---|---|---|
| **Phone** | Width < 640 px, or height < 500 px (a phone held sideways) | Tab bar and a round add button | Bottom sheets that drag to dismiss; closing a month is full screen |
| **Tablet or narrow window** | 640–1023 px | Icon rail on the left | Centred dialogs; pickers as popovers |
| **Desktop** | ≥ 1024 px (the Mac at 1440 × 900) | Grouped sidebar, keyboard shortcuts, ⌘K | Side panels beside the list (≈ 440 px); pickers as popovers |

- One `useLayout()` hook (width, height, `pointer`) decides only these structural swaps; everything else is CSS (container queries, `pointer-coarse:` / `pointer-fine:`). Density follows the pointer: rows ≥ 44 px with touch, 32–36 px with a mouse.
- The month, filters, the selection and the open sheet or panel live in the URL: Back closes a sheet, reloading keeps the view, and a link opens the same view on the other device.
- Sheets never stack: a picker opened from the Add sheet replaces its content and shows a back chevron.

### 5.2 Phone

```
┌─────────────────────────────────────┐
│▓▓▓▓▓▓▓▓▓▓ status bar ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│  drawn under the status bar; header padded by the safe area
│ December                        ⋯   │  large title; shrinks into the bar as the page scrolls
│                                     │
│   …page…                            │
│                                     │
│ ╭───────────────────────────────╮╭─╮│
│ │ ⌂     ≡      ✉³     ◔     ⋯  ││+││  translucent tab bar + the add button (56 px),
│ │Home Trans.  Inbox Wealth More ││ ││  above the home indicator
│ ╰───────────────────────────────╯╰─╯│
└─────────────────────────────────────┘
```
- **Tabs (D1):** Home · Transactions · Inbox (badge: items waiting) · Wealth · More. Each tab keeps its scroll position and last sub-page; tapping the current tab returns to its top.
- **Add button:** "Add transaction", at the bottom right of every root page (thumb reach); hidden while a sheet or the keyboard is open.
- **Wealth:** a segmented control at the top, **Net worth · Accounts · Investments** (`/net-worth`, `/accounts`, `/investments`); the tab reopens the last segment.
- **More:** a grouped list. *Planning*: Budgets, Stats, Month close (showing "November is ready to close" when due). *Setup*: Categories, Settings. *Data*: Backup & export, System status (showing the worst job state).

### 5.3 Desktop

```
┌──────────────────┬──────────────────────────────────────────────────────────────┐
│ MoneyManager     │ Transactions     ‹ Dec 2026 ›    [🔍 Search   /]          ⋯   │
│ [+ New        N] │─────────────────────────────────────────────┬────────────────│
│ [⌕ Go to…    ⌘K] │ table or list                               │ side panel     │
│                  │                                             │ (Add, Edit, a  │
│ Home             │                                             │ selected item) │
│ Transactions     │                                             │                │
│ Inbox         12 │                                             │                │
│ WEALTH           │                                             │                │
│ Net worth        │                                             │                │
│ Accounts         │                                             │                │
│ Investments      │                                             │                │
│ PLANNING         │                                             │                │
│ Budgets          │                                             │                │
│ Stats            │                                             │                │
│ Month close      │                                             │                │
│ SETUP            │                                             │                │
│ Categories       │                                             │                │
│ Settings         │                                             │                │
│ Backup & export  │                                             │                │
│ System status    │                                             │                │
└──────────────────┴─────────────────────────────────────────────┴────────────────┘
```
- **Keys:** `N` new transaction · `/` search · ⌘K go to a page or run an action · `j`/`k` move in a list · Enter open or save · ⌘Enter save and add another · Esc close · `?` list the keys.
- Pages use the width: Home and Stats in two columns, Transactions and Investments as tables, the Inbox and Accounts as list and detail side by side.

### 5.4 Pages and routes

| Route | Page | Phone | Desktop | Phase |
|---|---|---|---|---|
| `/` | Home: this month's spending | Home tab | Two columns: categories; chart, Inbox, recent | U6 |
| `/transactions` | Transactions | Tab; rows by day; filter chips | Table; `?txn=<id>` opens the side panel | U9 |
| `/add`, `/transactions/:id` | Add, Edit | Sheet over the page it came from | Side panel (a dialog at 640–1023 px) | U7 |
| `/inbox`, `/inbox/paste` | Inbox | Tab; cards by day | List and form side by side | U8 |
| `/net-worth` **(new)** | Net worth | Wealth › Net worth | Page | U4 (moved cards), U11 |
| `/accounts`, `/accounts/:id` **(new)** | Accounts, one account | Wealth › Accounts; an account as a pushed page | List and account side by side | U10 |
| `/investments`, `/investments/:id`, `/investments/kite` | Investments (was Portfolio) | Wealth › Investments | Table | U4 (rename), U12 |
| `/budgets` **(new)** | Budgets | More | Page with in-place editing | U5 |
| `/stats` | Stats (was Reports) | More | Grid of cards; side panel for a selection | U4 (rename), U13 |
| `/months`, `/months/:month`, `/months/:month/close` | Month close | More; closing is full screen | Page; closing in two columns | U14 |
| `/more` | More | Tab | Its items are in the sidebar | U4 |
| `/more/categories`, `/more/settings`, `/more/backup`, `/more/system` | Setup pages | More | Page | U15 |
| `/dev/gallery` | Component gallery (development builds only) | | | U3 |

**Redirects**, kept for good (R2): `/reports` → `/stats` and `/portfolio…` → `/investments…`, query strings kept.

### 5.5 What moves where (R2)

| Today | After | Phase |
|---|---|---|
| Home: account balances by type, net worth, the Investments card | The Net worth page | U4 |
| Home: this month's income | Stats (Income and spending); Transactions filtered by Income | U6 |
| Home: "By currency" (spending per original currency) | Not moved (SPEC v0.35): each transaction shows its own currency; Stats' currency view converts the totals into one currency. A by-original-currency view is the owner's call | U6 |
| ＋ inside the tab bar | A round add button beside the tab bar; `N` and **New** on the Mac | U4 |
| More › Accounts, Portfolio | The Wealth tab (Accounts, Investments) | U4 |
| More › Reports | More › Stats | U4 |
| "Updated just now" and refresh in headers | A banner only when offline or a refresh failed; **Refresh** in More and ⌘K | U4 |
| Add: Refund, Invest, Redeem as types | Add's **More** menu; **Record refund** on an expense; Invest and Redeem on an instrument's page | U7 |
| Add: "Paid in another currency" | The currency chip on the amount | U7 |
| Inbox: Edit as a full page | Tap the card: the form as a sheet (a pane on the Mac) | U8 |
| Transactions: four selects | Filter chips with sheets | U9 |
| Reports: eight charts in a column | Stats' cards (U13 maps each one) | U13 |
| Month close: three steps | A checklist of four sections, then the month's review | U14 |

### 5.6 Who owns the shared files

So phases don't collide: `index.css` and `components/ui/` belong to U3; `app-shell.tsx`, `page-header.tsx`, `router.tsx` and `routes/more.tsx` to U4. Later phases add to them (a route, a component) but don't restyle them.

---

## 6. Design system direction

U3 builds this; DESIGN.md §24 records it.

| Area | Direction |
|---|---|
| **Feel** | Native on the iPhone: grouped inset lists on a grey page, large titles, sheets, a floating tab bar. A calm desktop app on the Mac: flat panes, 1 px separators, tables, side panels; shadows only on popovers and panels |
| **Type** | The system font (SF Pro on Apple devices). Phone: body 17/22, secondary 15/20, captions 13/18 (minimum 11), large titles 34/41. Desktop: body 14/20, tables 13, titles 22–26. Every amount in `tabular-nums` and never wrapped: a long figure steps down one size instead of breaking |
| **Colour** | Neutral greys and one accent, today's teal (D12), for primary actions, selection and links. Meaning: income green (a darker green for text, ≈ 4.5:1 on white; the bright one for bars and dots), expenses in the text colour, transfers muted (R22), warning amber, over budget red; a status always carries a word or an icon too. Twelve category colours of equal lightness; fixed colours for the wealth classes (cash, stocks, mutual funds, lent, other assets, card debt), the same on every page. A light and a dark value for each; AA contrast |
| **Icons** | lucide for the interface. Each category: an icon from a curated set of about 60, on a coloured rounded tile. Each account: its institution's logo, or a monogram; cash, lent and other assets: a type icon |
| **Numbers** | U1's policy (D2): Indian grouping; exact amounts in lists and wherever figures are compared with a statement; whole units in summaries; compact (₹12.3L) only on chart axes and small tiles, never in lists ("Cr" also means credit on Indian statements) |
| **Space** | 8 pt rhythm; 16 px page margins on the phone, 24–32 px on the desktop; tap targets ≥ 44 px with touch (R21) |
| **Motion** | Sheets and panels 200–250 ms ease-out; page push and pop with View Transitions (a slide on the phone, a fade on the desktop); none when the system asks for reduced motion. No animation library |
| **Feedback** | A visible pressed state on every tap; toasts with Undo instead of a confirmation where an action can be undone (at the top on the phone, so the tab bar doesn't hide them; bottom right on the desktop); a confirmation only for destructive actions (R22) |
| **States** | Loading: skeletons shaped like the content. Empty: one sentence and one action. Errors: inline, with Retry. Offline: one quiet banner |
| **Theme** | System by default; Light or Dark per device in Settings (D11) |
| **Libraries** | Keep Radix (today's primitives), Recharts (lazy-loaded), lucide, sonner. Add `@base-ui/react` for the draggable sheet and the ⌘K list (Vaul is unmaintained; cmdk is unmaintained and pulls in another dialog). Development only: `@axe-core/playwright`, `@vite-pwa/assets-generator`. No Motion, no Vaul, no cmdk |

---

## 7. Decisions for the owner

U0 records the answers in SPEC.md (v0.30). Answer each with its letter or "as recommended"; the **Decided** column then gets the answer and the date.

| # | Decision | Recommended | Other options | Phases | Decided |
|---|---|---|---|---|---|
| D1 | Phone navigation | **(a)** Tabs Home · Transactions · Inbox · Wealth · More, and a round add button at the trailing end of the tab bar. Wealth = Net worth · Accounts · Investments. More = Budgets, Stats, Month close, Categories, Settings, Backup & export, System status. On the Mac, the grouped sidebar of §5.3 | (b) Four tabs (Home · Transactions · Inbox · More), with Wealth's pages inside More as today. (c) Keep ＋ inside the tab bar (Home · Transactions · ＋ · Inbox · More) | U4 | (a) as recommended, 2026-12-21 |
| D2 | Number format | **(a)** Indian grouping by default for every currency (the International option stays); whole units in totals, budgets and net worth, exact amounts in lists and balances; compact (₹12.3L) only on chart axes and small tiles | (b) Indian grouping for INR only. (c) Paise everywhere | U1 | (a) as recommended, 2026-12-21 |
| D3 | Types on Add | **(a)** Expense · Income · Transfer up front; **More** holds Refund, Buy investment and Sell investment; an expense's page offers **Record refund**; Invest and Redeem also stay on an instrument's page | (b) All six types up front, as today. (c) Selling only from an instrument's page | U7 | (a) as recommended, 2026-12-21 |
| D4 | "Other" sub-category | **(a)** Records the parent category itself, shown as "Food › Other" | (b) A real "Other" sub-category under each category | U7, U15 | (a) as recommended, 2026-12-21 |
| D5 | A sub-category under several categories | **(a)** Separate sub-categories with the same name (allowed today), each shown with its parent in pickers and search ("Fuel · Transport") | (b) One sub-category linked to several parents (a schema change; totals per parent become ambiguous) | U7, U15 | (a) as recommended, 2026-12-21 |
| D6 | Budgets | **(a)** A monthly limit per top-level category, carried forward until changed ("from this month" or "only this month"); entered in any currency and converted once when saved; linear pace, with **Due at once** for fixed bills such as rent; no rollover, no income budgets; the total is the sum of the limits, plus an "Unbudgeted" line | (b) Limits on sub-categories too. (c) Leftovers roll over to the next month. (d) One overall monthly budget | U5, U6 | (a) as recommended, 2026-12-21 |
| D7 | Bank logos | **(a)** Downloaded once from public-domain or CC0 sources (Wikimedia Commons, Simple Icons) or the institution's own site icon, and bundled with the app; a coloured monogram where there's no file; never fetched while the app runs (works offline; no third party learns which banks you use) | (b) Fetched at runtime from a logo service (logo.dev, Brandfetch): an API key, a network dependency and a privacy cost; Brandfetch's free tier forbids storing | U3 | (a) as recommended, 2026-12-21 |
| D8 | Amount entry on the phone | **(a)** An in-app keypad with + − × ÷; on the Mac a text field that also accepts sums | (b) The iPhone's decimal keyboard (no operators; it covers part of the form) | U7 | (a) as recommended, 2026-12-21 |
| D9 | Inbox bulk confirm | **(a)** "Confirm N ready" for complete items without warnings, at most 25 at a time, with one Undo | (b) One at a time only | U8 | (a) as recommended, 2026-12-21 |
| D10 | Message decision log | **(a)** Kept for good; exported only to a file you save on the Mac (`data/`); no hosted service | (b) Keep the last 12 months only | U2 | (a) as recommended, 2026-12-21 |
| D11 | Theme | **(a)** Follow the system, with Light or Dark per device in Settings | (b) System only, as today | U3 | (a) as recommended, 2026-12-21 |
| D12 | Look and accent | **(a)** iOS-style surfaces and the system font; keep the teal accent (today's app icon and theme colour) | (b) A new accent colour | U3 | (a) as recommended, 2026-12-21 |
| D13 | Add and Edit on the Mac | **(a)** A side panel at ≥ 1024 px (the list stays visible), a centred dialog at 640–1023 px, a sheet on phones | (b) Always a centred dialog | U7 | (a) as recommended, 2026-12-21 |
| D14 | Where limits are edited | **(a)** A Budgets page (More; the sidebar), plus **Edit limit** in each category's sheet on Home | (b) The Budgets page only | U5, U6 | (a) as recommended, 2026-12-21 |
| D15 | "This year" in Stats and Investments | **(a)** Both periods offered: YTD (January–December) and FY (April–March); realised P&L shown for the FY | (b) Calendar year only. (c) Financial year only | U12, U13 | (a) as recommended, 2026-12-21 |

---

## 8. Risks

| Risk | Effect | Mitigation |
|---|---|---|
| iOS web-app quirks: the status-bar style is read only at install; a system blur over the top on iOS 27.2; the keyboard overlays the page; a landscape layout bug on 27.3 | Glitches on the owner's iPhone that emulation doesn't show | U4's on-device checklist; re-add the Home Screen icon after meta changes; nothing tappable in the top 70 px; re-check after each iOS update ([01 §1](docs/ux/research/01-shell-native-feel.md#1-the-iphone-home-screen-app-ios-27-standalone)) |
| The new sheet (Base UI's Drawer) misbehaves on iOS | Sheets that jump or don't dismiss | U3 builds it first, in the gallery, and the owner tries it on the iPhone before pages use it; fallback: today's Radix dialog sheet |
| E2E churn: 79 tests find elements by label and role | Phases slow down; tests get weakened | Keep accessible names; update `e2e/helpers.ts` and the specs in the same phase; never delete a test without an equivalent |
| Old and new pages side by side for weeks | An inconsistent look between phases | U3 restyles the shared primitives, so old pages pick up the new look; the daily pages come first |
| Schema changes (`message_events`, category icon and colour, `category_limits`) | Production migrations | Additive only; backup first (R7); with approval (R6) |
| Worker CPU (10 ms; today `/accounts` up to 27 ms, `/summary` up to 19 ms) | Error 1102 if exceeded consistently | Home stops loading balances (U6); new endpoints are SQL aggregates; CPU measured with `wrangler tail` after each deploy; Phase 14's Worker CPU item stays |
| Bundle size (main chunk ≈ 763 kB) | A slow first load on the phone | Parsers out of the main chunk and lazy routes (U4); a size budget checked in U16 |
| Logos: trademarks and licences, in a public repository | A takedown request; a registry revealing the owner's banks | Public-domain or CC0 files and the institutions' own icons only, each listed in `SOURCES.md`; a registry of about 30 common institutions, not only the owner's |
| Private data in docs and screenshots | Real figures committed (R10) | Screenshots and examples come from the E2E database or are made up, never from the owner's local data |
| Recharts on touch | Tooltips that vanish or sit under the finger | A fixed readout instead of floating tooltips; a tap selects through the chart's `onClick`; every chart keeps its table |
| Scope creep | Phases that never finish | Each phase lists what's out; new ideas go to its completion record's follow-ups |

**Left out on purpose** (each can be added later on request): hiding amounts behind an eye toggle; merging categories (locked months make it more than a bulk update); income budgets, rollover and sub-category limits (D6); haptics (iOS 27 allows them only on real switch taps); push notifications and an app badge (Phase 10c); rearranging Home's sections; Sankey, calendar-heatmap and day-of-week charts in Stats; XIRR (Phase 14); searching everything from ⌘K (it jumps to pages and actions and hands text to the Transactions search).

---

# The phases

Each phase follows the template of IMPLEMENTATION_PLAN.md §6, with three extra parts for the agent: **Context** (what exists today and which files), **Research and decisions** (what the research found and which §7 decisions apply) and **Design** (the target on the phone and on the Mac). Wireframes are schematic: they fix content, order and hierarchy, not pixels.

## Phase U0: Decisions and spec

**Status:** 🔍 · **Size:** S · **Depends on:** — · **Feedback:** FB15

### In plain words
You read this plan and answer the decisions in §7, or accept the recommendations. The agent writes your answers into SPEC.md as version 0.30, so every later phase builds on agreed behaviour. Nothing is built in this phase.

### 🙋 Your actions
- **Before:** read §2–§6, then answer each decision in §7 (its letter, or "as recommended").
- **After:** read SPEC v0.30's changelog line and the new sections.

### Scope
**In:** SPEC.md, §7 of this file, pointers in IMPLEMENTATION_PLAN.md and DESIGN.md.
**Out:** any code.

### 🤖 Agent checklist
- [x] U0.1 Walk the owner through §7. Record each answer, with the date, in the **Decided** column.
- [x] U0.2 SPEC.md v0.30 (status line, changelog, one decision-log row per decision):
  - §4: the phone and the Mac get layouts designed for each (FB8).
  - §5: SPEC's feature F9 (Reports and trends) becomes **Stats**; new features **Budgets** (U5) and **Message decision log** (U2), numbered after SPEC's last feature.
  - §6.1: an account's institution decides its logo (bundled files, monogram fallback, D7); each account has its own page (U10).
  - §6.2: each category has an icon and a colour; "Other" at the sub-category level records the parent itself; the same sub-category name may exist under several parents (D4, D5); the quick-add paragraph is replaced by the new Add (D3, D8).
  - §6.3: the currency of a spend is picked on the amount; the conversion rules are unchanged.
  - §6.4: closing a month is a checklist that can be done in any order and is saved as it goes, followed by the month's review (U14).
  - §6.6: Portfolio is renamed **Investments**; the Home investments card and Home's net worth move to the Wealth area (D1).
  - §6.7: each Inbox item is shown as the record it will create; bulk confirm with undo (D9); every decision on a message is recorded and can be exported (D10).
  - §6.9: Reports is renamed **Stats**; drill-down on every chart; a month's change in net worth is explained by its parts (U13). Replace "Home keeps the current month's totals and category bars (Phase 1)".
  - §6.10: the Message dataset export (U2); the time of the last downloaded backup (U15).
  - New §6.11 **Budgets** (D6).
  - New §6.12 **Layout and navigation**: §5 of this plan (the three layouts, tab bar and add button, sidebar, routes, what moved where), the number format (D2), the theme (D11).
  - §8: the new data: decisions on messages (U2), a category's icon and colour (U3), monthly limits (U5).
  - §10: Milestone **F. UX overhaul**, phases U0–U16, pointing to UX_PLAN.md.
- [x] U0.3 IMPLEMENTATION_PLAN.md: the Milestone F rows of the status dashboard; Phase 14's Budgets row reads "moved to UX_PLAN.md U5"; a changelog line. AGENTS.md: UX_PLAN.md and `docs/ux/research/` in its table of documents.
- [x] U0.4 DESIGN.md: a §24 **Layout and navigation (Milestone F)** stub naming the target structure and the component kit to come; "Last updated".
- [x] U0.5 Completion record; status 🔍.

### 🧪 How you verify
1. SPEC.md's changelog has v0.30, listing your decisions.
2. §7 of this file shows each decision with your answer and the date.

### Completion record
- Completed on: 2026-12-21
- Decisions recorded (SPEC sections changed): D1–D15 all (a), as recommended (owner, 2026-12-21), each a row in SPEC §15. SPEC v0.30 changes the header, §4 (one app, two designs), §5 (F9 Stats, F11 Budgets, F12 Message decision log), §6.1 (logos, account cards and pages), §6.2 (category icons and colours, "Other", shared sub-category names, the new Add and Edit), §6.3 (currency chip), §6.4 (checklist then review), §6.6 (Investments, net worth page, YTD and FY), §6.7 (items as their record, Confirm all ready, message decision log), §6.9 (Stats, drill-down, why net worth changed), §6.10 (Message dataset, last backup), new §6.11 Budgets and §6.12 Layout and navigation, §8 (`category_limit`, `message_event`, category icon and colour), §10 (Milestone F), §15, §17. Also: IMPLEMENTATION_PLAN.md (header, a Milestone F dashboard row and milestone row, Phase 14's Budgets row, changelog), AGENTS.md (documents table, U-phase order), DESIGN.md (header, §24 stub).
- Deviations from this plan: IMPLEMENTATION_PLAN.md's dashboard gets one Milestone F row pointing to §1 here, not a row per U-phase, so the status lives in one place. SPEC's message decision log sits in §6.7 (with its export in §6.10) rather than a section of its own; F12 names it in §5.
- Owner verified on:

---

## Phase U1: Indian number format everywhere

**Status:** 🔍 · **Size:** S · **Depends on:** U0 · **Feedback:** FB1 · **Research:** [03 §5](docs/ux/research/03-budgets-home-numbers.md#5-indian-number-format) · **Decisions:** D2

### In plain words
Every amount reads in lakhs and crores (₹12,34,567), chart axes read ₹50K, ₹1.2L, ₹3.4Cr, totals show whole rupees, and long figures never break over two lines. The International option stays in Settings. Dates and times read the same on every page.

### 🙋 Your actions
- **After:** approve the deploy. Production has "International" stored explicitly (the seed wrote it), so open **Settings → Number format → Indian** once; new databases start in Indian. Then run 🧪.

### Context
- `DEFAULT_SETTINGS.digitGrouping = 'international'` (`packages/core/src/schemas.ts`). The seed writes every setting with `INSERT OR IGNORE` (`apps/api/src/db/seed.ts`), so a new default reaches only new databases.
- `formatMoney` (`packages/core/src/money.ts`): `Intl.NumberFormat('en-IN' | 'en-US')`, `.00` stripped, the default `signDisplay` (so "-₹0" can appear).
- `useMoney` / `useUnits` (`apps/web/src/lib/format.ts`) and `routes/settings.tsx` fall back to `'international'` while settings load.
- `compactTick` (`apps/web/src/lib/chart-format.ts`) uses `Intl.NumberFormat('en', { notation: 'compact' })` in every chart (Reports, Portfolio, an instrument's page).
- `routes/system-status.tsx` prints dates with `toLocaleString()`.
- E2E: nine assertions use amounts of ₹1,00,000 or more in international grouping (`01-owner-scenario` lines 18, 29, 44, 64, 77, 134; `10-reports` lines 195, 196, 204); `03-categories-settings` switches to Indian.

### Research and decisions
- Node 24, Safari's engine (macOS 27) and Chrome 159 all give "₹12,34,567.89" for `en-IN`, and the same grouping for AED and USD. Avoid `currencySign: 'accounting'` (it drops Indian grouping) and `compactDisplay: 'long'` (engines disagree). `en-IN`'s own compact notation gives two significant digits ("₹12L"); an own formatter gives one decimal and carries 99,950 up to "₹1L" (03 §5).
- **D2** (recommended): Indian grouping by default for every currency, with the policy below.

### Design
| Where | Format | Example |
|---|---|---|
| Transactions, balances, month-close figures, prices | Exact; paise only when not whole | ₹1,23,456.50 · ₹1,23,456 |
| Totals, budgets, net worth, P&L, summary tiles | Whole units | ₹12,34,568 |
| Chart axes, small tiles | Compact, one decimal | ₹50K · ₹1.2L · ₹3.4Cr |
| Other currencies | The same grouping and policy, with the code | AED 1,23,456.50 |
| Zero | Never "-₹0" | ₹0 |

`formatCompact(minor, currency, grouping)` (core): below 1,000 the plain number; then K, L and Cr with one decimal, carrying 99,950 to ₹1L and 99,95,000 to ₹1Cr; with international grouping, `en-US` compact with one decimal (₹1.2M). Display only: the amount becomes a number just to be formatted (R13).

### Scope
**In:** the default; `formatMoney`'s sign and a `whole` option; `formatCompact` on every chart axis; whole units on today's summary figures (Home's totals and net worth, Reports' tiles, Portfolio's totals and P&L); amounts that never wrap; one date and time formatter; the Settings wording; E2E updates.
**Out:** grouping while an amount is typed (U7); any layout change.

### 🤖 Agent checklist
- [x] U1.1 Core: `DEFAULT_SETTINGS.digitGrouping = 'indian'`; `formatMoney` with `signDisplay: 'negative'` and a `whole` option; `formatCompact`. Unit tests: the sample table of 03 §5, negatives, zero and −0, JPY (no decimals), AED, rounding to whole units.
- [x] U1.2 Web: `useMoney` / `useUnits` and Settings fall back to `DEFAULT_SETTINGS`; `compactTick` replaced by `formatCompact` in every chart; `whole` on the summary figures listed in Scope; amounts `whitespace-nowrap` and `tabular-nums` (Portfolio's P&L stays on one line at 430 px).
- [x] U1.3 One `formatDateTime` helper in the style transaction rows already use; System status uses it.
- [x] U1.4 Settings: the section is named **Number format**, each option with an example (12,34,567.89 · 1,234,567.89); the stale base-currency note ("Until then, totals are shown separately for each currency") removed.
- [x] U1.5 Tests: the nine E2E assertions in Indian grouping (the E2E database starts with the new default); `03-categories-settings` switches to International and back; web helper tests.
- [x] U1.6 DESIGN.md (§4 formatting, §7, a §8 decision row), completion record. 🙋 Deploy: waiting for the owner's approval.

### 🧪 How you verify
1. Settings → Number format → **Indian** → Home and Reports show amounts such as ₹12,34,567; Reports' axes read ₹50K, ₹1.2L, ₹1Cr.
2. Totals and net worth show whole rupees; a ₹1,234.50 transaction still shows its paise.
3. On the iPhone, Portfolio's P&L stays on one line.
4. Switch to **International** → amounts and axes follow (₹1,234,567; ₹1.2M); switch back.
5. System status shows dates in the same style as the rest of the app.

### Completion record
- Completed on: 2026-12-21 (not deployed: waiting for approval)
- What was built (key files):
  - `packages/core/src/money.ts`: `DEFAULT_DIGIT_GROUPING = 'indian'` (used by `DEFAULT_SETTINGS`); `formatMoney` with the `whole` option and `signDisplay: 'negative'` / `'exceptZero'`; `formatCompact` (K, L, Cr; `en-US` compact for International); `formatAxisMoney` and `niceAxisDomain` for chart axes. Tests in `money.test.ts`: the research 03 §5 sample table, carry-up, zero and −0, negatives, whole rounding, AED, JPY, KWD, axis labels and domains.
  - `apps/web/src/lib/format.ts`: `useMoney` / `useUnits` fall back to `DEFAULT_SETTINGS`; `useAxisMoney`. `lib/chart-format.ts`: `compactTick` removed.
  - `routes/reports.tsx`: `useMoneyAxis()` on all 5 money Y-axes (round domain, 5 ticks, width 56). Whole units on the tiles, the selected-period links, Category breakdown, merchants and labels. Chart tooltips, Table views and CSV stay exact.
  - Whole units and `whitespace-nowrap`:
    - `routes/home.tsx`: totals, category totals, group totals, net worth, Investments card;
    - `routes/portfolio.tsx`: total cards, invested, P&L, realized, charges. Holdings rows stay exact and don't wrap.
  - `routes/instrument.tsx`: figures don't wrap.
  - `lib/dates.ts`: `formatDateTime` ("Today, 13:05"), with tests; used by `routes/system-status.tsx`.
  - `routes/settings.tsx`: **Number format**, Indian first, examples ₹12,34,567.89 / ₹1,234,567.89; the stale base-currency note replaced. `routes/more.tsx`: the hint reads "Number format, base currency".
  - Tests:
    - `apps/api/test/summary.test.ts`: the default is `indian`;
    - E2E `01`, `02`, `10`, `12`: amounts in Indian grouping and whole totals;
    - `03`: the Indian default, switch to International and back;
    - `10`: a new test that the Total Cash axis reads ₹0 ₹1L ₹2L ₹3L ₹4L and the tiles have no paise.
- New dependencies: none.
- Deviations from this plan (and SPEC updates):
  - No SPEC change: §6.12 (v0.30) already describes what was built.
  - Only Reports has charts: Portfolio and the instrument page have none, contrary to §Context.
  - 8 E2E assertions changed, not 9 (`10-reports` line 204 is a comment). Also changed: `02-transactions` (Home category total, now whole) and `12-portfolio` (total, now whole).
  - Added `formatAxisMoney` and `niceAxisDomain`. Recharts' own steps (₹95K, ₹2.85L) gave a gridline the label "₹2.9L" once ticks had one decimal. The research's "round steps" needed both.
  - Whole units also on Reports' Category breakdown, merchants and labels: they are totals under the D2 policy.
- Checks (Session C, so far):
  - `pnpm lint`, `pnpm typecheck`, `pnpm format:check` clean.
  - `pnpm test`: core 394, parsers 81, API 211, web 78, sms-sweep 27, import 24.
  - `pnpm build`: the main chunk is 946.61 kB (831.89 kB after Session B): the 69 category icons and Base UI's Autocomplete. U4's lazy routes and U16's size budget (§8) cover it.
  - `pnpm test:e2e` and `pnpm screens`: not run yet.
- Known issues / follow-ups:
  - Session B: ledger rows now carry the account's ··last4, so on a phone a long category and account end in an ellipsis more often (Transactions, Home's Recent). For the owner to judge in Session C's screenshots.
  - Session B: running only specs 18, 19 and 25 makes 25's phone keypad test time out (its account sheet); the full suite, in its usual order, passes. Not caused by U8, but worth knowing.
  - **Pre-existing E2E failure, not from U1:** `18-inbox` "HDFC NEFT twins…" clicks `getByRole('button', { name: 'Groceries', exact: true })`, which now matches two chips: a recent category and the top-level one. It fails the same way on an untouched copy of HEAD (run 2026-12-21), so it depends on the date. The category picker is redesigned in U7. Final run otherwise: 81 passed, 2 skipped after the failure.
  - Production and the local dev database keep the stored `"international"` (seed `INSERT OR IGNORE`): open **Settings → Number format → Indian** once on each.
- Notes for the next phase:
  - Use `money(x, c, { whole: true })` for any new total, budget or tile. Exact amounts in lists.
  - New money charts take their Y-axis props from `useMoneyAxis()` (Reports), or from `useAxisMoney()` with `niceAxisDomain()`.
  - `formatDateTime` is the one date-and-time label.
- Owner verified on:

---

## Phase U2: Message decision log (data for a future model)

**Status:** 🔍 · **Size:** M · **Depends on:** U0 · **Feedback:** FB7 · **Research:** [02 §4](docs/ux/research/02-add-inbox-dataset.md#4-data-for-a-future-local-model) · **Decisions:** D10

### In plain words
From now on the app keeps, for every bank message, **what it proposed** (type, amount, account, category, merchant, date and time, and where in the text each value was found) and **what you did**: confirmed it unchanged, changed some fields and confirmed (which ones), merged it, ignored it (optionally why), or undid that. A transaction made from a message shows the message. Backup & export gains **Message dataset**, one file with all of it, for training a small model on your Mac later. Nothing leaves your devices and no model reads anything now (SPEC v0.23).

### 🙋 Your actions
- **After:** approve the production migration and deploy; run 🧪 with real messages.

### Context
- `raw_messages` keeps each message with `status` (`pending` · `confirmed` · `merged` · `ignored`), `transaction_id` and `decided_at` (DESIGN.md §3). Restore overwrites `status`, so an ignore followed by Undo leaves no trace.
- The proposal exists only in the browser: `buildInbox` (`packages/parsers/src/items.ts`) turns messages into `InboxItem`s, each with a `draft: InboxDraft`, `parsed` (`template`, `institution`, …), `flag`, `why`, `suggestIgnore`, `recordedAs`. Nothing of it reaches the server.
- A confirmed transaction can be edited later, so `transaction_id` alone gives today's record, not what was confirmed.
- Inbox actions: `POST /api/inbox/confirm`, `/merge`, `/ignore`, `/restore` (`apps/api/src/routes/inbox.ts`); the form confirms through `useConfirmInbox` in inbox mode (`apps/web/src/routes/transaction-form.tsx`). "Add as transaction" on an unparsed message confirms with a blank draft.
- The backup reads tables through `GET /api/export/:table` (`EXPORT_TABLES` in `packages/core/src/backup.ts`); Backup & export is `apps/web/src/routes/backup.tsx`.

### Research and decisions
- Keep the raw message unchanged; append one event per decision; derive the current state from the events (02 §4).
- Record **capture spans** now: compiling the templates with the `d` flag gives each named group's start and end (`match.indices.groups`, supported by Safari since 15), so every parse labels its fields in the text for free.
- A model could learn only what the text holds (is it a transaction, direction, amount, currency, original amount and currency, digits, counterparty, time, balance, reference). Account, category and labels depend on the owner's setup and stay rules. Ignored messages are negative examples.
- One-tap confirms are weaker labels than confirms from the form: record which it was.
- D10 (recommended): keep the events for good; export only to a file the owner saves under `data/` on the Mac (R10); no hosted labelling or training service.

### Design
**`message_events`** (append-only; soft delete only; migration `0010_ux_message_events.sql`, additive):

| Column | Type | Notes |
|---|---|---|
| id | text PK | UUIDv7 |
| kind | text | `confirmed` · `merged` · `ignored` · `restored` · `unconfirmed` (CHECK). `unconfirmed` is for U8's bulk Undo; it is in the CHECK now because SQLite can't alter a CHECK later without rebuilding the table |
| message_ids_json | text | The raw message ids of the item (1–90) |
| group_kind | text? | How the parsers grouped them (single, twins, re-sent, own-account transfer, investment pair, FASTag, refund link) |
| template_ids_json | text? | One template id per message, `null` for a message no template read |
| parser_version | text? | `TEMPLATES_VERSION` (below); null when the request came without `event` (an older cached app: the server still logs the decision, SPEC v0.31) |
| proposal_json | text? | The draft, the flag, `why`, `suggestIgnore`, `recordedAs`, the missing fields and, per message, the spans `[{ field, start, end }]`. Null for `restored` and `unconfirmed` |
| result_json | text? | What was saved: the `TransactionCreate` body (confirmed) or `{ transactionId }` (merged). Null otherwise |
| changed_fields_json | text? | The draft fields the owner changed (core computes it from proposal and result) |
| editor_opened | integer (bool) | Confirmed from the form (1) or with one tap on the card (0) |
| ignore_reason | text? | `not_transaction` · `duplicate` · `not_mine` · `other` (U8 adds the menu; U2 sends null) |
| transaction_id | text? FK → transactions | |
| created_at, updated_at, deleted_at | text | |

Indexes: `transaction_id`, `created_at`. Each JSON column is capped by its Zod schema (16 KB).

**`TEMPLATES_VERSION`**: a string constant in `packages/parsers`, plus a unit test that hashes the template list and fails when the templates change without the constant being bumped, so every proposal names the exact template set that made it.

**Source message on a transaction**: `GET /api/transactions/:id` gains `sourceMessages: [{ id, body, sender, channel, receivedAt }]`: the raw messages confirmed into or merged with it. The edit form shows them in a collapsed **From message** section (U7 restyles it).

**Message dataset** (`money-manager-messages-YYYY-MM-DD.jsonl`), built in the browser (R19) from paged `GET /api/export/raw_messages`, `…/message_events` and `…/transactions`: one JSON line per message group:
```json
{ "input": { "messages": [{ "body": "…", "sender": "…", "channel": "shortcut", "receivedAt": "…", "utcOffset": 240 }] },
  "proposal": { "templateIds": ["hdfc-card-spent"], "parserVersion": "…", "draft": { … }, "spans": [[{ "field": "amount", "start": 12, "end": 19 }]] },
  "decision": { "kind": "confirmed", "at": "…", "editorOpened": true, "changedFields": ["categoryId"], "ignoreReason": null },
  "result": { … },
  "current": { … } }
```
`current` is the transaction as it is today (it may have been edited after the decision). A group decided more than once is one line: `decision` is its latest event and `"history": [ … ]` lists the earlier ones, oldest first (SPEC v0.31). Unparsed messages ignored together ("Ignore all") are one line each. Messages decided before U2 have no event: they are exported with `proposal: null`, their status, and the linked transaction as `result` and `current`.

### Scope
**In:** the table, events on every Inbox decision, spans and `TEMPLATES_VERSION`, source messages on a transaction, the dataset export.
**Out:** any model or training (later, local only); the Ignore-reason menu and bulk confirm (U8); a re-styled form (U7).

### 🤖 Agent checklist
- [x] U2.1 Migration `0010_ux_message_events.sql` (drizzle-kit, additive); Drizzle schema; `message_events` in `EXPORT_TABLES` and the backup's table order.
- [x] U2.2 Core: `MessageEventInSchema` (with the size caps), `changedFields(proposal, result)`, `buildMessageDataset(messages, events, transactions)`; unit tests (unchanged confirm, changed category, merge, ignore then restore, a pre-U2 message, a transaction edited after confirm).
- [x] U2.3 Parsers: compile templates with the `d` flag; `Parsed.spans`; `TEMPLATES_VERSION` and its hash test. `pnpm sms:report` on the real history (local only) still reads 1,576 of 1,576 with no overlaps, and takes about as long.
- [x] U2.4 API: confirm, merge, ignore and restore accept an optional `event` and write it in the same D1 batch as the decision (a rule error writes neither); a request without `event` still works (an older cached app). `GET /api/transactions/:id` returns `sourceMessages`. Tests.
- [x] U2.5 Web: the Inbox sends the event for every action (`editorOpened: false`); the form in inbox mode sends it with `editorOpened: true`; "Add as transaction" sends template ids of `null`; the edit form shows **From message**; Backup & export gets **Message dataset**.
- [x] U2.6 E2E: change a pasted message's category in the form and confirm → the transaction shows its message, and the downloaded dataset has the proposal, the result and `changedFields: ["categoryId"]`; ignore and Undo → two events.
- [x] U2.7 DESIGN.md (§3 table and migration, §6 API, §17 export, §22 Inbox), README (the dataset), completion record. 🙋 Backup, production migration and deploy with approval (R6, R7).

### 🧪 How you verify
1. Paste a bank SMS, open it, change its category and confirm → open the transaction: **From message** shows the SMS.
2. Backup & export → **Message dataset** → open the file: that message's line shows the proposed and the chosen category, and `changedFields` lists the category.
3. Ignore a message, then Undo → the file shows both events.

### Completion record
- Completed on: 2026-12-21 (not deployed: waiting for approval of the backup, the production migration and the deploy)
- What was built (key files):
  - SPEC v0.31 (§6.7, §6.10, changelog, decision log): every decision logged even without the app's proposal; one dataset line per message group with history (owner's decisions in the U2 planning session).
  - `apps/api/migrations/0010_ux_message_events.sql` (drizzle-kit, additive) and `messageEvents` in `apps/api/src/db/schema.ts`; `message_events` in `EXPORT_TABLES` after `raw_messages`.
  - `packages/core/src/schemas.ts`: `InboxDraftSchema` (moved from parsers; parsers re-exports the type), `SpanSchema`, `MessageProposalSchema`, `MessageEventInSchema` (16 KB cap per JSON part), `InboxActionSchema`; confirm and merge take `event?`; `SourceMessage`, `TransactionDetail`.
  - `packages/core/src/message-events.ts`: `changedFields`, `tableObjects`, `buildMessageDataset`, `datasetJsonl`. 17 tests in `message-events.test.ts`.
  - `packages/parsers`:
    - `parse.ts`: templates compiled with `sd`; `normalize` (collapsed text plus raw index per character); `Parsed.spans` as raw-body offsets;
    - `items.ts`: `templateIds`, `spans`, `groupKind` on each item;
    - `templates-version.ts`: `TEMPLATES_VERSION = '2026-12-21.1'`;
    - tests: `spans.test.ts`, `templates-version.test.ts` (cyrb53 hash of TEMPLATES and TWINS against a version table), and `items.test.ts` (group kinds).
  - `apps/api/src/routes/inbox.ts`: `eventInsert` in the same batch as confirm (via `createTransaction` extras), merge, ignore and restore. The server computes `changedFields` and stores the validated body as the result. `routes/transactions.ts`: `GET /:id` returns `sourceMessages`. 7 new tests in `apps/api/test/inbox.test.ts`.
  - Web:
    - `lib/inbox.ts`: `itemEvent`, `unparsedEvent`, `undoEvent`, with tests;
    - `data/inbox.ts`: the mutations take `event`;
    - `routes/inbox.tsx`: every action sends its event, including the Undo;
    - `routes/transaction-form.tsx`: the inbox form sends `editorOpened: true`; **From message** on the edit form;
    - `data/export.ts`: `fetchTable` and `fetchMessageDataset`;
    - `routes/backup.tsx`: **Message dataset**;
    - `lib/download.ts`: `JSONL_TYPE`.
  - E2E `e2e/19-message-log.spec.ts`: the form changes the category and confirms; the transaction shows its message; the dataset has the proposal, the result and `changedFields: ["categoryId"]`. A separate test covers Ignore and Undo: one line, with `restored` as the decision and `ignored` in its history.
- New dependencies: none.
- Deviations from this plan (and SPEC updates):
  - `parser_version` is nullable, and the server logs a decision even when the request has no `event` (proposal null). SPEC v0.31, owner's choice.
  - Dataset lines: one per message group (events joined by shared messages). `decision` is the latest event and `history` holds the earlier ones. "Ignore all" on unparsed messages gives one line per message. `current` is set only when the decision is confirmed or merged. SPEC v0.31, owner's choice.
  - The app sends only the proposal; the server computes `changedFields` and the result, rather than taking them from the client.
  - `group_kind` adds `unparsed` (Other messages) to the plan's list and is not a CHECK, so the list can grow.
  - Spans are offsets into the raw body, mapped back from the collapsed text the templates run on.
  - The version test uses a plain-TS hash (cyrb53), since the parsers package has no Node types.
  - DESIGN §17's backup table order was stale (it lacked `raw_messages` and `month_prices`) and is now current.
- Checks:
  - `pnpm lint` and `pnpm typecheck` clean. `pnpm test`: core 339, parsers 80, API 206, web 42, sms-sweep 27, import 24, all passing.
  - `pnpm test:e2e`: 82 passed. In an earlier run, the date-dependent `18-inbox` failure (below) failed and skipped the 2 tests after it.
  - `pnpm sms:report` on the real history: 1,576 of 1,576 parsed, 0 overlaps. Output identical to HEAD's parser, same run time (≈0.53 s).
  - Screens checked at 430 × 932 and 1440 × 900, light and dark: the edit form with **From message** open, and Backup & export.
- Known issues / follow-ups:
  - The `18-inbox` "HDFC NEFT twins…" failure that predates U2 is flaky: two "Groceries" chips depending on recent categories (U1 record). The new spec clicks `.last()` to avoid it; U7 redesigns the picker.
  - Run `pnpm db:migrate:local` on any other local database. The dev database already has 0010 (8 accounts, 1,559 transactions and 4 messages before and after, same amount total).
- Notes for the next phase:
  - U8 builds on `itemEvent(item)` for each card action. The Ignore-reason menu sets `event.ignoreReason`. Bulk Undo uses kind `unconfirmed`, which is already in the CHECK but has no endpoint yet.
  - U7 restyles `FromMessage` in `routes/transaction-form.tsx`. `useTransaction` returns `TransactionDetail`, and `sourceMessages` is optional in cached data.
  - Changing TEMPLATES or TWINS needs a new `TEMPLATES_VERSION` and its hash in `test/templates-version.test.ts`.
- Owner verified on:

---

## Phase U3: Design foundation: tokens, components, category icons, bank logos

**Status:** 🟨 · **Size:** L · **Depends on:** U1 · **Feedback:** FB8, FB9 (logos) · **Research:** [01 §5–7](docs/ux/research/01-shell-native-feel.md#5-libraries-keep-the-set-small), [04 §1](docs/ux/research/04-accounts-networth-investments.md#1-institution-logos) · **Decisions:** D7, D11, D12

### In plain words
The building blocks every redesigned page will use: colours, type sizes and spacing for light and dark; a set of components (sheets you can drag down, grouped lists, segmented controls, chips, amounts, budget bars, empty states); an icon and a colour for every category; and each account's bank logo. Pages keep their layout for now but pick up the new look through the shared parts, and transaction and account rows start showing icons and logos. A Theme choice appears in Settings.

### 🙋 Your actions
- **Before:** answer D7, D11 and D12.
- **During:** approve the list of institutions and the logo file proposed for each (U3.6); try the new sheet on your iPhone (U3.4) before pages use it.
- **After:** approve the production migration and the deploy; run 🧪.

### Context
- Tokens: `apps/web/src/index.css` (Tailwind 4 `@theme`, OKLCH, shadcn-style background/foreground pairs, teal accent). Components: `components/ui/` (`button`, `confirm`, `dialog`, `input`, `misc` with `Card`, `Skeleton`, `Badge`, `sonner`) on `radix-ui`. On phones `Dialog` is a bottom sheet without drag or detents.
- `categories` has no icon or colour (`id, name, parent_id, kind, is_system, archived_at, sort_order`); starter categories have fixed seed ids (`0194f000-0000-7000-8000-…`).
- Accounts have a free-text `institution` (nullable, ≤ 60 characters; `AccountCreateSchema` in `packages/core/src/schemas.ts`). The parsers name banks by key (`BANK_ALIASES` in `packages/parsers/src/match.ts`: hdfc, hdfcmf, axis, axismf, sbi, pnb, mashreq, dcb, indiapost, fastag).
- No component gallery; no screenshot set; no accessibility checks in the E2E suite.

### Research and decisions
- Base UI's Drawer (behind shadcn's Drawer since July 2026) gives snap points, swipe to dismiss and a keyboard inset; Vaul is unmaintained; no animation library is needed, as swipe rows can use CSS scroll-snap (01 §5).
- Apple's system green fails AA as text on white: a darker green for income text (01 §6).
- Logos: files from public-domain or CC0 sources, or the institution's own site icon, bundled; a monogram otherwise; a registry with `resolveInstitution(text)`; never fetched at runtime (04 §1, **D7**).
- A development-only gallery route (`*.gallery.tsx`) gives screenshots and axe checks a target (01 §7).
- **D11** (recommended): System, Light or Dark per device. **D12** (recommended): keep the teal accent.

### Design
- **Tokens** (`index.css`): the colours of §6 (`--income`, `--income-strong`, `--transfer`, `--warning`, `--over`, `--cat-1…12`, six wealth-class colours), each with a dark value; type sizes for touch and pointer; radii; spacing; elevation; motion durations.
- **Theme:** a per-device preference (System · Light · Dark) in `data/local-prefs.ts`, applied by a small inline script in `index.html` before the first paint (no flash); a **Theme** section in Settings.
- **Components** (`components/ui/`, each with a gallery file):

| Component | What it does |
|---|---|
| `Sheet` | Bottom sheet on Base UI's Drawer: medium and large detents, grabber, drag to dismiss, close button, Back closes it (a history entry), keyboard inset, asks before discarding unsaved changes |
| `ResponsivePanel` | One API: a sheet on phones, a centred dialog at 640–1023 px, a side panel at ≥ 1024 px |
| `GroupedList`, `Row` | iOS-style inset groups; a row with icon tile, title, detail, trailing value and chevron; ≥ 44 px with touch |
| `SegmentedControl` | 2–5 options, keyboard accessible |
| `Chip`, `FilterChip`, `ChipScroller` | Choice and filter chips (a set filter shows ✕); a row of chips scrolls sideways |
| `Money` | An amount: sign and colour by R22, its currency, exact / whole / compact (U1), never wraps |
| `MoneyInput`, `CurrencySheet` | A text amount with grouping on blur and a currency chip; the sheet lists the account's currency, recent ones, the common list (`COMMON_CURRENCIES`) and search by code |
| `BudgetBar` | A bar filled to spent ÷ limit, a tick at the expected point, a status word |
| `CategoryIcon` | The category's icon on its colour tile (24, 32, 40 px) |
| `InstitutionLogo` | The logo on a white rounded tile with a hairline border (both themes); a monogram fallback; type icons for cash, lent and other assets; a small badge marking a card |
| `StatTile` | A figure with its change against a reference ("+₹4,200 vs Nov") |
| `SwipeRow` | Swipe-to-reveal actions with CSS scroll-snap; the same actions also as buttons |
| `EmptyState`, `Skeleton…`, `Disclosure` | One sentence and one action; skeletons shaped like rows and cards; a collapsible section whose summary lists what's inside |

- **Category icons and colours:** migration `0011_ux_category_style.sql` (the next free number) adds nullable `icon` and `color` to `categories`. `icon` is a key from a curated list of about 60 lucide icons, `color` one of `c1…c12`, both validated by Zod. Starter categories get fixed values in the seed; a category without them gets one from `suggestCategoryStyle(name)` (core, by keyword: "food" → utensils, "fuel" → fuel pump, …) at read time, until the owner picks. The category dialog gets an icon grid and colour swatches.
- **Institution registry** (`packages/core/src/institutions.ts`): about 30 entries (Indian and UAE banks, card issuers, brokers, fund houses, wallets): `{ key, name, aliases, domains (old and .bank.in), kind, color, logo?, monogram }`. `resolveInstitution(text)` normalises (lowercase; no punctuation; without bank, ltd, limited, the), tries aliases, then tokens, else null. Logo files in `apps/web/src/assets/institutions/` (SVG where possible, optimised), with `SOURCES.md` giving each file's source URL, licence and download date. The account form's Institution becomes a picker over the registry with an "Other…" free-text entry; the value stays text, so there's no data migration.
- **Gallery:** `/dev/gallery`, development builds only (`import.meta.glob('/src/components/**/*.gallery.tsx')`).
- **Screenshots and accessibility:** `pnpm screens` (its own Playwright config, against the E2E database) writes `test-results/screens/<phone|desktop>-<light|dark>/<page>.png` for every route and the gallery, at 430 × 932 and 1440 × 900; on each page an axe check (`@axe-core/playwright`, WCAG 2.2 AA tags) fails on serious or critical issues.

### Scope
**In:** tokens and theme; the components; the shared primitives restyled; category icons and colours (data, seed, picker); the registry and logos; icons and logos in today's transaction rows, account lists and account selects; the gallery; screenshots and axe.
**Out:** page layouts (U4 onwards); the Categories page redesign (U15); account cards (U10).

### 🤖 Agent checklist
- [x] U3.1 Tokens and theme in `index.css`; the theme preference, the no-flash script and the Theme section in Settings.
- [x] U3.2 Restyle `Card`, `Button`, `Badge`, `Input`, `Dialog`, `Skeleton` and the toasts to the tokens without changing page layouts; every page still renders (screenshots).
- [x] U3.3 The components above, each with a gallery file; unit tests for any logic in them.
- [ ] U3.4 `Sheet` on Base UI's Drawer (`@base-ui/react`, listed in the completion record) and `ResponsivePanel`; every phone dialog becomes a `Sheet`. 🙋 The owner tries it on the iPhone (drag, detents, keyboard, Back) before U4. *(Built in Session B; the 🙋 trial is open, after Session C's deploy.)*
- [x] U3.5 Category style: migration, Drizzle schema, Zod (`icon`, `color` on create and update), seed values, `suggestCategoryStyle` with tests, `CategoryIcon`, the pickers in the category dialog; the backup carries the new columns.
- [x] U3.6 The registry and `resolveInstitution` with tests (every `BANK_ALIASES` key resolves; `.bank.in` domains; "HDFC Bank Ltd" → hdfc; an unknown name → null). 🙋 The agent proposes the institutions and, for each, the file, its source and licence; the owner approves before files are added. `InstitutionLogo`; the account form's picker. *(Built in Session C without logo files: the owner will provide the images at the end of Milestone F (2026-12-21); monograms until then; `assets/institutions/SOURCES.md` says how to add one. Files added 2026-12-23, SPEC v0.52.)*
- [x] U3.7 Today's transaction rows lead with the category icon (transfers keep theirs); account lists and selects show the logo. *(Lists only, as the owner chose: native selects can't show images; U7's account sheet and U10's cards bring logos to pickers.)*
- [x] U3.8 The gallery route.
- [x] U3.9 `pnpm screens` with the axe check; the agent reviews the screenshots.
- [ ] U3.10 DESIGN.md new §24 (tokens, components, registry, logos and their sources, gallery, screens), §3 categories, §10 dependencies; README (`pnpm screens`); completion record; 🙋 backup, production migration and deploy with approval (R6, R7).

### 🧪 How you verify
1. Transactions: each row starts with its category's icon in its colour. Change Food's icon in Categories → the rows follow.
2. Accounts: each account shows its bank's logo (a coloured monogram where there's none). Edit an account → pick its institution from the list.
3. Settings → Theme → Dark, Light, System: the whole app follows, with no white flash on reload.
4. On the iPhone, open any dialog (e.g. Add account): it's a sheet with a grabber; dragging it down closes it, and so does Back.
5. Skim every page on both devices: nothing broken, one consistent look.

### Completion record
- Progress (2026-12-21), in three sessions as the owner chose:
  - **Session A** (done): U3.1, U3.2, U3.8, U3.9.
  - **Session B** (done): U3.3, U3.4 (its 🙋 iPhone trial waits for the deploy).
  - **Session C** (in progress): U3.5–U3.7 built; U3.10 docs written; E2E, `pnpm screens` and the 🙋 production deploy still to run.
- Completed on:
- What was built (key files), so far:
  - `index.css`: tokens with light and dark values and the `dark:` variant on `data-theme`. Dark values sit on `:root[data-theme='dark']`, replacing the old media query.
  - `lib/theme.ts` (`resolveTheme`, `initTheme`, `useTheme`, tested); `data/local-prefs.ts` (`THEME_KEY`, `getThemePref`, `setThemePref`); the no-flash script in `index.html`; the Theme section in Settings.
  - `lib/use-media-query.ts` (`useMediaQuery`, `DESKTOP_QUERY`). Toasts are at the top on the phone and bottom right at ≥ 1024 px, and follow the theme.
  - Restyled primitives with the same exports: `button`, `input`, `misc` (Card, Skeleton, Badge), `confirm`, `dialog`.
  - `dev/gallery.tsx` and `dev/case.tsx`; the dev-only route in `router.tsx` (absent from `pnpm build`); `components/ui/tokens.gallery.tsx`, `primitives.gallery.tsx`.
  - `playwright.screens.config.ts`, `e2e/screens/` (`seed.setup.ts`, `pages.ts`, `pages.spec.ts`); `pnpm screens`. `playwright.config.ts` ignores `e2e/screens`.
  - E2E `e2e/20-design-foundation.spec.ts` (theme).
  - Session B, panels:
    - `components/ui/responsive-panel.tsx` (`ResponsivePanel` and its parts): a sheet on Base UI's Drawer below 640 px or 500 px high (grabber, drag to close, `detents` `fit` or `medium-large`, keyboard inset through `VirtualKeyboardProvider`), a centred Base UI Dialog from 640 px, and with `desktop="side"` a 440 px right panel from 1024 px. `dirty` asks "Discard changes?" before any close the user starts.
    - `lib/use-back-to-close.ts`: Back closes any panel (a same-URL history entry carrying the router's state; tested).
    - `lib/panel-mode.ts` (`panelModeFor`, tested; `usePanelMode`); `components/ui/overlay.ts` (shared backdrop and close button).
    - `ui/dialog.tsx` re-exports the panel under the old names, so the call sites are unchanged. `ui/confirm.tsx` moves to Base UI's AlertDialog, above panels (`z-[60]`).
    - `lib/use-dirty.ts`; `dirty` wired into the account, update-value, category, add-category, unlock-month, instrument, folio, price and trade dialogs. Closing Add account or Unlock month without saving clears what was typed.
    - `index.css`: `body { position: relative }` and `#root { isolation: isolate }` (Base UI's setup for iOS 26+ and portals).
  - Session B, components, each with a `*.gallery.tsx`:
    - `ui/grouped-list.tsx` (`GroupedList`, `Row`, `rowItemClass`), `ui/segmented-control.tsx` (now Settings → Theme), `ui/chip.tsx` (`Chip`, `FilterChip`, `ChipScroller`), `ui/disclosure.tsx`;
    - `money.tsx` (`Money`), `money-input.tsx` (`MoneyInput`), `currency-sheet.tsx` (`CurrencySheet`), `budget-bar.tsx` (`BudgetBar`), `stat-tile.tsx` (`StatTile`), `swipe-row.tsx` (`SwipeRow`);
    - `states.tsx`: `RowSkeleton`, `CardSkeleton`, `LoadingList` built from them, `EmptyState` restyled (same props).
  - Session B, logic in `lib/` with tests: `money-input.ts` (grouping on blur), `money-display.ts` (`isLongMoney`), `budget-bar.ts` (`barGeometry`), `currency-search.ts`. `data/local-prefs.ts`: `getRecentCurrencies`, `pushRecentCurrency` (`mm.recentCurrencies`). `lib/format.ts`: `useCompactMoney`, `useGrouping` exported.
  - Session B, tests: E2E in `e2e/20-design-foundation.spec.ts` (Theme by arrow keys; on the phone a sheet that Back closes; Keep editing and Discard by Escape and by Back; a confirm inside a sheet; the desktop's centred dialog; Back after adding an instrument). `pnpm screens` also opens each panel over the gallery and the currency sheet (`?only=panels&open=…`).
  - Session C, category style (SPEC v0.32):
    - core `category-style.ts` (`CATEGORY_ICONS`: 69 lucide names; `CATEGORY_COLORS`; `suggestCategoryStyle`; `categoryStyle`), starter icons and colours in `categories.ts`, `icon`/`color` in the category schemas, `validate.ts` refuses a colour on a sub-category;
    - migration `0011_ux_category_style.sql`; `seed.ts` also fills starter rows that have no style (never overwriting a pick); `routes/categories.ts` writes both;
    - web `components/category-icon.tsx` (`CategoryIcon`), `lib/category-icons.ts`, `components/category-style-picker.tsx`; the Categories page shows icons, its dialogs have the Icon grid and (top-level only) Colour swatches; **Save** replaces **Save name** (toast "Saved").
  - Session C, institutions: core `institutions.ts` (`INSTITUTIONS`, 37 entries; `normalizeInstitution`, `resolveInstitution`, `institutionForAccount`, `searchInstitutions`); web `lib/institution-logo.ts` (`accountLogo`, `institutionLogo`, `initials`), `components/institution-logo.tsx` (`InstitutionLogo`), `components/institution-input.tsx` (`InstitutionInput`, Base UI Autocomplete) in the account form; `assets/institutions/SOURCES.md`.
  - Session C, rows: `transaction-row.tsx` leads with the category icon (transfers, investments, redemptions keep a type icon); the Accounts page and Home's account list lead with the logo.
  - Session C, galleries: `category-icon.gallery.tsx`, `institution-logo.gallery.tsx`, both added to `pnpm screens`.
  - Session C, tests: core `category-style.test.ts`, `institutions.test.ts`, new cases in `validate.test.ts`; parsers `test/institutions.test.ts` (every `BANK_ALIASES` key resolves to its entry); API `categories.test.ts` (styles, validation, seed fill) and the export columns in `reports.test.ts`; web `category-icons.test.ts`, `institution-logo.test.ts`; E2E `e2e/21-category-style-logos.spec.ts`; `e2e/03` uses **Save**.
- New dependencies: `@axe-core/playwright` (root, dev); `@base-ui/react` 1.10.0 (web; Drawer, Dialog, AlertDialog, Menu; Autocomplete from Session C). Session C adds none.
- Deviations from this plan (and SPEC updates), so far:
  - `text-income` is now `text-income-strong` at its ten uses. `--income` is the bright green for bars and dots, as §Design names them.
  - Contrast found by the gallery's axe check:
    - light: warning `#8a4f00`, over `#b3261e` and income text `#006e29`, so each passes on its own 15 % tint;
    - dark: `--destructive` is lighter, so it reads as text on dark cells, and its buttons take dark text.
  - `meta[name=theme-color]` is left to U4, which owns the shell and the status bar. Changing it now would recolour the browser chrome before the shell is redesigned.
  - The Settings Theme control used radio cards until Session B; it is now the `SegmentedControl`.
  - `pnpm screens` writes `<page>.png` (the first screen) and `<page>-full.png`, because fixed bars sit mid-image in a full-page capture.
  - Backup & export's Save buttons are named "Save: <file>" (axe `label-content-name-mismatch`). Their E2E names still match.
  - `e2e/18-inbox` clicks `.last()` Groceries chip, as U2 did in its own spec: the known two-chip failure skipped 2 later tests.
  - Session B, as the owner chose (2026-12-21): today's dialogs stay a centred dialog on the Mac (the side panel is opt-in, `desktop="side"`, for U7 and U10); sheets fit their content (medium and large detents are opt-in, used by `CurrencySheet`); the existing forms pass `dirty`.
  - Session B: the Sheet lives inside `responsive-panel.tsx` (it renders the Drawer in sheet mode) rather than a separate `sheet.tsx`. The Radix fallback was not needed.
  - Session B: `Confirm` moved from Radix to Base UI's AlertDialog. A Radix dialog over a Base UI drawer counts as a press outside it and would close the sheet. `radix-ui` remains only for `Slot` in `button.tsx`.
  - Session B: `BudgetBar` is display only. U5's core `budgetLine` owns pace and status, so Session B has no `budgetStatus` to duplicate it. New token `--warning-fill` (bright amber for bars); `--warning` stays the darker text colour.
  - Session B: to navigate after saving, a dialog navigates with `{ replace: true }` and doesn't close itself; the route change unmounts it (InstrumentDialog). The router navigates asynchronously, so closing first popped the panel's entry before the router replaced it.
  - Session B: `e2e/09-history-import` waits for the unlock dialog to finish closing before clicking Lock month (a panel stays in the DOM for its ≈ 250 ms exit; "Lock month" also matched the closing dialog's "Unlock month").
  - Session B: selected chips are solid teal (axe colour contrast: teal text on a teal tint failed in light).
  - Session C, as the owner chose (2026-12-21): a category's colour is set on the top-level category and shared by its sub-categories (SPEC v0.32); native account selects stay text-only; no logo files yet (monograms), the owner provides the images later.
  - Logo files (2026-12-23, SPEC v0.52): the owner provided 13 images (2048 px, 28 MB). The originals are in the git-ignored `data/logos/`; `scripts/optimize-logos.mjs` writes the 128 px copies the app bundles (103 kB; new dev dependency `sharp`, already installed through the PWA assets generator). PPFAS is cropped to its emblem. Fund houses and SBI Card use their parent bank's file. Also added, as the owner chose: logos on fund holdings and the Kite check. `check-bundle.mjs` fails on an image over 20 kB. The owner accepted that the committed set hints at the institutions used. Checks: format, typecheck and lint clean; core 599, parsers 88, API 257, web 330, import 24, sms-sweep 27; main chunk 310.64 kB gzip (+0.3), precache 2,051 kB; E2E 246 passed; screens 649 passed, axe clean, looked at; with the network off, all 13 logos load from the service worker (`vite preview`).
  - Session C: the registry has no `logo` field; the web app knows which files exist from the folder. `resolveInstitution` keeps "bank" for word matches and makes it optional only for an exact match, so short common words need it ("Yes Bank Savings" → yes; "Yes I lent" → none). Keys match only exactly. Only the `.bank.in` domains the research confirmed are listed.
  - Session C: the category dialog has no "back to suggested" choice; the API accepts `null` for it, which a later phase can offer.
  - Session C: production already seeded starter rows get their style from `pnpm db:seed:remote` (the seed's fill-where-empty `UPDATE`), not from the migration, which stays schema-only.
  - Session C: the local seed added "Value change" (SPEC v0.21), missing from the local database (51 → 52 categories).
- Checks (Session B, final):
  - `pnpm lint`, `pnpm typecheck`, `pnpm format:check` clean.
  - `pnpm test`: core 394, parsers 81, API 211, web 112, sms-sweep 27, import 24.
  - `pnpm test:e2e`: 108 passed (the whole suite in order, first run).
  - `pnpm screens`: 169 passed (28 pages × 6 projects + seed), axe included. Images reviewed in light and dark: the large titles and the bar with Back and actions on the phone, More, Investments, the tablet rail with Wealth's segments, the desktop sidebar with **Go to… ⌘K**, the palette (desktop dialog) and the keys list (phone sheet).
  - `pnpm build`: no splash image in the service worker's precache (`dist/sw.js`); the palette in its own chunk.
  - Transitions checked in Chrome at 390 × 844 with a throwaway probe of the running animations: push → `page-out-to-start` / `page-in-from-end`, Back → `page-out-to-end` / `page-in-from-start`, a tab switch → none.
- Checks (Session B): `pnpm format:check`, `typecheck`, `lint` clean; `pnpm test` all green (core 452, parsers 88, sms-sweep 27, API 234, import 24, web 165); `pnpm build` (main chunk 987.37 kB, gzip 313.64: +9.7 kB for the form's Inbox footer, merge sheet and actions); `pnpm test:e2e` 134 passed; `pnpm screens` for `gallery-inbox-cards`, `gallery-swipe-row`, `inbox` and `transactions` axe-clean, looked at on the phone, light and dark.
- Checks (Session B): `pnpm format:check`, `typecheck`, `lint` clean; `pnpm test` all green (core 533, parsers 88, sms-sweep 27, API 249, import 24, web 267); `pnpm build` (main chunk 1,041.64 kB, gzip 329.69; Stats 72.1 kB stays lazy; Recharts, `components/stats` and `@mm/parsers` not in main); `pnpm test:e2e` 192 passed (full suite); `pnpm screens` for `stats`, `stats-rate`, `stats-month`, `stats-custom`, `stats-filters`, `gallery-stats` (36 shots, axe-clean; looked at phone and desktop in light and dark: the six segments fit at 430 px, the pane beside the cards at 1440, the sheet on the phone).
- Checks (Session A):
  - `pnpm lint`, `pnpm typecheck`, `pnpm format:check` clean.
  - `pnpm test`: core 339, parsers 80, API 206, web 44, sms-sweep 27, import 24.
  - `pnpm test:e2e`: 83 passed.
  - `pnpm screens`: 69 passed (17 pages × 4 projects + seed). Images reviewed.
- Checks (Session B):
  - `pnpm lint`, `pnpm typecheck`, `pnpm format:check` clean.
  - `pnpm test`: core 339, parsers 80, API 206, web 70, sms-sweep 27, import 24.
  - `pnpm test:e2e`: 89 passed.
  - `pnpm screens`: 93 passed (23 pages × 4 projects + seed). Images reviewed.
  - `pnpm build`: the gallery is absent from `dist`; the main chunk is 831.89 kB (774.81 kB after Session A; Base UI adds ≈ 57 kB). U4 moves the parsers out and makes routes lazy; U16 checks a size budget (§8).
- Known issues / follow-ups:
  - The Drawer has only been tried in Chrome's touch emulation. The iPhone trial (drag, detents, keyboard, Back in the installed app) follows Session C's deploy.
  - `pnpm screens` allows one known axe issue, listed in `KNOWN` in `e2e/screens/pages.spec.ts`: Edit on the phone (`target-size`), where the sticky Save bar overlaps the Account select. U7 removes it.
- Notes for the next phase:
- Owner verified on:

---

## Phase U4: App shell and navigation

**Status:** 🔍 · **Size:** M · **Depends on:** U3 · **Feedback:** FB8, FB10 and FB12 (the renames), FB15 · **Research:** [01 §1–4](docs/ux/research/01-shell-native-feel.md) · **Decisions:** D1

### In plain words
The frame of the app changes. On the iPhone: a floating tab bar with Home, Transactions, Inbox, Wealth and More, a round + button beside it, large titles that shrink as you scroll, the app drawn under the status bar like a native one, and smooth slides between pages. On the Mac: a sidebar grouped into Wealth, Planning and Setup, a New button, keyboard shortcuts and ⌘K to jump anywhere. Portfolio becomes **Investments** and Reports becomes **Stats** (old links still work). Account balances, net worth and the investments summary move from Home to the new **Net worth** page in Wealth (redesigned in U11), so from now on Home is about spending.

### 🙋 Your actions
- **Before:** answer D1.
- **After:** approve the deploy. On the iPhone, **delete the app's Home Screen icon and add it again** from Safari (iOS reads the status-bar style only at install). Run 🧪 on both devices.

### Context
- `components/app-shell.tsx`: the phone tab bar (Home, Transactions, ＋ Add, Inbox, More) and the desktop sidebar, both `navigation` named "Main"; the Inbox badge from `useInboxCount` (`data/inbox.ts`), which imports `@mm/parsers` and so puts the parsers in the main chunk (≈ 763 kB; a Phase 9b known issue).
- `components/page-header.tsx`: `PageHeader` (title, back, actions) and `SyncIndicator` ("Updated just now", refresh).
- `router.tsx`: `/reports`, `/portfolio`, `/portfolio/kite` and `/portfolio/:id` are lazy; everything else is in the main chunk.
- `routes/more.tsx`: Accounts, Portfolio, Reports, Month close, Categories, Settings, Backup & export, System status.
- `routes/home.tsx`: `NetWorthCard` (`useAccounts` + `usePortfolio`), the balances by account type, `PortfolioCard` ("Investments").
- `apps/web/index.html`: `viewport-fit=cover`, status bar `default`, `theme_color` `#0f766e`.
- E2E: `04-phone` (tab bar, More, Add from the tab bar), `15-net-worth` and `16-month-prices` (Home's net worth), `10`–`14` and `16` (Reports and Portfolio by name and URL).

### Research and decisions
- iOS web apps: `black-translucent` is the only way to draw under the status bar and is read at install; the document should be the scroller (tap-to-top, bounce); safe-area padding; `:active` needs a `touchstart` listener; inputs ≥ 16 px; hide the bars while the keyboard is open; React 19.3's `<ViewTransition>` for push and pop, skipped on the iOS back swipe (01 §1).
- Tab bars are for navigation, not actions; none of the finance apps studied puts "add" in the tab bar; a detached round button at the trailing end echoes iOS 26 (01 §2–3).
- Desktop finance apps: a grouped sidebar, ⌘K, single-key shortcuts (01 §3).
- **D1** (recommended): (a), as drawn in §5.

### Design
§5.1–§5.5. Details:
- **Tab bar:** a translucent pill (≈ 85 % opaque, blurred) holding five links in `navigation` "Main"; the Inbox badge counts items and hides at 0. The add button ("Add transaction", 56 px) opens `/add` (today's page; a sheet from U7). Both hide while a sheet or the keyboard is open (`visualViewport`). Tapping the current tab scrolls it to the top, or back to its root.
- **Scroll memory:** each tab keeps its scroll position and last sub-page (React Router's scroll restoration, keyed per tab).
- **Large-title header** (`LargeTitleHeader`, replacing `PageHeader`): a 34 pt title in the page that collapses into a 17 pt title in a translucent bar on scroll (`animation-timeline: scroll()`, with an IntersectionObserver fallback); at most two actions, trailing.
- **Under the status bar:** `black-translucent`, safe-area padding, `theme-color` per colour scheme, light and dark splash images from `@vite-pwa/assets-generator`, the touch styles of 01 §1.
- **Transitions:** `<ViewTransition>` around the outlet: a slide on push and pop on phones, a fade on the desktop, nothing with reduced motion.
- **Desktop:** the sidebar of §5.3; **New** (and `N`) opens Add; **⌘K** opens a palette (Base UI Autocomplete in a dialog) of pages and actions: Add expense / income / transfer, Paste SMS, Close last month, Update prices, Check with Kite, Download backup, Refresh data, and "Search transactions for '…'" (`/transactions?q=…`); `?` lists the keys.
- **Tablet (640–1023 px):** an icon rail with the five destinations and the add button.
- **More:** a `GroupedList` as in §5.2, with live details (the month ready to close, the worst job state).
- **Wealth:** `SegmentedControl` Net worth · Accounts · Investments at the top of those pages on phones and tablets.
- **Net worth page** (`/net-worth`, lazy): Home's net-worth card, balances by type and Investments card, moved as they are.
- **Renames:** Portfolio → Investments, Reports → Stats (titles, links, More, sidebar), with the redirects of §5.4.
- **Sync state:** `SyncIndicator` leaves the headers; a quiet banner appears only when offline or when a refresh failed (with Retry); **Refresh** sits in More and ⌘K.
- **Smaller first load:** `useInboxCount` loads `@mm/parsers` with a dynamic import after the first render; Net worth, Investments, Stats, Month close, Backup, Settings, Categories and System status become lazy routes.

### Scope
**In:** everything above.
**Out:** page redesigns (U6 onwards); the Add sheet (U7); notifications and a badge on the Home Screen icon (Phase 10c).

### 🤖 Agent checklist
- [x] U4.1 `useLayout()` (width, height and pointer; `matchMedia` with `useSyncExternalStore`) and the three layouts of §5.1.
- [x] U4.2 Phone: tab bar, add button, badge, hiding under sheets and the keyboard, re-tap behaviour, scroll memory per tab.
- [x] U4.3 `LargeTitleHeader` everywhere `PageHeader` was (same props), back buttons where pages have them today.
- [x] U4.4 `index.html` and the manifest: status bar, `theme-color` per scheme, splash images (`@vite-pwa/assets-generator`, dev dependency); touch styles in `index.css`.
- [x] U4.5 View transitions, reduced motion respected.
- [x] U4.6 Desktop sidebar, tablet rail, `N`, the ⌘K palette, `?`.
- [x] U4.7 Routes: `/net-worth` with the moved cards; `/stats` and `/investments…` with redirects from the old paths (query strings kept); More as a grouped list; Wealth's segmented control.
- [x] U4.8 The sync banner and Refresh; `SyncIndicator` out of the headers.
- [x] U4.9 Parsers out of the main chunk; lazy routes; chunk sizes before and after in the completion record.
- [x] U4.10 Tests: `04-phone` (five tabs, the add button, Wealth's segments, More's groups), `15-net-worth` and `16-month-prices` (net worth on its page), every spec using Reports or Portfolio by name or URL; new E2E: the redirects, `N` and ⌘K on the desktop, scroll memory between tabs.
- [x] U4.11 Screenshots reviewed; an on-device checklist for the owner in the completion record (status bar, safe areas, keyboard, rotation, a dark-mode cold start); DESIGN.md §7 (shell, routes) and §24; completion record; 🙋 deploy with approval (asked; not deployed).

### 🧪 How you verify
1. iPhone, after re-adding the Home Screen icon: the app runs under the status bar with nothing hidden behind it; five tabs and a round + at the bottom right.
2. Scroll Transactions, switch to Home and back → Transactions is where you left it; tap Transactions again → it scrolls to the top.
3. Wealth → Net worth shows the net worth and account balances that used to be on Home; Accounts and Investments are one tap away.
4. More → Stats opens what used to be Reports; an old link to `/reports` or `/portfolio` still opens the right page.
5. Mac: the grouped sidebar; press **N** → Add opens; **⌘K** → type "stats" → Enter opens Stats; type "swiggy" → "Search transactions" lists them.
6. Airplane mode → a small "Offline" banner; back online → it goes.

### Completion record
- Built in two sessions as the owner chose (2026-12-21):
  - **Session A:** U4.1, U4.2, U4.7, U4.8, U4.9, and U4.10's updates for them.
  - **Session B:** U4.3 (large titles), U4.4 (status bar, splash, touch styles), U4.5 (view transitions), U4.6 (tablet rail, `N`, ⌘K, `?`), the rest of U4.10, U4.11.
- Completed on: 2026-12-21 (🔍, waiting for the owner's verification and the deploy).
- What was built (key files):
  - `lib/layout.ts` (`layoutFor`, `useLayout`; tested): phone below 640 px wide or 500 px high, tablet 640–1023 px, desktop from 1024 px, from the panel thresholds in `lib/panel-mode.ts`.
  - `lib/nav.ts` (tested): `TABS`, `SIDEBAR_GROUPS`, `tabFor`, `retapTarget`, `scrollKey`, `redirectTarget`, and the last page per tab (`rememberPath`, `tabHref`).
  - `components/app-shell.tsx`: one `navigation` "Main" per layout; `<ScrollRestoration getKey={scrollKey}>`; `SyncBanner` above the page.
  - `components/tab-bar.tsx` (the floating bar and the round **Add transaction** button), `components/sidebar.tsx` (**New transaction** and the groups), `components/inbox-badge.tsx`, `lib/use-retap.ts`.
  - `lib/overlay-open.ts` (`useCountOpenPanel`, called by `ResponsivePanel`; `useAnyPanelOpen`) and `lib/keyboard-open.ts` (`useKeyboardOpen`, from `visualViewport`): the bars step aside under a panel or the keyboard.
  - Routes: `routes/net-worth.tsx` (Home's net worth, investments and balances cards, moved); `routes/reports.tsx` → `routes/stats.tsx` (`StatsPage`); `routes/portfolio.tsx` → `routes/investments.tsx` (`InvestmentsPage`); `/investments/kite`, `/investments/:id`; `components/redirect-prefix.tsx` for `/reports…` and `/portfolio…`; `components/wealth-segments.tsx` on Net worth, Accounts and Investments (phones and tablets).
  - `routes/more.tsx`: `GroupedList`s Planning, Setup and Data, with live details (`jobsSummary` in `lib/more.ts`, tested) and **Refresh**.
  - `data/sync-status.ts`: `failed` and `refreshFailed` (tested); `SyncIndicator` replaced by `SyncBanner` (`components/app-status.tsx`).
  - `data/inbox.ts`: `@mm/parsers` loads on demand (`loadParsers()`, a module store); `router.tsx`: `lazyPage` for every page except Home, Transactions, Add/Edit, Accounts and More.
  - API: the Kite callback returns to `/investments/kite` (`routes/kite.ts`); the price jobs' schedule reads "On demand: Investments › Update prices".
  - E2E: `04-phone` (five tabs, Wealth's segments and memory, More's groups, the add button), `05` (no banner online; Refresh in More; "Couldn't refresh" with Retry), `10`, `12`–`17`, `20` (new URLs and names), new `22-shell` (redirects with query and hash, the desktop sidebar, scroll memory and re-tap, the bars under a sheet); `e2e/screens/pages.ts` (net-worth, investments, stats).
  - DESIGN.md §7: shell and navigation, chunks, the routes table.
  - Session B:
    - `components/page-header.tsx`: `LargeTitleHeader` replaces `PageHeader` on every page (the phone's fixed compact bar with `data-collapsed`, the 34 px title; a plain row on tablets and the desktop) and renders `SyncBanner` under the title.
    - `index.html`: `black-translucent`, a `theme-color` per scheme, 20 `apple-touch-startup-image` links; the no-flash script and `lib/theme.ts` (`THEME_COLORS`) keep the theme colour in step with a per-device theme. `vite.config.ts`: manifest colours `#f4f4f6`, `globIgnores: ['splash/**']`. `apps/web/pwa-assets.config.ts` and the `assets` script; `public/splash/` (logo source and 20 PNGs, 172 kB). Touch styles in `index.css`; a passive `touchstart` in `main.tsx`.
    - Transitions: `router.tsx` (every navigation with `viewTransition`), `components/page-transition.tsx` (`<html data-nav>`), `navDirection` in `lib/nav.ts` (tested), the `::view-transition-*` rules in `index.css`; the tab bar, sidebar, rail and compact bar have their own `view-transition-name`.
    - `components/nav-rail.tsx` (tablet), `lib/hotkeys.ts` (`hotkeyFor`, `isTypingTarget`; tested), `lib/use-global-keys.ts`, `lib/commands.ts` (`buildCommands`, `filterCommands`; tested), `components/command-palette.tsx` (lazy, 4.2 kB), `components/keys-dialog.tsx`; the sidebar's **Go to… ⌘K**.
    - Shared from pages: `lib/use-price-update.ts` (`useRunPriceUpdate`, from Investments) and `lib/backup.ts` (`downloadBackup`, from Backup & export).
    - E2E `22-shell`: N (not while typing or under a dialog), ⌘K to a page, to an action by its words, to a transaction search, and ⌘K again to close; `?`; the tablet rail (no sidebar, no tab bar; Wealth, Search, Add); the large title collapsing. `pnpm screens`: a tablet project (834 × 1194) and two shots, `palette` and `keys`.
    - `playwright.config.ts`: the E2E Vite server passes `--bypass-lock`, so it runs beside `pnpm dev` (Vite 8 locks one dev server per project; it has its own port and database).
    - DESIGN.md §7 (titles, under the status bar, transitions, keys and ⌘K, the rail), §10, §12, §24; README (the `assets` script, the tablet screens).
- New dependencies: `@vite-pwa/assets-generator` 2.0 (web, dev only; run by hand to make the launch images).
- Deviations from this plan (and SPEC updates):
  - The Net worth page shows net worth first, then Investments, then the balances (Home had balances first). The cards themselves are unchanged; the investments card reads "Stocks and funds · invested …".
  - Budgets isn't in More or the sidebar yet: U5 adds it with its page, so nothing links to a page that doesn't exist.
  - **Transitions** use React Router's `viewTransition` (the root snapshot, set for every navigation in `router.tsx`), not React's `<ViewTransition>` around the outlet: tested in Chrome, React only animates named boundaries and cancels the root, and a named page boundary jumps when the old page was scrolled. Same result as planned: slides on phones, a fade elsewhere, nothing between tabs or with reduced motion, and no second animation after an iOS back swipe (`hasUAVisualTransition`).
  - **Large title:** an IntersectionObserver only, not `animation-timeline: scroll()` with it as the fallback: one code path, the same in tests and on every browser.
  - **The palette** opens a page with `replace`, so Back returns to the page where ⌘K was pressed, not to the palette. Opening a page from it is therefore instant (no fade).
  - **The rail** has the add button at the top (as an Android rail's floating button) and Search at the bottom.
  - The launch images cover five iPhone screen sizes (17 Pro Max, 17 Pro and 17, 16 Plus and 15 Pro Max, 16 and 15, 16e), each light and dark, portrait and landscape; older or other sizes get the plain page colour.
  - On the desktop the More page's links are also in the sidebar, so `06`, `10` and `13` click the one in `main`.
  - **Main chunk:** 946.61 kB (gzip 297.86) before U4, with Session C; 875.15 kB (gzip 278.46) after Session A; 882.29 kB (gzip 280.53) after Session B (the rail, the header, the keys; the palette is its own 4.24 kB chunk). The parsers were only ≈ 30 kB of it (now their own chunk, loaded after the first screen), not the cause the Phase 9b note assumed. What's left is mostly framework code: react-dom ≈ 202 kB, Base UI ≈ 131 kB, react-router ≈ 98 kB, zod ≈ 89 kB, TanStack Query ≈ 35 kB, sonner ≈ 33 kB, lucide ≈ 31 kB, tailwind-merge ≈ 29 kB; the app's own routes ≈ 49 kB (mostly Add/Edit). U16's size budget should start from these figures.
- Checks (Session A):
  - `pnpm lint`, `pnpm typecheck`, `pnpm format:check` clean.
  - `pnpm test`: core 394, parsers 81, API 211, web 96, sms-sweep 27, import 24.
  - `pnpm test:e2e`: 103 passed (third full run; see Known issues).
  - `pnpm screens`: 105 passed (25 pages × 4 projects + seed), axe included. Images reviewed: the tab bar and add button, More's groups, Net worth and the Wealth segments (light and dark), the grouped sidebar on the desktop.
- Known issues / follow-ups:
  - In one of three full E2E runs in Session A, `07-month-close` "the wizard works on a phone" stayed on `/months` after clicking "Close ‹month›", and `16-month-prices` then failed because that month wasn't locked. It passed in every other run, including Session B's full run. Not reproduced; keep an eye on it.
  - Pages' own actions sit in the phone's compact bar as they are (filled **Add** buttons on Accounts, Investments and Categories); each page's redesign (U6–U15) decides its bar actions.
  - The palette lists pages and actions only; searching amounts, accounts or categories from ⌘K is for later.
  - The More page on the desktop isn't linked from the sidebar (its items are); `/more` still works.
- **On-device checklist for the owner** (after the deploy; iPhone, then the Mac):
  1. Delete the Home Screen icon and add it again from Safari (iOS reads the status bar style and launch images only then).
  2. Cold start in light and in dark mode: the launch image matches the mode, then the app.
  3. The app draws under the status bar; nothing important is hidden behind it or behind the home indicator; the compact bar's Back sits below the status bar.
  4. Scroll a long page: the large title slides under the bar and the small title fades in; tap the status bar → back to the top.
  5. Open a page from More, then Back: it slides in and out. Swipe back from the left edge: one animation, not two. Switch tabs: instant.
  6. Type in a field (Add, Paste): the keyboard pushes the tab bar and add button away; they return when it closes.
  7. Turn the phone sideways: still the phone layout (tab bar), nothing cut off.
  8. Settings → Theme → Dark while the phone is light: the status bar area turns dark too.
  9. Mac: **N** opens Add; **⌘K** → "stats" → Enter opens Stats; "swiggy" → "Search transactions for “swiggy”"; **?** lists the keys. A window 800 px wide shows the icon rail.
- Notes for the next phase: page phases use `LargeTitleHeader` (at most two actions, trailing; prefer icon or plain-text buttons in the phone's bar); a new page goes in `SIDEBAR_GROUPS` and `TABS.owns` (`lib/nav.ts`), which also puts it in ⌘K (`lib/commands.ts`); U5 adds Budgets there. Navigating out of a panel: `navigate(…, { replace: true })` before it closes (`lib/use-back-to-close.ts`).
- Owner verified on:

---

## Phase U5: Budgets: monthly limits per category

**Status:** 🔍 · **Size:** M · **Depends on:** U4 · **Feedback:** FB3 · **Research:** [03 §1–3](docs/ux/research/03-budgets-home-numbers.md) · **Decisions:** D6, D14

### In plain words
Give any category a monthly limit once, in any currency: it applies to every following month until you change it ("from this month" or "only this month"), and past months keep the limit they had. A limit in AED is converted to rupees when you save it, as a transaction is. For each category the app then knows what you've spent, the limit, and what you'd have spent by today at an even pace; a category such as rent can be marked **Due at once**. A Budgets page lists every limit with the month's totals; Home shows them in U6.

### 🙋 Your actions
- **Before:** answer D6 and D14.
- **After:** approve the production migration and the deploy; set your limits on the Budgets page; run 🧪.

### Context
- This replaces Phase 14's **Budgets** item (IMPLEMENTATION_PLAN.md).
- Spending per category: the summary's `CategoryTotal`s (`packages/core/src/summary.ts`, `GET /api/summary`), rolled up to top-level categories; counted expense = expenses − refunds (SPEC §6.4); Value change left out (DESIGN.md §21). Budgets use the same figure, in the base currency.
- Conversion: a transaction stores `base_rate` and `base_amount`, converted once (SPEC §6.3); the form picks the rate by the rate rule (the latest rate at most 7 days old, else the owner types one). Limits do the same, through `convert()` (R13).
- Categories: two levels; `kind` expense, income or both; system categories (Uncategorized, Unaccounted, Value change, …).

### Research and decisions
- Dated rows carried forward (Copilot's rule): the limit for month M is the latest row starting at or before M; no month-start job, no copied rows, history kept (03 §1).
- Pace: linear expected E = round(L · d / D); "upfront" for fixed bills (E = L); per day = floor((L − S) / days left, today included); no "over pace" before day 5 (03 §2).
- Convert once on save and show both currencies; "Re-convert at today's rate" writes a new row; never re-convert silently (03 §3).
- **D6** and **D14** (recommended): §7.

### Design
**`category_limits`** (migration `0012_ux_category_limits.sql`, the next free number; additive):

| Column | Type | Notes |
|---|---|---|
| id | text PK | UUIDv7 |
| category_id | text FK → categories | A top-level category of kind expense or both (checked by the API) |
| start_month | text | `YYYY-MM` |
| amount | integer? | Minor units in `currency`; NULL = no limit from this month |
| currency | text | |
| base_amount | integer? | In the base currency, converted when saved |
| base_rate | integer? | As `transactions.base_rate`; NULL when `currency` is the base currency |
| pacing | text | `linear` · `upfront` (CHECK) |
| created_at, updated_at, deleted_at | text | |

Unique (`category_id`, `start_month`) among live rows.

**Rules**
- The limit for month M is the live row with the largest `start_month` ≤ M (none, or a NULL `amount`: no limit).
- Saving **from this month** writes the row for M (inserting it, or updating the row that already starts in M). **Only this month** also writes M+1 with the previous values, when M+1 has no row. Rows of earlier months are never changed; the editor offers the current month and later ones.
- **Spent** = the category's expenses − refunds in M, sub-categories included, in the base currency. **Total budget** = Σ limits. **Unbudgeted** = spending in categories without a limit (Uncategorized and Unaccounted included).
- **Status:** over budget (S > L) · over pace (linear, from day 5, S > E) · on track · no limit. A past month uses d = D, a future month d = 0.

**Core** (`packages/core/src/budgets.ts`): `limitForMonth(rows, categoryId, month)`, `budgetLine({ limit, pacing, spent, month, today })` → `{ expected, left, perDay, daysLeft, status }`, `budgetTotals(lines, unbudgeted)`. Integer arithmetic only.

**API**
- `GET /api/category-limits?month=YYYY-MM` → the limits in effect in M (`startMonth`, the amount and currency entered, the base amount, pacing).
- `GET /api/category-limits/history?categoryId=` → every row of one category, newest first.
- `PUT /api/category-limits` `{ categoryId, month, amount | null, currency, baseRate?, pacing, scope: 'from_month' | 'only_month' }`.

**Budgets page** (`/budgets`: More on phones, the sidebar on the Mac)
```
Budgets                                ‹ Dec 2026 ›
┌──────────────────────────────────────────────┐
│ ₹48,200 spent of ₹70,000                     │
│ ███████████████░░░░░░│░░░░                   │  the tick = expected by today
│ ₹21,800 left · ₹1,981/day for 11 days        │
│ + ₹3,100 unbudgeted                          │
└──────────────────────────────────────────────┘
🍔 Food                  ₹8,200 / ₹10,000   ›
   ███████████│░░░  On track
🏠 Rent  Due at once    ₹45,000 / ₹45,000   ›
   ████████████████  Spent
✈️ Travel           AED 1,500 · ₹34,000      ›
🛍 Shopping                       Set limit  ›
```
**Edit sheet:** the amount with the currency chip (`MoneyInput`); for another currency, the rupee equivalent and rate ("≈ ₹34,000 at 1 AED = ₹22.67, 21 Dec · Re-convert at today's rate"); **Due at once**; **From this month** / **Only this month**; **Remove limit**; the history of changes. On the Mac the list is a table with amounts edited in place.

### Scope
**In:** the table, the rules and their tests, the API, the Budgets page and edit sheet, backup and export of the table.
**Out:** Home's display (U6); alerts or notifications near a limit (Phase 10c); limits on sub-categories, rollover, income budgets (D6).

### 🤖 Agent checklist
- [x] U5.1 Migration, Drizzle schema, `EXPORT_TABLES` and the backup's table order.
- [x] U5.2 Core: schemas and the functions above; tests (carry forward, only this month, removal, a later row unaffected by an earlier change, past, current and future months, upfront, the day-5 rule, refunds above expenses, February, a foreign limit).
- [x] U5.3 API with validation (top-level, kind, not archived, a rate for a foreign currency) and tests.
- [x] U5.4 Hooks in `data/budgets.ts` (R18).
- [x] U5.5 The Budgets page and edit sheet on the U3 components; More and the sidebar link to it.
- [x] U5.6 E2E: a limit from this month reaches next month; only this month leaves next month's alone; a USD limit shows both amounts; Due at once; removing a limit.
- [x] U5.7 DESIGN.md (§3, §4, §6, §7), README, Phase 14's Budgets row in IMPLEMENTATION_PLAN.md; completion record; 🙋 backup, production migration and deploy with approval.

### 🧪 How you verify
1. Budgets → Food → 10,000 → **From this month** → December shows it; › to January → still 10,000.
2. Food → 15,000 → **Only this month** → December 15,000, January 10,000.
3. Travel → tap **INR** → AED → 1,500 → the rupee amount and rate appear; next month shows the same rupee amount.
4. Rent → **Due at once** → its expected amount is the whole limit from the 1st.
5. Remove Food's limit from February → February counts Food under "unbudgeted"; December keeps its limit.

### Completion record
- Built in two sessions as the owner chose (2026-12-22): **Session A** U5.1–U5.4 (data, rules, API, hooks); **Session B** U5.5–U5.7 (page, edit sheet, navigation, E2E, screens, docs).
- Completed on: 2026-12-22 (built; waiting for the owner's verification and the 🙋 production steps).
- What was built (key files):
  - Session A:
    - `apps/api/migrations/0012_ux_category_limits.sql` (additive): `category_limits` with CHECKs on `amount` (NULL or > 0) and `pacing`, and a unique (`category_id`, `start_month`) index among live rows. `categoryLimits` in `db/schema.ts`; `category_limits` in `EXPORT_TABLES` after `categories`.
    - `packages/core/src/budgets.ts` (tested, 30 tests): `limitForMonth`, `limitWrites` (the rows a change writes; `only_month` writes M+1 with the values in effect before, unless M+1 has its own row or nothing differs), `monthPace`, `budgetLine`, `budgetTotals`, and `budgetMonth` (the page's join: eligible categories, limited first, Unbudgeted). Schemas in `schemas.ts`: `CategoryLimitSchema`, `CategoryLimitPutSchema`, the query schemas and response types.
    - `apps/api/src/routes/category-limits.ts` at `/api/category-limits`: `GET ?month=`, `GET /history?categoryId=`, `PUT` (validation: top-level, not income, not system, not archived, month not past; conversion with `resolveBase`, the transactions' rate rule). Answers with the category's history. Tests: `apps/api/test/category-limits.test.ts` (10).
    - `apps/web/src/data/budgets.ts`: `useCategoryLimits`, `useCategoryLimitHistory`, `useSetCategoryLimit`, `useBudget(month)` (categories + limits + `useSummary`, joined by `budgetMonth` with `todayLocal()`); keys `categoryLimitsAll`, `categoryLimits`, `categoryLimitHistory`.
  - Session B:
    - `apps/web/src/routes/budgets.tsx` (`/budgets`, lazy):
      - The month picker and a summary card: spent of the total, a bar with the expected tick, left and per day, unbudgeted, unconverted transactions.
      - Phone and tablet: grouped lists **Limits** and **No limit**.
      - Desktop: a table with the limit edited in place, and the page widened to `max-w-5xl` (`app-shell.tsx`).
    - `apps/web/src/components/budget-limit-sheet.tsx` (`BudgetLimitSheet`, for U6 too): the amount with the currency chip, the base amount and rate (or a typed rate), Due at once, From/Only this month, Re-convert, Remove (confirmed), history; read-only for past months.
    - `apps/web/src/lib/rate-input.ts` (`parseRate`, tested): replaces the copies in `transaction-form.tsx` and `month-close.tsx`.
    - Navigation: Budgets first in Planning (`SIDEBAR_GROUPS`, so in ⌘K, keyword "limits") and in More; `nav.test.ts`, `commands.test.ts`.
    - E2E: `e2e/23-budgets.spec.ts` (8 tests: from this month, only this month, USD, Due at once, removing, in place, past month, phone sheet with Back); `04-phone` and `22-shell` updated. `pnpm screens` gets `budgets` and made-up limits in `seed.setup.ts`.
    - Docs: SPEC v0.33 (§6.11: the Spent status, a future month expects nothing, the same amount keeps its rate), DESIGN.md §3, §4, §6, §7, README "Budgets", IMPLEMENTATION_PLAN.md Phase 14's Budgets row.
- New dependencies: none.
- Deviations from this plan (and SPEC updates):
  - Spending comes from `GET /api/summary` (`base.spendingByCategory`, `base.spending`) until U6 adds `/api/spending` (owner's choice, 2026-12-22).
  - `budgetLine`'s status adds `spent` (spent exactly equals the limit, e.g. rent paid), matching U3's `BudgetBar`. A future month expects 0 for upfront limits too ("not started", SPEC §6.11). The total's pace is judged on the summed expected amount, which counts upfront limits whole.
  - The API accepts the current month from the UTC month of yesterday, so a device ahead of UTC can change its own month on the 1st.
  - Session B:
    - Saving a foreign limit's same amount and currency (to change Due at once, say) sends its saved rate, so it isn't re-converted silently (SPEC v0.33).
    - Each bar's screen-reader value names the expected amount ("₹50,000 expected by today"), which is also what E2E checks for Due at once.
    - The desktop's in-place cell saves only a new amount; removing a limit, another currency or Only this month go through the editor (›).
    - Re-convert is hidden while the amount is being changed.
    - No screenshot of the open sheet in `pnpm screens` (the sheet opens from a row, not a URL); it was checked by hand at 430 px and 1440 px.
- Checks (Session A): `pnpm typecheck`, `pnpm lint` clean; `pnpm test`: core 424, parsers 81, API 221, web 112, sms-sweep 27, import 24. The local database wasn't reset (it holds the owner's data): run `pnpm db:migrate:local` before using the page.
- Checks (Session B): `pnpm format:check`, `pnpm typecheck`, `pnpm lint` clean; `pnpm test`: core 424, parsers 81, API 221, web 114, sms-sweep 27, import 24; `pnpm test:e2e` 116 passed; `pnpm screens` with axe clean.
- Known issues / follow-ups:
  - `MoneyInput` drops its grouping on focus: Playwright's `fill` on a field that already holds an amount can race that re-render and append digits, so E2E focuses first (`typeAmount` in `23-budgets`). Typing by hand isn't affected.
  - 🙋 Not done yet, waiting for the owner: `pnpm db:backup`, `pnpm db:migrate:remote` (0012) and the deploy. Locally: `pnpm db:migrate:local`.
- Notes for the next phase:
  - U6 reuses `BudgetLimitSheet` (keyed per category; `limit` = the line's row) and `useBudget(month)`, and switches `useBudget`'s spending from `/api/summary` to `/api/spending`.
  - `budgetMonth` already lists limited categories first.
- Owner verified on:

---

## Phase U6: Home: this month's spending

**Status:** 🔍 · **Size:** M · **Depends on:** U5 · **Feedback:** FB2, FB3, FB4 · **Research:** [03 §2, §4](docs/ux/research/03-budgets-home-numbers.md#4-an-expense-first-home) · **Decisions:** D6, D14

### In plain words
Home answers one question: how is this month's spending going? At the top, what you've spent against your total limit, a mark where an even pace would put you, and what you can still spend per day. Then every category with its bar, the ones over their limit or moving too fast first. Tap a category to see its sub-categories and transactions, change its limit or add an expense to it. A card appears when the Inbox has messages. Your latest transactions sit at the bottom. On the Mac the categories fill the left column; the right shows a chart of this month's spending against last month and your limits.

### 🙋 Your actions
- **After:** approve the deploy; run 🧪.

### Context
- After U4, `routes/home.tsx` holds the month picker, `CloseMonthPrompt`, `TotalsCard` (spending, income), `CategoryBreakdown` and the latest transactions.
- `useSummary(month)` → `GET /api/summary`, which also computes every account's balance (7–19 ms of CPU; Phase 14 "Worker CPU"). Home needs no balances after U4.
- Budgets: `data/budgets.ts` and `packages/core/src/budgets.ts` (U5). The add button (U4); from U7 the Add sheet accepts `?categoryId=`.

### Research and decisions
- An expense-first Home: the total against the plan with its pace, a review prompt when items wait, categories ordered by urgency, the latest transactions (03 §4; Copilot's dashboard).
- Status words with the bar colours; amounts in the text colour (R22) (03 §2).
- **D6**, **D14** (recommended).

### Design
**iPhone**
```
December                                       ⋯
Day 21 of 31                                 ‹ ›
┌───────────────────────────────────────────────┐
│ ₹48,200                                       │
│ spent of ₹70,000                              │
│ ███████████████░░░░░│░░░░                     │
│ ₹21,800 left · ₹1,981/day for 11 days         │
│ ₹2,100 over pace · + ₹3,100 unbudgeted        │
└───────────────────────────────────────────────┘
┌ ✉ 4 messages to review                      › ┐   only when the Inbox has items
┌ 🔒 November is ready to close                › ┐   early in a month, as today
CATEGORIES
🛍 Shopping       ₹9,400 / ₹8,000              ›
   ████████████████  ₹1,400 over
🍔 Food           ₹8,200 / ₹10,000             ›
   ██████████████│░  ₹500 over pace
🚕 Transport      ₹2,100 / ₹4,000              ›
   ███████│░░░░░░░░  On track
💊 Health         ₹1,200                       ›   no limit: the amount only
All categories (14) ›
RECENT                                  See all ›
🍔 Swiggy · Food › Food delivery           −₹450
…  (5 rows)
                                            ╭─╮
                                            │+│
```
- **Category sheet** (tap a category): this month's total, limit and status; its sub-categories with amounts; its latest transactions with **See all** (`/transactions?categoryId=&month=`); **Edit limit** (U5's sheet); **Add expense** (Add with the category set).
- **Empty month:** ₹0 against the limits and "No spending yet". **No limits yet:** a card "Set monthly limits" → Budgets.
- **Past months** (‹): final figures; no pace, no per-day line.

**Mac**
```
┌ Home · December 2026   ‹ › ─────────────────────────────────────────────────────┐
│ ₹48,200 spent of ₹70,000               │ Spending this month                     │
│ ████████████░░░░│░░  ₹21,800 left      │ ₹ ┐             ╱ limit pace (dotted)   │
│                                         │   │          ╱‾‾ this month            │
│ Category     Spent   Limit    Left   ›  │   │      ╱‾‾    last month (grey)       │
│ 🛍 Shopping  9,400   8,000  −1,400   ›  │   └──────────────────────────── day    │
│ 🍔 Food      8,200  10,000   1,800   ›  │ ✉ 4 messages to review               › │
│ … (a limit is edited in place)          │ Recent transactions … See all        › │
└─────────────────────────────────────────┴─────────────────────────────────────────┘
```

**Data:** a new `GET /api/spending?month=YYYY-MM` → `{ month, baseCurrency, total, byCategory: [{ categoryId, amount }], daily: [{ date, amount }], unconvertedCount }`, every category at its own level in the base currency, computed with SQL `GROUP BY` and no balances; the web rolls categories up through the category tree. The chart uses this month's and last month's `daily` (cumulative) and draws the limit as a line from 0 to the total limit (upfront limits counted from day 1). Spending follows the summary's rules exactly.

### Scope
**In:** the new Home on both layouts, the category sheet, `/api/spending`, the chart (lazy-loaded), empty and past-month states.
**Out:** income and savings on Home (they're on Stats, R2); account balances, net worth and investments (Wealth, U4); sections the owner can rearrange.

### 🤖 Agent checklist
- [x] U6.1 Core and API: `GET /api/spending`, with tests that its totals equal the summary's for the same month (expenses, refunds, foreign amounts, Value change left out, Unaccounted counted).
- [x] U6.2 `useSpending(month)`; Home stops calling `/api/summary` (it stays for now; U16 removes it if nothing uses it).
- [x] U6.3 Phone: the summary card with `BudgetBar`, the Inbox and close-month cards, category rows (over budget, then over pace, then by amount; 8, then All categories), the 5 latest transactions.
- [x] U6.4 Category sheet with Edit limit and Add expense.
- [x] U6.5 Desktop: the editable table and the cumulative chart (lazy).
- [x] U6.6 Tests: `01-owner-scenario` and other specs that read Home's figures; new E2E: over-budget ordering, the per-day line, Add expense from the category sheet sets the category, a past month without pace. CPU of `/api/spending` measured locally and after deploy (`wrangler tail`).
- [x] U6.7 Screenshots reviewed; DESIGN.md §6 (the endpoint), §7 (Home); completion record; 🙋 deploy with approval.

### 🧪 How you verify
1. Home shows the month's spending against your limits, the per-day amount, and the categories with bars; a category over its limit comes first.
2. Tap Food → its sub-categories and transactions; **Edit limit** → change it → the bar follows; **Add expense** → the form opens with Food.
3. Paste an SMS in the Inbox → Home shows "1 message to review".
4. ‹ to November → final figures, no per-day line.
5. This month's income is on Stats (Income and spending), no longer on Home.
6. Mac: the table on the left, the chart on the right; change a limit in the table.

### Completion record
- Built in two sessions as the owner chose (2026-12-22): **Session A** U6.1–U6.2 (SPEC, core, `/api/spending`, hooks); **Session B** U6.3–U6.7 (Home on both layouts, the category sheet, the chart, E2E, screens, docs).
- Owner's choices (2026-12-22, SPEC v0.34): Home drops "By currency" (planned as moving to Stats' currency filter; corrected in v0.35: that view converts, so nothing adds up spending by original currency now); Home lists the categories with a limit or spending, Uncategorized and Unaccounted included, ordered over budget → over pace → by amount, 8 then **All categories (N)** expanding in place.
- Completed on: 2026-12-22 (built and checked locally; deploy waiting for the owner).
- What was built (key files):
  - Session A:
    - SPEC v0.34: §6.12 Home's figures and category sheet, §6.9 where the per-currency view went; changelog and decision log.
    - `packages/core/src/schemas.ts`: `SpendingQuerySchema`, `SpendingResponse` (`SpendingByCategory`, `SpendingByDay`).
    - `packages/core/src/spending.ts` (tested, 15 tests): `topLevelResolver`, `rollUpSpending` (equals the summary's `spendingByCategory`), `childSpending` (sub-categories, the category's own rows as "Other"), `homeLines` (Home's lines and order, system categories as no-limit lines), `cumulativeDaily`, `limitPaceSeries` (equals `budgetTotals`' expected on today).
    - `apps/api/src/routes/spending.ts` at `/api/spending`: one `GROUP BY category_id, date` aggregate, no balances. Tests: `apps/api/test/spending.test.ts` (3: equal to `/api/summary`'s base spending and categories with a sub-category, a refund above expenses, AED with and without a base amount, a legacy INR row, Unaccounted, Value change, income, a transfer, pending, deleted, another month; zeros; 400).
    - `apps/web/src/data/spending.ts` (`useSpending(month, { enabled })`, key `spending`), invalidated wherever `summary` is (transactions, months, categories, accounts). `useBudget` now reads `/api/spending` and also returns `spending` and `spendingByCategory`; the Budgets page is unchanged.
    - DESIGN.md §2 (files), §4 (Home's spending), §6 (the endpoint), §7 (invalidation, `/budgets`' data).
  - Session B:
    - Shared with Budgets (extracted from `routes/budgets.tsx`): `lib/budget-text.ts` (`useWhole`, `valueText`, `statusText` "₹1,400 over" / "₹500 over pace", `foreignLimit`, `canHaveLimit`; tested), `components/budget-summary.tsx` (`BudgetSummary`, now with **₹… over pace**), `components/budget-table.tsx` (`BudgetRow` with a `home` variant, `BudgetTable` with `onOpen`, `openLabel` and `compact`, `LimitCell`). `BudgetBar` takes an optional `statusLabel`; `MonthPicker` an optional `detail` ("Day 22 of 31").
    - `routes/home.tsx` rewritten: the summary card (without limits: the month's spending, "No spending yet", **Set monthly limits ›**), the Inbox and close-month row cards, **Categories** (`homeLines`, 8 then **All categories (N)**), **Recent** (5). Desktop: two columns from 1280 px (stacked from 1024), the compact `BudgetTable` with limits edited in place, and on the right the chart, the Inbox card and Recent; `app-shell.tsx` widens Home to `max-w-6xl` on the desktop. No `useSummary`, income or "By currency" on Home.
    - `components/category-spend-sheet.tsx`: spent of its limit with the bar and per day, **Add expense** (`/add?type=expense&categoryId=`), **Edit limit** (closes, then `BudgetLimitSheet` opens; not for system or income categories, not in past months), **Sub-categories** (`childSpending`), **Latest** 5 with See all.
    - `components/spending-chart.tsx` (lazy, 2.5 kB; Recharts stays in the shared `chart-format` chunk with Stats, not in `index`): cumulative this month, last month in grey, limit pace dotted, a fixed readout (today, or the hovered day), Table view.
    - E2E: `helpers.ts` `homeSpending`, `homeSpent`, `statsTotals` replace `baseTotals`, `currencyTotals`, `inrSpending`; `01`, `02` (now also checks Food's sheet: Food delivery ₹200, Other ₹1,614), `04`, `06`, `07`, `10`, `11`, `15` re-pointed; new `24-home.spec.ts` (7 tests, self-contained). The screens seed adds a Transport limit so Home shows over budget (Transport), over pace (Groceries), Spent (Rent) and on track.
    - Docs: SPEC v0.35 (correction below), DESIGN.md §4, §7 (`/`, `/budgets`), §8 (three U6 decisions), §9; README "Home (Phase U6)" and the unconverted-transactions note; IMPLEMENTATION_PLAN Phase 14 "Worker CPU" row; §5.5 of this plan.
- New dependencies: none.
- Deviations from this plan (and SPEC updates):
  - `/api/spending`'s `unconvertedCount` counts expenses and refunds only; the summary's also counts income rows. The Budgets page's note now uses it.
  - **SPEC v0.35, a correction:** v0.34 said spending by original currency moves to Stats' currency view, but that view converts every figure into the chosen currency. After U6 no screen adds up spending by original currency; transactions keep showing their own currency. 01's "AED 50" check now reads the Carrefour row in Transactions, and its ₹1,614 total on Home and Stats. Whether to add a by-original-currency view (e.g. on Stats, U13) is the owner's call.
  - The large title stays "Home" (the tab's name and the E2E headings), with "Day N of M" in the month picker; Home's rows include system categories (Uncategorized, Unaccounted) as no-limit rows.
  - The category sheet's open state is local, not `?category=` in the URL: `ResponsivePanel` already closes on Back through its history entry. Links from the sheet navigate with `replace`, so Back from Add returns to Home.
  - The close-month card reads "‹Month› is ready to close ›" (the whole card is the link); 07 updated.
  - Home's desktop table lists only categories with a limit or spending; a new limit on any other category is set on Budgets.
- Checks (Session B): `pnpm format:check`, `pnpm typecheck`, `pnpm lint` clean; `pnpm test`: core 439, parsers 81, API 224, web 117, sms-sweep 27, import 24; `pnpm build` (the chart is its own chunk); `pnpm test:e2e` 123 passed; `pnpm screens` 175 passed with axe (Home looked at on phone, tablet and desktop, light and dark).
- CPU (U6.6): locally on the E2E database (90 transactions), wall time over 20 requests: `/api/spending` 3.4–3.7 ms against `/api/summary` 4.5–5.1 ms. The summary's balance work grows with the whole ledger (1,564 rows in production) while `/api/spending` reads one month. Production (2026-12-22, after the owner's deploy, `wrangler tail`, 55 requests, all 200, no exceptions): `/api/spending` 4–12 ms on 5 calls, 26 ms on one that came in a burst of 6 parallel requests at a page reload (trivial endpoints such as `/category-limits` and `/transactions` also reached 26–27 ms in such bursts); `/accounts` 22–30 ms on every call (4 of 4 over 10 ms), and Home still loads it; the old app's one `/summary` call took 46 ms at the first load after the deploy. Memory isn't reported per request by Cloudflare; `/api/spending` holds at most one row per category and day of one month.
- Checks (Session A): `pnpm format:check`, `pnpm typecheck`, `pnpm lint` clean; `pnpm test`: core 439, parsers 81, API 224, web 114, sms-sweep 27, import 24. `e2e/23-budgets` 8 passed (Budgets now reads `/api/spending`); the full E2E suite runs in Session B.
- Known issues / follow-ups:
  - Home still loads `useAccounts()` (`/accounts`, every balance, up to 27 ms in production) for transaction row labels: Phase 14 "Worker CPU".
  - U16: after U6 no page calls `/api/summary` (`useSummary` in `data/summary.ts` has no callers; the API tests still use the endpoint as the reference for `/api/spending`). Remove the hook, and the endpoint if nothing else needs it, keeping the equality test's figures.
  - Deployed by the owner on 2026-12-22 (07:12 UTC); production CPU recorded above.
- Notes for the next phase:
  - U7: the Add sheet already takes `?type=expense&categoryId=` from Home's category sheet; keep both parameters.
  - Session B: Home reads `useBudget(month)` (`budget`, `spending`, `spendingByCategory`) and `homeLines`; `childSpending` for the category sheet; `cumulativeDaily` and `limitPaceSeries` for the chart (last month: `useSpending(prev, { enabled })`).
- Owner verified on:

---

## Phase U7: Add and edit a transaction

**Status:** 🔍 · **Size:** L · **Depends on:** U4 · **Feedback:** FB6 · **Research:** [02 §1–2, §5](docs/ux/research/02-add-inbox-dataset.md), [01](docs/ux/research/01-shell-native-feel.md) (sheets, keyboard) · **Decisions:** D3, D4, D5, D8, D13

### In plain words
Adding an expense becomes: type the amount, tap a category, done; the account you used last and today's date are already filled in.
- The **currency is a chip on the amount**. Tap it to pay in USD or AED; the app shows what it comes to in the account's currency and at what rate, and you can enter the actual charge later.
- **Categories are icons.** Tapping one shows only its sub-categories, plus **Other** (which records the category itself).
- **Account and date are chips** you tap to change. Merchant, note, labels and time fold into one **Details** line that shows what's in them.
- Only **Expense, Income and Transfer** are up front. Refund and buying or selling an investment sit under **More** (D3); Pay card bill, Lend and Get repaid appear when you pick Transfer.
- On the iPhone it's a sheet over the screen you were on, with a keypad that also adds up (120+45). On the Mac it's a side panel driven by the keyboard. Editing uses the same form.

### 🙋 Your actions
- **Before:** answer D3, D4, D5, D8 and D13 in U0 if not done.
- **After:** add a few real expenses on the iPhone and the Mac; run 🧪.

### Context
- `apps/web/src/routes/transaction-form.tsx` (1,328 lines) serves `/add`, `/transactions/:id` and Inbox mode (router state `inbox: { messageIds, draft, text }`). Keep its logic (foreign spend estimate/actual, the rate line and rate rule, cross-currency transfers, investment and redemption fields, dividend "Paid by", locked months, labels saving in a locked month, `?accountId=&date=&type=&categoryId=&folioId=&instrumentId=&returnTo=`); replace its presentation. Split it into smaller files under `components/transaction-form/`.
- The category picker (`CategoryPicker` in that file, `categoriesForPicker` in `lib/categories.ts`) shows recent categories as "Parent › Child", every top-level category, then the chosen parent's sub-categories.
- Shortcuts: `lib/shortcuts.ts` (`shortcutPrefill`: card, lend, repay). Last account: `data/local-prefs.ts` (`mm.lastAccountId`).
- The amount is parsed by `parseAmount` (core) from what is typed; amounts never pass through floats (R13).
- E2E helpers `fillTxn`, `addTxn`, `selectAccount` (`e2e/helpers.ts`) drive the form by label: the type radio, `Amount`, a category button by name, `Account`/`From`/`To` selects, `Merchant`, `Date`, and the button `Add <type>`.

### Research and decisions
- Leading apps put the type first, then amount, category and account; date, note, labels and payee are optional. Currency is switched by tapping it on the amount, and the converted amount and rate are shown (Toshl, Money Lover, Cashew). Calculators on the amount are common (YNAB, Actual) (02 §1).
- `inputmode="decimal"` on iOS gives digits and a separator only (no operators, no minus), and Safari overlays the keyboard on the page; `interactive-widget` is only in the iOS 27.3 beta. An in-app keypad avoids both on touch screens (02 §1, 01).
- Three segments at most up front; rarer types one level down (Apple HIG, NN/g) (02 §2).
- "Other" at the sub-level records the parent itself, shown as "Food › Other"; same-named sub-categories under different parents stay separate rows (02 §5).
- **D3** (recommended): Expense · Income · Transfer up front; **More** holds Refund, Buy investment and Sell investment. An expense's edit page gets **Record refund** (prefills a refund with its category, account and merchant). Invest and Redeem stay on an instrument's page. Editing a rare type always shows it.
- **D4** (recommended): "Other" records the parent category; no new rows.
- **D5** (recommended): same-named sub-categories under several parents, as separate rows (already allowed); pickers and search show the parent ("Fuel · Transport").
- **D8** (recommended): an in-app keypad on touch screens (`pointer: coarse`), a text input that accepts expressions on the Mac.
- **D13** (recommended): a side panel at ≥ 1024 px, a centred dialog at 640–1023 px, a sheet below 640 px (§5.1).

### Design
**iPhone** (a sheet over the previous screen; the keypad shows while the amount is being entered)
```
┌───────────────────────────────────┐
│              ───                  │  drag handle; drag down to dismiss
│ ✕   [Expense│Income│Transfer]  ⋯  │  ⋯ = More: Refund · Buy · Sell investment
│                                   │
│              ₹1,250               │  large, Indian grouping as you type
│      [INR ▾]       120+45 = 165   │  currency chip · the expression being typed
│  ≈ ₹1,712.40 · 1 USD = ₹85.62 · 21 Dec · Actual charge ›   (only in another currency)
│                                   │
│  Suggested  (🍔 Food›Delivery) (🛒 Groceries) (All ▾)       │
│  (🏦 HDFC ··4321 ▾)  (📅 Today ▾)  │
│  ▸ Details   Swiggy · 1 label     │  merchant · note · labels · time
│ ┌───┬───┬───┬───┐                 │
│ │ 1 │ 2 │ 3 │ ⌫ │                 │  keypad: real buttons, 56 px
│ │ 4 │ 5 │ 6 │ + │                 │
│ │ 7 │ 8 │ 9 │ − │                 │
│ │ . │ 0 │ × │ ÷ │                 │
│ └───┴───┴───┴───┘                 │
│ [          Add expense          ] │  disabled until amount and category are set
└───────────────────────────────────┘
```
Tapping **All** (or the category line) hides the keypad and shows the grid; tapping the amount brings the keypad back.
```
│  Category                    ‹ All │
│  🍔 Food   🛒 Groceries  🚕 Transport  🏠 Rent      │  top-level icons, 4 per row,
│  💡 Utilities  🛍 Shopping  ❤️ Health  ✈️ Travel    │  in the owner's sort order
│  …                    ⋯ Other                       │
│  → after tapping Food:                              │
│  ‹ Food   (Restaurants) (Food delivery) (Coffee & snacks) (Other) │
```
**Mac** (side panel, ≥ 1024 px; the page behind stays usable)
```
┌──────────────── Add transaction ── ✕ ┐
│ [Expense│Income│Transfer]   More ▾    │
│ Amount    [INR ▾][ 1,250          ]   │  text; accepts 120+45; Indian grouping on blur
│ Category  [ 🔍 type to search…    ]   │  type-ahead: "gro" → 🛒 Groceries, Food › …
│ Account   [ 🏦 HDFC ··4321      ▾ ]   │
│ Date      [ Today ▾ ]  Time [     ]   │
│ ▸ Details   Swiggy · 1 label          │
│ [Add expense ⏎]  [Add and new ⌘⏎]     │
└───────────────────────────────────────┘
```
- **Currency sheet:** the account's currency first, then recently used ones, then the common list (`COMMON_CURRENCIES`), then search by code. Picking the account's currency turns the foreign spend off. For a transfer the chip shows the From account's currency and can't change; **Received** appears when To is in another currency (as today).
- **Rate line:** under the conversion, "1 USD = ₹85.62 (21 Dec) · Change"; the rate rule is unchanged (the input opens by itself when there's no rate at most 7 days old).
- **Account sheet:** accounts grouped by type (SPEC v0.24) with logos, last 4 digits and balances; the last used first. **Date sheet:** Today, Yesterday, a date picker (the native one inside the sheet), and the time.
- **Suggested categories:** from the Inbox, the payee's last category (`payeeCategories`); otherwise the most recent ones.
- **Details:** collapsed by default, its summary lists what's filled ("Swiggy · 1 label"); expanding shows merchant, note, labels (the label picker) and the time.
- **Edit:** title "Edit expense"; ⋯ holds Delete (with confirmation) and Record refund; **From message** (U2) is collapsed above Details; a locked month is read-only with **Unlock month**, as today.

### Scope
**In:** the new form and its pickers on phone and desktop, expressions, the type layout of D3, Record refund, keyboard shortcuts, the sheet and panel presentation of `/add` and `/transactions/:id`.
**Out:** the Inbox's own screen (U8); the list's master–detail (U9); new transaction types or fields; recurring entries.

### 🤖 Agent checklist
- [x] U7.1 Core: `evaluateAmount(text, currency)`: digits with or without grouping, `.`, `+ − × ÷` (also `* /`), × and ÷ before + and −; operands parsed to minor units; multiplication and division by plain numbers; half-away-from-zero rounding to the currency's decimals; clear errors ("Enter an amount", "Can't divide by 0"). Integer/BigInt maths only (R13). Tests, including JPY and Indian grouping ("1,23,456.50").
- [x] U7.2 Components, on the U3 kit (reusing its `Sheet`, `MoneyInput`, `CurrencySheet`, `CategoryIcon`, `InstitutionLogo` and `Disclosure`): `AmountPad` (touch keypad; real buttons; the amount announced through a live region), `AmountField` (the large display with grouping and the expression), `CategoryPicker` (grid → sub-categories + Other; suggested row; type-ahead on desktop), `AccountSheet` (U10 later swaps its rows for `AccountCard`), `DateSheet`.
- [x] U7.3 The form, split out of `transaction-form.tsx`: the D3 type layout and More menu; transfer presets as chips under Transfer; investment and redemption fields; dividend "Paid by"; the foreign spend through the currency chip (estimate and **Actual charge**); cross-currency **Received**; the rate line; locked months; Inbox mode; Edit mode with ⋯ (Delete, Record refund) and **From message**.
- [x] U7.4 Presentation: `/add` and `/transactions/:id` open as a sheet over the page they were opened from (React Router's background-location pattern); opened directly, they show over Home. Desktop: side panel (≥ 1024 px) or dialog (640–1023 px). Shortcuts: `N` anywhere opens Add; Enter saves; ⌘Enter saves and starts another; Esc closes.
- [x] U7.5 Defaults: the last account per type (`data/local-prefs.ts`; owner, 2026-12-22, SPEC v0.36: the currency chip never changes the account), the suggested category, today.
- [x] U7.6 Keep the accessible names the E2E suite uses where the meaning is the same (`Amount`, the type names, category buttons by name, `Account`, `From`, `To`, `Merchant`, `Date`, `Add expense`); update `fillTxn` and `selectAccount` for the chips and sheets, and every spec that breaks.
- [x] U7.7 E2E: a USD spend through the currency chip (estimate, then Actual charge); Food → Other saves Food; an expression on a phone viewport; Details collapsed with a merchant prefilled from the Inbox; the desktop panel with Enter and ⌘Enter; Record refund; an investment from an instrument's page still works.
- [x] U7.8 Screenshots (phone and desktop, light and dark) reviewed; DESIGN.md §7 (Add/Edit form) rewritten; completion record. 🙋 Deploy with approval: waiting for the owner.

### 🧪 How you verify
1. iPhone: ＋ → type 450 → Food → Food delivery → **Add expense** → saved with today and your last account; no more than four taps after the amount.
2. Tap **INR** → USD → 20 → the line shows the rupee amount, rate and date → save → the row shows "USD 20.00 · est."; open it → **Actual charge** 1,712.40 → saved as actual.
3. Food → **Other** → saved as Food, shown as "Food › Other".
4. Keypad: 120 + 45 → the amount reads 165.
5. Pick Transfer → Pay card bill, Lend and Get repaid appear; a transfer to the AED account asks for **Received**.
6. Mac: press **N** → the panel opens over the current page; type the amount, Tab, type "gro", Enter, Enter → saved; ⌘Enter keeps the panel open.
7. Open an expense → ⋯ → **Record refund** → a refund prefilled with its category, account and merchant.
8. From an instrument's page, **Invest** still records a buy with its quantity and charges.

### Completion record
- Built in three sessions as the owner chose (2026-12-22): **Session A** U7.1–U7.2 (`evaluateAmount`, the new components in the gallery; nothing changes for the user); **Session B** U7.3–U7.6 (the form, the sheet and panel over the previous page, defaults, every existing E2E spec green); **Session C** U7.7–U7.8 (new E2E, screens, docs).
- Owner's choices (2026-12-22, SPEC v0.36): the currency chip records a spend in another currency on the same account and never switches the account; the last account is remembered per type (expense, income, a transfer's From).
- Completed on: 2026-12-22 (Sessions A–C; not deployed yet).
- What was built (key files):
  - Session A (2026-12-22; nothing visible changes, the old form is still in place):
    - `packages/core/src/amount-expr.ts` `evaluateAmount(text, currency, options)` (12 tests): `+ − × ÷` (and `- * /`), × ÷ first; each term's first number parsed by `parseAmount`, factors any decimals; exact BigInt fractions rounded once, half away from zero; a trailing operator ignored; without an operator, exactly `parseAmount`'s result.
    - `apps/web/src/lib/amount-keys.ts` (13 tests): `applyKey` (one point per number, the currency's decimals for amounts, 6 for factors, operator replacement, no leading zeros, 40 characters), `groupTyped`/`ungroupTyped` (exact grouping while typing), `sumResult` ("= 165"), `spokenAmount` (the live region).
    - `lib/categories.ts` `suggestedCategories` (the Inbox draft's category, then recent ones) and `searchCategories` (type-ahead ranking, sub-categories with their parent); `lib/transaction-form.ts` `detailsSummary` ("Swiggy · 1 label"), `accountName` ("HDFC ··4321"). Tests added to both.
    - `components/transaction-form/`: `AmountPad` (16 real buttons, 56 px, hold ⌫ to clear, a polite live region), `AmountField` (one real text field labelled Amount: `inputmode="none"` with the keypad on touch, a sum-accepting field on the Mac that turns a sum into its result on blur; the currency chip; "= result"), `CategoryPicker` (collapsed: suggestion chips + All categories; expanded: icon grid, a parent's level with **Other**; `search`: a combobox with ↑ ↓ Enter Esc), `AccountChip` + `AccountSheet` (Last used, then groups by type with logo, last 4 and balance), `DateChip` + `DateSheet` (Today, Yesterday, the native picker, the message's time, the locked-month note), `DetailsSection`, `FromMessage` (moved from the route, on `Disclosure`). Gallery entry "Add form parts" (`?open=account|date|currency`); three new `pnpm screens` pages (`gallery-add-form`, `gallery-add-account`, `gallery-add-date`).
    - Kit: `InstitutionLogo` size 24; `Disclosure` passes other props (e.g. `data-testid`) to its `<details>`.
  - Session B (2026-12-22; the new form is live):
    - `components/transaction-form/use-transaction-form.ts`: the form's state and rules, moved from the route unchanged in substance (estimate and actual charge, the rate rule, cross-currency transfers, trades, dividends, locked months, Inbox mode, submit, delete, labels in a locked month); amounts through `evaluateAmount`; Save and add another. `transaction-form.tsx`: the layout (type segments + More; transfer presets; amount with its currency chip and, on touch, the keypad; Account/From/To and Date chips; categories; trade fields; Received; the rate line; Details; Edit's ⋯ with Record refund and Delete transaction). `trade-fields.tsx` moved out.
    - `lib/transaction-form.ts` (tests): `FormState`, `newState` (the URL, now with `?merchant=`), `editState`, `draftState`, `withCurrency` and `settleCurrency` (the currency chip: another currency is a foreign spend on the same account; the account's own, or a transfer or trade, ends it), `isForeign` (replaces the `paidOther` flag), `defaultAccountId`, `lastAccountKind`, `refundHref`.
    - `data/local-prefs.ts`: `getLastAccountId(kind?)` and `setLastAccountId(kind, id)`: `mm.lastAccountId.<expense|income|transfer>`, with `mm.lastAccountId` as the last one used for anything (the fallback, so nothing was lost). Refunds share the expense account; trades use the fallback; the shortcuts use the transfer one. A new transaction follows the type's account until an account is picked.
    - How it opens: `app-shell.tsx` keeps the last page that isn't Add or Edit (its outlet element and location, kept in state during render) and renders it under the form inside `UNSAFE_LocationContext.Provider`, so it stays mounted and keeps its own location; opened directly, Home is underneath. `routes/transaction-form.tsx` is the panel shell (loading, error, empty state): `ResponsivePanel desktop="side" history={false}`; closing slides it out, then `onClosed` goes back (new `onClosed` prop on Base UI's `onOpenChangeComplete`; `PanelContent` gained `initialFocus`). `useBlocker` asks before the browser's Back discards changes. `lib/form-background.ts` tells the form whether a page is underneath (go back to it) or not (go to Home). `router.tsx` skips the view transition into and out of the form; `lib/nav.ts` exports `isForm`, and `scrollKey` gives the form the page's key, so the page keeps its scroll.
    - Keys: Enter saves; ⌘Enter (Ctrl+Enter) saves and starts another (type, account, currency and date stay); Esc closes. The keys dialog lists ⌘Enter.
    - E2E: `e2e/helpers.ts` `selectAccount(page, label, name)` (chip → sheet), `accountChip`, `chooseType` (More for Refund, Buy and Sell investment), `pickCategory(page, parent, child?)`, `showAllCategories`, `setCurrency`, `openDetails`, `setDate`; `fillTxn` uses them. Updated specs: 01, 02, 03, 04, 05, 06, 07, 08, 11, 12, 17, 18, 19, 22. `e2e/screens/pages.spec.ts` no longer excuses Edit's target-size issue (the `KNOWN` list is empty).
  - Session C (2026-12-22; tests, screens and docs, plus three fixes the new tests and screens found):
    - `e2e/25-add-edit.spec.ts` (11 tests, its own synthetic accounts): a USD 37 spend estimated (≈ ₹3,163.50), then **Actual charge** ₹3,170 without "est."; Food → Other saved as Food and reopened as "Food › Other"; **N** over `/transactions?type=expense` with the list still underneath, amount, Tab, "gro", Enter, Enter, back to the same filtered list; ⌘Enter keeping the panel with the amount cleared; Back and Esc with unsaved changes (Keep editing, Discard), Esc with nothing typed; Record refund (Refund, account, category, merchant); Transfer presets and **Received** to the AED account; an Inbox item's closed Details with the merchant and the time on the date chip; Invest from an instrument's page with shares and charges, the page underneath and marked in the sidebar; on a phone, the keypad's 120 + 45 = 165 and From message opening in the sheet.
    - `e2e/screens`: `pages.ts` entries take an `act(page)` step; new pages `add-over-list`, `add-sum`, `add-category-level`, `add-foreign`, `add-transfer`, `edit-message`. `seed.setup.ts` posts one made-up Axis card message to `/api/inbox` and confirms it (Chai Point), so Edit shows **From message**.
    - Fixes: the Account and Date chips moved above the amount (`transaction-form.tsx`), so Tab goes from the amount to the category search on the Mac (🧪 6) and the chips stay in view under the Mac's open grid. `components/ui/disclosure.tsx`: the `<summary>` has `data-base-ui-swipe-ignore`; in a phone sheet that fits its content, a press on From message (any `Disclosure`) started Base UI's swipe and captured the pointer, so the click never opened it. `app-shell.tsx`: the sidebar, rail and tab bar read the page underneath's location, so they mark its section (Home under a directly opened Edit), not the form's URL.
    - Docs: SPEC v0.37 (§6.2 as built: a category with sub-categories picked at once, the save button always enabled, the chips and the message's time, `?merchant=`); DESIGN.md §1, §7 (the Add/Edit form rewritten, the routes, the per-type account keys, the account sheet, no page transition into the form, the form's keys), §8 (nine U7 decisions), §9; README "Add and edit (Phase U7)".
- New dependencies: none (Sessions A–C).
- Deviations from this plan (and SPEC updates):
  - Session A: tapping a top-level category that has sub-categories picks it at once (shown "Food › Other") and opens its sub-categories, rather than picking nothing until a sub-category or Other is tapped: one tap fewer for the common case, and the current E2E specs that click a parent still work. Other then reads as chosen.
  - Session A: on touch the amount is a real text field with `inputmode="none"` (the iPhone's keyboard stays closed, the keypad types into it) instead of a button styled as a field: Playwright's `fill`, VoiceOver and a hardware keyboard all work. The field shows the sum as typed ("1,250+45") with "= 1,295" under it, rather than the result large and the sum small as in the wireframe.
  - Session A: the chips' and the account rows' accessible names come from their visible text (axe `label-content-name-mismatch`): "Account: HDFC Savings ··4321", "Date: Today"; an account row's name starts with the account's name, followed by its details and balance.
  - Session B: **Add expense** stays enabled until the amount and category are set; pressing it says what's missing ("Enter an amount", "Choose a category"), as before (02 tests it), rather than a disabled button that doesn't say why.
  - Session B, corrected in Session C: the Account (From, To) and Date chips sit **above the amount**, so they stay in view whatever the categories show, and Tab goes from the amount straight to the category search (🧪 6; under the amount, as Session B had them, Tab went to the Account chip, which 25-add-edit found). On the Mac, Add opens with the grid and the search showing. On touch the categories start collapsed and the keypad shows.
  - Session B: the keypad gives way when another text field takes focus or the category grid opens; tapping a chip leaves it (hiding it on focus moved the "fit" sheet under the finger, so the tap missed).
  - Session B: Chrome names the chips "Account : HDFC ··4321" and "Date : Today" (a space before the visually hidden colon); the helpers accept both.
  - Session B: the message's time shows on the date chip ("Today, 07:45") and in Details' summary, not on a line of its own; the date sheet repeats it (`event-time`).
  - Session B: Edit's title names the type ("Edit expense", "Edit refund"); while the data loads it reads "Edit transaction". Record refund is offered on expenses.
  - Session B: the foreign line reads "Estimated ≈ ₹1,710 · 1 USD = 85.5 INR · 21 Dec · Actual charge ›"; Actual charge opens a field labelled **Actual charge** (prefilled with the estimate) with **Use estimate** beside it. The errors read "Enter the amount paid, or the actual charge" and "No exchange rate available: enter the actual charge".
  - Session B: the chosen category is always the first suggestion chip. The chip row is remounted when its chips change: the recent categories arrive after the form, and scroll snapping kept the row snapped to All, scrolled to its end.
  - Session B: closing goes back by whether a page is underneath (`FormOverPageContext`) rather than `history.state.idx`: the command palette navigates with `replace`, which left `/add` at index 0 and sent Esc to Home.
  - Session B: the blocker ignores a Back to the same location: the account, date and currency sheets push an entry of their own for the same URL, and blocking its pop would make React Router call `history.go(0)` (a reload).
  - Session B: the Unlock month dialog's form is portaled, but React bubbles its submit through the component tree; the banner's wrapper stops it, so unlocking doesn't also save the transaction.
- Known issues / follow-ups:
  - On the iPhone the sheet fits its content, so it grows and shrinks as the keypad shows and hides (opening the category grid, then tapping the amount). The owner's 🧪 on the iPhone decides whether it should keep one height.
  - Under the modal panel the page is hidden from the accessibility tree (Base UI), so tests read it by CSS (`main h1`), not by role.
- Checks (Session B): `pnpm format:check`, `typecheck`, `lint` clean; `pnpm test` all green (core 451, parsers 81, sms-sweep 27, API 224, import 24, web 157); `pnpm build` (main chunk 977.12 kB, gzip 310.98; 882.29 kB was the last recorded figure, after U4, before U5 and U6); `pnpm test:e2e` 123 passed; `pnpm screens` add, edit and the gallery's add-form pages on phone and desktop, light and dark: 21 passed with axe, images reviewed.
- Checks (Session C): `pnpm format:check`, `typecheck`, `lint` clean; `pnpm test` all green (core 451, parsers 81, sms-sweep 27, API 224, import 24, web 157); `pnpm build` (main chunk 977.16 kB, gzip 311.02); `pnpm test:e2e` 134 passed; `pnpm screens` every page on phone and desktop, light and dark: 229 passed with axe (the seed and 57 pages each); the new Add and Edit images reviewed.
- Notes for the next phase:
  - U8 (Inbox): Edit on an item opens this form in Inbox mode (router state `inbox`, `draftState` in `lib/transaction-form.ts`, Confirm through `useConfirmInbox`); it opens over the Inbox like any page, and `goBack()` returns there with `replace`. The account and date sheets, `CategoryPicker` (collapsed with `suggested`) and `AccountChip` can be reused for the Inbox's own rows.
  - U9 (Transactions): the form already opens as a side panel beside the list, which stays mounted with its filters and scroll (AppShell's kept page); master–detail can build on that rather than a second layout.
  - Any element inside a phone sheet that isn't a button, link, input or label and must take a click needs `data-base-ui-swipe-ignore` (see the `Disclosure` fix).
  - Session B (done): wire the parts into the form. `CategoryPicker` is controlled (`expanded`); collapse it while the keypad shows and pass `search` on the desktop. `AmountField`'s `pad` follows `useLayout().coarse`. The form evaluates amounts with `evaluateAmount` wherever it used `parseAmount`.
- Owner verified on:

---

## Phase U8: Inbox: see what will be recorded

**Status:** 🔍 · **Size:** M · **Depends on:** U2, U7 · **Feedback:** FB5 · **Research:** [02 §3](docs/ux/research/02-add-inbox-dataset.md#3-inbox-review-queue) · **Decisions:** D9

### In plain words
Each Inbox item looks exactly like the transaction it will become: category icon, merchant, amount, account logo, date and time. Chips say what's missing or unusual (Category?, Not your account, Possible duplicate). **Confirm** records it in one tap; tapping the item opens the same form as Edit, filled in. **Ignore** (or a swipe to the left) dismisses it, with Undo. **Confirm all ready** records every complete item at once, with one Undo. On the Mac the list sits on the left and the form on the right, driven by the keyboard.

### 🙋 Your actions
- **After:** approve the deploy; review a day's messages on the iPhone and on the Mac; run 🧪.

### Context
- `apps/web/src/routes/inbox.tsx`: `ItemCard` shows a title (merchant, else category, else type), type · day · time, the amount, badges (flags, account name, "Partly recorded", "N messages"), `why`, "Probably nothing to record", the raw SMS clamped to two lines, inline selects for missing fields, and Confirm, Edit (navigates to `/add` with router state), Merge with each candidate, Ignore (Undo in the toast). `OtherMessages` lists unparsed messages with Add as transaction, Ignore and Ignore all.
- `missingFields`, `mergeCandidates` and the item fields come from `packages/parsers/src/items.ts`. Items arrive oldest first.
- `transaction-row.tsx` renders saved transactions; it takes a `Transaction`, not a draft.

### Research and decisions
- Draw the card with the ledger row's own renderer from the same draft that Save writes, so the preview can't drift from the record (02 §3).
- Status chips that name the problem; visible Confirm and Ignore with swipe only as a shortcut; Undo instead of confirmation dialogs; tap opens the prefilled editor; group by day; end with "All caught up" (Monarch, Copilot, Simplifi, Origin).
- Bulk confirm only for complete items with no warnings, listed first, with one Undo and a cap (Copilot: 25).
- **D9** (recommended): bulk confirm with Undo, at most 25 items per batch.

### Design
**iPhone**
```
Inbox                                  [Paste]
12 to review · 8 ready            [Confirm 8 ready]
TODAY
┌──────────────────────────────────────────┐
│ 🍔  Swiggy                        −₹450  │  ← the ledger row, from the draft
│     Food › Food delivery · 🏦 ··4321     │
│     13:05 · ✓ Ready         [Ignore] [Confirm] │
└──────────────────────────────────────────┘
┌──────────────────────────────────────────┐
│ ❔  UPI · 98xxxx@ybl            −₹1,200  │
│     🏦 ··4321 · 11:40                    │
│     Category? [Pick ▾]       [Ignore] [Confirm] │  ← one missing field: fix on the card
└──────────────────────────────────────────┘
┌──────────────────────────────────────────┐
│ ⇄   HDFC → Axis                ₹25,000   │
│     Transfer · 2 messages · Possible duplicate: ₹25,000 on 19 Dec [Merge] │
└──────────────────────────────────────────┘
YESTERDAY …
OTHER MESSAGES (5) ▸                [Ignore all]
```
- Swipe left = Ignore (with Undo); a long press or ⋯ on Ignore offers a reason (Not a transaction, Duplicate, Not mine, Other) for U2's `ignore_reason`.
- Tap = the U7 form in Inbox mode (sheet), with the SMS under **From message**, and Confirm, Merge and Ignore in its footer.
- Empty: "All caught up", with the time and channel of the last message received ("Last message 13:05 · iPhone Shortcut"), which also shows that capture works.

**Mac**: two panes. Left: the list (420 px) with day groups. Right: the selected item in the U7 form, the SMS above it, Confirm / Merge / Ignore below. Keys: `j`/`k` or arrows to move, Enter to confirm, `I` to ignore, ⌘Z to undo.

### Scope
**In:** the card on the ledger renderer, chips, quick fixes, the form for an item, swipe and Ignore reasons, bulk confirm with Undo, day groups, the desktop two-pane layout and keys, Other messages and Paste restyled.
**Out:** Make template (9c), notifications (10c), auto-confirm rules (Phase 14).

### 🤖 Agent checklist
- [x] U8.1 `TransactionRow` renders a draft as well as a saved transaction (one renderer); `InboxItemCard` is built on it, with the status chips.
- [x] U8.2 Quick fixes on the card when exactly one field is missing (the category or account sheet from U7); otherwise **Review** opens the form.
- [x] U8.3 *(the phone's sheet and Merge in Session B; the Mac's pane in Session C)* Tapping an item opens the U7 form in Inbox mode (sheet on the phone, right pane on the Mac); Merge shows both sides before merging.
- [x] U8.4 Ignore by button and by swipe (U3's swipe row), Undo in the toast; the reason menu writes `ignore_reason` (U2).
- [x] U8.5 Bulk confirm: `POST /api/inbox/confirm-many` (≤ 25 items, one D1 batch, all or nothing, one `confirmed` event each) and `POST /api/inbox/unconfirm` (Undo: soft-deletes exactly those transactions, returns their messages to pending, writes `unconfirmed` events; refused for a transaction edited since or in a locked month). A sheet lists the items before confirming.
- [x] U8.6 Day groups, newest first; counts in the header; "All caught up" with the last message's time and channel.
- [x] U8.7 Desktop two-pane layout and keys.
- [x] U8.8 Other messages and Paste restyled (Paste opens as a sheet; `/inbox/paste` still works).
- [x] U8.9 Tests: parsers (the "ready" rule), API (confirm-many atomic; unconfirm; locked month; events), E2E `18-inbox.spec.ts` updated, plus bulk confirm and Undo, swipe to ignore on a phone viewport, tap → prefilled form, desktop keys.
- [x] U8.10 Screenshots reviewed; DESIGN.md §22; completion record; 🙋 deploy with approval *(the deploy is still the owner's)*.

### 🧪 How you verify
1. Paste five bank SMS → each item reads like a ledger row: icon, merchant, category, account logo, amount, time.
2. An item without a category shows **Category?** with a picker → pick one → it turns **Ready**.
3. Tap an item → the form opens filled in → change the merchant → **Confirm** → it's in Transactions with your merchant.
4. Swipe an item to the left → it goes, with **Undo** → Undo brings it back.
5. **Confirm N ready** → the sheet lists them → Confirm → all are in Transactions; **Undo** → they're back in the Inbox and gone from Transactions.
6. Mac: `j`/`k` move between items, Enter confirms, `I` ignores.

### Completion record
- Built in three sessions as the owner chose (2026-12-22, U8 planning): **Session A** the ready rule, `confirm-many`, `unconfirm` and the data hooks (nothing changes for the user); **Session B** the phone Inbox (U8.1–U8.4, U8.6 and the bulk sheet); **Session C** the Mac's two panes and keys, Other messages, the Paste sheet, E2E, screens and docs (U8.7–U8.10).
- Owner's choices (2026-12-22, SPEC v0.38): **Undo on every confirm**, single or bulk, through one unconfirm endpoint; on the Mac the form sits **in the page** beside the list (not U7's modal panel), so `j`/`k` keep working.
- Completed on: 2026-12-22 (Session C; awaiting the owner's 🧪 on the iPhone and the Mac, and the deploy).
- What was built (key files):
  - Session A (2026-12-22; nothing visible changes):
    - SPEC v0.38 (§6.7, decision log, changelog): the ready rule, the batch all or nothing, Undo on every confirm and when it is refused, the Mac's list and form, Paste as a sheet, All caught up.
    - `packages/parsers/src/items.ts` `itemStatus(item, draft, { candidates, currencyOf, isLocked })` → `{ missing, warnings, ready }` (warnings: `not_yours`, `card_closed`, `duplicate`, `recorded`, `suggest_ignore`, `foreign_estimate`, `locked`); 7 tests in `test/items.test.ts`.
    - `packages/core/src/schemas.ts`: `INBOX_BATCH_MAX` (25), `InboxConfirmManySchema` (1–25 items, a message in one item only), `InboxConfirmManyResult`, `InboxUnconfirmSchema` (1–25 distinct ids), `InboxResponse.latest`. `message-events.test.ts`: confirm, Undo, confirm again (the dataset needed no change).
    - `apps/api/src/lib/transactions.ts`: `prepareTransaction` (validate and build the statements, no write) and `createTransaction` on it, unchanged in behaviour; `loadBatchContext` (month locks, accounts, categories, settings, and the current rates only when an item has a foreign side: about 5 queries for 25 items, within D1's 50 per request; a batch counts as one); `derivedAmounts` takes the batch's base currency and rates.
    - `apps/api/src/routes/inbox.ts`: `POST /confirm-many` (pending check in lists of 90 ids, one batch of transaction + messages + `confirmed` event per item; a rule error is prefixed with the item's merchant, e.g. "SHOP 202: Choose a category"); `POST /unconfirm` (one batch: transactions soft-deleted, their trades as Delete does, messages back to `pending`, one `unconfirmed` event each carrying the confirm's group kind and template ids); `GET /` returns `latest`. 10 new tests in `test/inbox.test.ts`.
    - `apps/web/src/data/inbox.ts`: `useConfirmManyInbox`, `useUnconfirmInbox`.
  - Session B (2026-12-22; the phone Inbox):
    - `components/transaction-row.tsx`: `TransactionRowView` (a link, a button or a plain block) draws saved transactions and Inbox drafts alike; `TransactionRow` wraps it for the ledger. Every row's account now shows its 16 px logo and "Name ··last4" (`components/institution-logo.tsx` gained size 16: no card badge, and no monogram letter at that size).
    - `lib/inbox-ui.ts` (free of `@mm/parsers`, so the main chunk can use it): `draftToCreate` (from the route), `rowFromDraft`, `groupByDay`, `ignoreEvent`, `undoEvent` (moved from `lib/inbox.ts`, which re-exports it), `quickFixFor`, `mergeAdds`, `IGNORE_REASON_LABEL`, `CHANNEL_LABEL` (shared with `FromMessage`). 9 tests in `lib/inbox-ui.test.ts`.
    - `components/inbox/`: `inbox-item-card.tsx` (the row, chips, Ignore and Confirm, or Review when the form is needed; the card sits in a full-swipe `SwipeRow`); `status-chips.tsx`; `category-sheet.tsx` (U7's picker, expanded, in a sheet) and U7's `AccountSheet` for the quick fixes; `ignore-button.tsx` (Ignore + the reasons menu, which a long press also opens on touch); `merge-sheet.tsx` (this message, each existing transaction, and what merging adds); `bulk-confirm-sheet.tsx`; `form-actions.tsx` (Ignore and Merge in the form's footer); `use-inbox-actions.ts` (confirm, confirm all, merge, ignore, each with its toast; Undo on Confirm calls `unconfirm`; `undoLast()` keeps the last Undo for ⌘Z); `inbox-cards.gallery.tsx`.
    - `components/swipe-row.tsx`: `fullSwipe` (room past the buttons; resting at the end runs the first action, on `scrollend` or a 150 ms pause in scrolling) and `menu={false}`; a gallery case.
    - `routes/inbox.tsx` rewritten: "N to review · M ready", **Confirm M ready** (the first 25), day groups newest first, "All caught up · Last message … · channel" from `latest` (`useInboxItems` returns it). The card's picks live on the page, so Confirm all ready records them.
    - The form (Inbox mode): the item's messages under From message, open; Ignore and Merge beside Confirm; its Confirm toast has Undo (`useUndoConfirm`). `InboxFormState.inbox` gained `messages` and `candidates`.
    - `packages/parsers` `mergeCandidates` is generic, so it returns the caller's full transactions (the merge sheet draws them).
    - E2E 18, 19 and 25 follow the new card (quick fix sheet, tap the row, From message, All caught up); `e2e/screens/pages.ts` gained `gallery-inbox-cards` and `gallery-swipe-row`.
  - Session C (2026-12-22; the Mac, Paste, E2E, screens, docs):
    - **The Mac's pane** (U8.7): `routes/inbox.tsx` at layout `desktop` is a grid, the list (420 px) and `components/inbox/inbox-pane.tsx` (`TransactionForm` with the new `chrome="inline"`: a plain `<h2>` instead of `PanelHeader`/`PanelTitle`, `titleId` names the pane's region "Review message"; `group/panel` with `data-panel="inline"` spaces body and footer; sticky, scrolling inside). Selection in `?item=` (replace); default the first item, and once the selected one is confirmed, merged or ignored, the next (`selectedIndex`, `stepKey`, `keyAfter` in `lib/inbox-ui.ts`, 3 tests). The pane is keyed by item and its card picks. Switching items with unsaved changes asks "Discard changes?". The card's `selected` ring and `data-selected`/`aria-current`. Tablets keep the list and open U7's dialog.
    - **Keys** (U8.7): `inboxKeyFor` in `lib/hotkeys.ts` (3 tests): j/↓, k/↑, Enter (submits the pane's form, so what is confirmed is what the pane shows), I, ⌘Z/Ctrl+Z (`undoLast()`, any layout). Not while typing, with a panel open, or inside a menu, dialog or confirm; arrows stay with inputs and the type's segments; Enter on a focused button presses it. The keys dialog has an Inbox group.
    - **Other messages** (U8.8): `components/inbox/other-messages.tsx`, a `Disclosure` "Other messages (N)" with Ignore all inside, each SMS with sender, channel and time, Ignore and Add as transaction, in a full-swipe `SwipeRow`.
    - **Paste as a sheet** (U8.8): `lib/nav.ts` `isForm` → `isOverlay` (Add, Edit, Paste) and `overlayBackground` (the Inbox under Paste opened directly, lazily loaded by the shell); `FormOverPageContext` now holds the page's path (`useFormBackgroundPath`); `routes/inbox-paste.tsx` in a `ResponsivePanel` (dirty with text; Back through `useBlocker`), back to the Inbox after adding.
    - E2E: `e2e/helpers.ts` gained `inboxItem`, `reviewForm` (dialog or pane), `quickFixCategory`, `ignoreWithReason`; `pickCategory` and `openDetails` take a sheet or the pane. 18, 19 and 25 scoped to the form (on the 1280 px E2E window the form is now the pane); new `26-inbox-review.spec.ts` (11 tests: Paste sheet, Confirm N ready + Undo, single Confirm + Undo, Ignore reason in the dataset, Merge both sides, the Mac's pane and keys with Discard changes?, phone tap → form → merchant, phone full swipe + Undo, quick fix → Ready, All caught up).
    - Screens: `inbox` → `inbox-list`, plus `inbox-quick-fix`, `inbox-bulk`, `inbox-merge`, `inbox-pane`, `inbox-empty` (GET /api/inbox answered with no messages and a Shortcut `latest`), `inbox-paste` (now the sheet); `pages.ts` gained `onPage` and `before`; `seed.setup.ts` pastes six made-up messages (two ready, a missing category, a possible duplicate, not your account, a promotion). All axe-clean at phone, tablet and desktop, light and dark; images reviewed.
    - Docs: DESIGN.md §6 (`confirm-many`, `unconfirm`, `latest`), §8 (nine U8 decisions), §9 (E2E 26), §22 rewritten; README's Inbox section.
- New dependencies: none.
- Deviations from this plan (and SPEC updates):
  - Session A: "edited since it was confirmed" is `updated_at ≠ created_at` on the transaction (an edit, a delete or a merge into it moves it). Changing only its labels doesn't (labels are another table), so Undo after a label change still works and the labels go with it.
  - Session A: `confirm-many` refuses fund buys and sells ("confirmed one at a time"): they need their folio and holding, which the batch doesn't load. The ready rule never offers them.
  - Session A: the plan's Context said items arrive oldest first; `buildInbox` already sorts them newest first.
  - Session B: the quick-fix category sheet uses the picker without its desktop type-ahead (with it, "Other" can't close the sheet); the Mac's pane in Session C has the full form.
  - Session B: the card's ⋯ menu from `SwipeRow` is off (`menu={false}`): Ignore is a visible button, and its reasons are the chevron beside it, so a second ⋯ would only repeat them.
  - Session B: a card that needs more than one field (or the form: a foreign amount, a fund) shows **Review** instead of Confirm; a locked month shows Review too.
  - Session B: the parser-free parts sit in `lib/inbox-ui.ts`, not `lib/inbox.ts` (which imports `@mm/parsers`), so the Add form can use them without pulling the parsers into the main chunk (checked: `hdfc-card-spent` is only in the parsers' chunk).
  - Session C: the plan's `onConfirmed` prop wasn't needed: the form's existing `onDone` runs after Confirm, Merge and Ignore, and the pane passes "select the next item".
  - Session C: Other messages' **Ignore all** sits inside the open disclosure (a button inside `<summary>` isn't its own control), so it takes one tap to open first.
  - Session C: the phone tab bar's and tablet rail's links lost their `aria-label={tab.label}`: with the Inbox badge showing, axe flagged `label-content-name-mismatch` ("6Inbox" visible, "Inbox" as name); the name now comes from the content ("6 waiting Inbox"), as in the sidebar. Seen first now because the screens seed has pending messages.
  - Session C: Paste goes to the Inbox after adding even when opened over another page (the palette's "Paste messages"); closed without adding, it goes back where it was.
- Decided by the agent for the owner (2026-12-22, to review):
  - The Mac's keys act only at the desktop layout (where there is a selection); ⌘Z works on every layout. `I` from the keyboard logs the item's proposal like the card's Ignore (`editorOpened: false`), though the form is showing in the pane; Ignore and Confirm from the pane's own buttons log `editorOpened: true`.
  - Enter confirms by submitting the pane's form rather than the card's draft, so an edit in the pane is never lost and a missing field shows its error there.
  - The selection uses `replace`, so Back leaves the Inbox instead of walking back through items.
- Known issues / follow-ups:
  - On touch (phone and tablet) the form for an item opens with the keypad showing, as U7's sheet does for Add (the panel's initial focus is the amount); for a Review, starting in the category might suit better. Left for the owner's 🧪.
  - Leaving the Inbox page (another tab, the sidebar) with unsaved changes in the Mac's pane doesn't ask first; only switching items does.
  - Times in the screens read "13:05 UTC+5:30" because the machine taking them isn't on IST (the app shows the offset when it differs from the device's, as designed).
- Checks (Session A): `pnpm format:check`, `typecheck`, `lint` clean; `pnpm test` all green (core 452, parsers 88, sms-sweep 27, API 234, import 24, web 157); `pnpm build` (main chunk 977.67 kB, gzip 311.17); `pnpm test:e2e` 134 passed.
- Checks (Session C): `pnpm format:check`, `typecheck`, `lint` clean; `pnpm test` all green (core 452, parsers 88, sms-sweep 27, API 234, import 24, web 172); `pnpm build` (main chunk 989.20 kB, gzip 314.28; `@mm/parsers` only in its own chunk; the Inbox chunk 18.5 kB, Paste 2.4 kB); `pnpm test:e2e` 145 passed (full suite); `pnpm screens` axe-clean, the Inbox's seven screens reviewed at phone, tablet and desktop, light and dark.
  - E2E `07-month-close.spec.ts` "the wizard works on a phone" raced in full runs: More's Month close row also reads "Close November 2026", so the next click sometimes hit it before the page changed. The test now waits for `/months` first (test-only fix).
- Notes for the next phase:
  - Session C: `StatsBody` (`components/stats/stats-body.tsx`) owns the selection: `params.selection`, `selectedBucket`, `crumbs` (only the month level is wired; extend `path` with `cat`, `merchant`, `explain`, `part` and render their details inside `SelectionFrame`), `selection.select(level, value)` and `selection.stepTo(crumb.selection, levels)`. `MonthDetail`'s **Top changes** rows are plain (`Row` without `onClick`): give them `onClick={() => select('cat', key)}`. `MerchantsCard` rows still link: switch to `select('merchant', key)`. Replace `legacy-cards.tsx` (the three cards and their `selection-panel`) and `chart-total-cash` (10's AED and axis tests, 16's heading, the phone test). `ImportedShade`, `ChartReadout`, `MonthButton`, `useMoneyAxis` and the memoised-rows + bar-click pattern are ready for Where it went (By month) and Net worth.
  - Session B: the card's status is `itemStatus(item, { ...item.draft, ...picks }, { candidates: mergeCandidates(item, nearby).length, currencyOf, isLocked: useLockedMonths() })`; "Confirm N ready" takes the first 25 ready items. Undo calls `useUnconfirmInbox` with the transaction ids (`/confirm` returns the transaction, `/confirm-many` returns `transactionIds`); a 409 from it goes to a toast as it is.
  - Session C: DESIGN.md §6 needs the two endpoints and `latest`.
  - Session C: the pane can reuse `InboxItemCard` (it has a `selected` prop, unused so far) for the list and `TransactionForm` with `inbox` state (`messages`, `candidates`) for the form; ⌘Z calls `undoLast()` from `use-inbox-actions.ts`. E2E helpers to add: the quick fix is the button "Category? Pick a category" and a sheet named "Category"; tapping an item is `getByTestId('inbox-row')`; the reasons are the button "Ignore with a reason".
  - Session C, for U9 and later: `TransactionForm` has `chrome="inline"` for a form in the page (U9's list-and-detail on the Mac could reuse it); `isOverlay` in `lib/nav.ts` is the one list of routes that open as a sheet over the page; `FormOverPageContext` now holds the page's path (`useFormBackgroundPath`). E2E: on the 1280 px E2E window an Inbox item's form is the pane, so find it with `reviewForm(page)` and scope `pickCategory`/`openDetails` to it. The screens seed now has pending Inbox messages, so the Inbox badge shows on every page's navigation.
- Owner verified on:

---

## Phase U9: Transactions list

**Status:** 🔍 · **Size:** M · **Depends on:** U7 · **Feedback:** FB8 · **Research:** [01](docs/ux/research/01-shell-native-feel.md) (lists, master–detail)

### In plain words
The list reads like a banking app: transactions grouped by day with each day's total, category icons and account logos on every row, a search field and filter chips instead of four drop-downs. On the Mac it becomes a table with the form in a side panel, so you can fix a transaction without leaving the list.

### 🙋 Your actions
- **After:** approve the deploy; run 🧪.

### Context
- `apps/web/src/routes/transactions.tsx`: month picker, debounced search (`q`), four native selects (account, category, type, label), rows grouped by day, the range mode used by Reports' drill-down (`from`, `to`, `kind`, `merchant` with **Back to months**), Export CSV. Every filter lives in the URL (`lib/use-url-params.ts`); Home, Reports and the month pages link into it with those parameters.
- `components/transaction-row.tsx` (U8 makes it render drafts too).

### Design
**iPhone**
```
Transactions                                [🔍]
‹ December 2026 ›          Spent ₹48,250 · In ₹1,20,000
(Account ▾) (Category ▾) (Type ▾) (Label ▾)        ← chips; a set filter is filled, with ✕
TODAY                                       −₹1,650
 🍔 Swiggy                                   −₹450
    Food › Food delivery · 🏦 HDFC · 13:05
 🚕 Uber                                     −₹320
YESTERDAY                                   −₹3,200
 …
```
- Each chip opens a sheet (accounts with logos; categories as the icon tree; types; labels). A drill-down range shows as one chip ("1–30 Nov · Food ✕").
- Day headers stick while scrolling and show the day's net spending. Tapping a row opens the U7 form as a sheet.
- ⋯ in the header: Export CSV.

**Mac**
```
┌ Transactions   ‹ Dec 2026 ›   [🔍 search…]  (Account ▾)(Category ▾)(Type ▾)(Label ▾)   [Export] ┐
│ Date      Time   Description          Category              Account          Amount  │
│ 21 Dec    13:05  Swiggy               🍔 Food › Delivery     🏦 HDFC ··4321    −₹450  │ ← click: form in a side panel
│ …                                                                                    │
└──────────────────────────────────────────────────────────────────────────────────────┘
```
- The selected row is in the URL (`?txn=<id>`), so Back closes the panel. Keys: `j`/`k`, Enter to open, `/` to search, `N` to add, Esc to close.
- Sorting by date (default) or amount, within the loaded month.

### Scope
**In:** the row's final look (category icon tile; for transfers both account logos; for trades the instrument), day groups and totals, filter chips and sheets, the header summary, the desktop table with side panel and keys.
**Out:** bulk editing several transactions; saved filters.

### 🤖 Agent checklist
- [x] U9.1 Row: category icon tile (expense, income, refund), transfer icon with both accounts' logos, the instrument for investments and redemptions; title, subtitle (category path · account), amount with the R22 sign and colour, the foreign amount or received amount, time, label chips, lock icon, Imported marker. (The look was built in U8 Session B; U9 Session A moved its logic into `rowParts` in `lib/transaction-row.ts` and added `showDate`.)
- [x] U9.2 Day groups with sticky headers and day totals (a pure helper with tests).
- [x] U9.3 Filter chips and sheets over the same URL parameters, so every existing link (Home, Stats, month pages) still lands on the right filter; the drill-down range as a chip.
- [x] U9.4 Header: month switcher, summary of the filtered list, search, ⋯ with Export CSV.
- [x] U9.5 Desktop table, side panel with the U7 form, `?txn=` in the URL, keys. (Session B: the form sits in the page beside the table, as in the Inbox, not in U7's modal side panel.)
- [x] U9.6 Tests: helper tests; `02-transactions`, `08-labels`, `10-reports` (drill-down) updated where selects became chips; new E2E for filter chips, the desktop side panel and day totals.
- [x] U9.7 Screenshots reviewed; DESIGN.md §7; completion record; 🙋 deploy with approval. (The deploy is left for the owner.)

### 🧪 How you verify
1. iPhone: Transactions shows days with their totals; tap **Category** → Food → the list filters and the chip reads "Food ✕".
2. Search "swiggy" → only matching rows.
3. Mac: click a row → the form opens beside the list; change the note → Save → the row updates and the list stays where it was; `j`/`k` move.
4. From Stats or Home, a category's spending still opens exactly its transactions.

### Completion record
- Built in three sessions (plan of 2026-12-22): **Session A** the helpers, SPEC v0.39 and the list at every width (day groups and totals, the header and summary, filter chips and sheets, search, sort, Export); **Session B** the Mac's table, the in-page pane with `?txn=`, and the keys; **Session C** the cross-page checks, docs and 🔍.
- Completed on: 2026-12-22 (Sessions A, B and C)
- What was built (key files):
  - Session A (2026-12-22):
    - SPEC v0.39: §6.2 "The list" (day groups and the day-total rule, the summary, filter chips and their sheets over the same URL parameters, the range chip, search, sort by amount, Export CSV, the Mac's table and pane with `?txn=` and keys); §6.12 `/` focuses the search on Transactions and opens ⌘K elsewhere; decision log and changelog.
    - `packages/core/src/summary.ts` `ledgerTotals(txns, baseCurrency)` → `{ spent, income, unconverted }`: the rule of Home, Budgets and `/api/spending` (confirmed, no Value change, expenses − refunds, the base amount or the base-currency amount). 5 tests, one comparing it with `baseMonthSummary`.
    - `apps/web/src/lib/transactions-list.ts`: `readListParams`, `listQuery` (moved out of the page unchanged), `FILTER_KEYS`, `RANGE_KEYS`, `exportSpan`, `listMeasure`, `dayTotal`, `groupLedger`, `sortLedger`, `rangeText`, `TYPE_FILTER_LABEL` (the Add form's names), `summaryParts`. 14 tests.
    - `apps/web/src/lib/transaction-row.ts`: `rowParts` (kind, type icon, category, title, `categoryText` for a table column, account and counter, subtitle parts, tone, sign, amount, secondary as data), `rowInstrument`, `secondaryText`; `RowTxn` moved here. 10 tests. `TransactionRowView` reads it, with the same DOM, texts and test ids, plus `showDate` (the subtitle starts with the day label, `txn-date`).
    - `apps/web/src/components/transactions/`: `filter-bar.tsx` (a `ChipScroller` "Filters": the range chip first, Account, Category, Type, Label, Clear filters), `category-filter-sheet.tsx` (the icon tree; tapping a category picks it and shows All Food and its sub-categories; archived and system ones listed), `option-sheet.tsx` (Type and Label; `Selected` check), `day-group.tsx` (sticky header, `h2` day label, `day-total` with an sr-only "spent"/"refunded"/"income"), `list-header.tsx` (Search toggle and ⋯ List options with Sort and Export CSV on phone and tablet; the search field, ⋯ with Sort, and an Export CSV button on the Mac; month picker or the label's line; the summary). The Account filter reuses U7's `AccountSheet` (all accounts, closed ones marked Closed), which gained `onClosed`.
    - `apps/web/src/lib/use-export-transactions.ts` (Export CSV, still through `fetchTransactionsForExport` from `@/data`); `afterPanelEntry` in `lib/use-back-to-close.ts`.
    - `routes/transactions.tsx` rewritten as the orchestrator: params → query → `useTransactions`; `ledgerTotals` for the summary ("19 transactions · Spent ₹2,220 · In ₹5,000"; the count is its own span); `groupLedger` or `sortLedger` (flat, rows with dates). The debounced search, the empty, loading and error states and their texts are unchanged.
    - E2E: `e2e/helpers.ts` `filterBy`, `clearFilter`, `filterChip`; 02, 08 and 09 use `filterBy` instead of the selects (every assertion kept; 10-reports passes untouched); new `27-transactions-list.spec.ts` (6 tests: day totals and the summary, an income list's day totals, the drill-down range chip and Back to months keeping the Category chip; on a phone: Category → Food and its ✕ with Back leaving the list, Search, Sort by amount, sticky day headers). Screens: `transactions-filtered`, `transactions-category-sheet`, `transactions-sorted`, `transactions-range`.
  - Session B (2026-12-22; the Mac's table, the pane, `?txn=`, keys):
    - `components/transactions/ledger-table.tsx` `LedgerTable`: a grid of row links (decision 10), one `<Link>` per row on the grid's columns (subgrid): Date/time · Description (the 32 px category or type tile, the title, the lock, a dividend's instrument and the note, Imported and label chips, on one truncating line) · Category (`rowParts().categoryText`) · Account (logo + "Name ··4321", "A → B" for transfers) · Amount (R22, the secondary line under it). Sorted by date: day sections with sticky headers under the sticky column header, carrying Session A's `day-header`/`day-total`; sorted by amount: flat, the first column shows "Tue 11 Jul 2017, 13:05". The column headers **Date** and **Amount** are sort buttons (`aria-pressed`). A container query hides Account below 760 px and Category below 560 px of table (the pane open). Rows keep the phone row's test ids and add `data-testid="txn-row"`, `data-txn-id` and `aria-current` on the selected one.
    - `components/transactions/transaction-pane.tsx`: `TransactionPane` (a named `section`, sticky, scrolling inside, `TransactionForm chrome="inline"` keyed by id and `updatedAt`, with loading, error and "This transaction no longer exists" states) and `TransactionPaneSheet` (`?txn=` on a phone or tablet: the same form in U7's sheet or dialog, `history={false}`; closing removes `txn`).
    - `TransactionForm`: `onClose` draws a **Close** button in the inline header (`InlineClose`, exported with `INLINE_HEADER`); **Record refund** pushes `/add` in inline chrome (replace in a panel), so closing Add comes back to the list with the pane.
    - `routes/transactions.tsx`: the table at the desktop layout, and with `txn` set a grid `[table | 420 px pane]`; a row click pushes `?txn=` (`state.txnPushed`, `preventScrollReset`); switching rows (a click or `j`/`k` with the pane open) replaces; `closePane()` goes back when the entry was pushed, else removes `txn`, then focuses the row. Unsaved changes: switching, Close and Esc ask "Discard changes?" (**Keep editing** / **Discard**); Back asks through a `useBlocker` mounted only while the pane is dirty and the router's current route is the list (`UNSAFE_DataRouterStateContext`; the page itself reads its kept location), so it never coexists with Add's or Edit's blocker.
    - Keys: `ledgerKeyFor` in `lib/hotkeys.ts` (`j`/↓, `k`/↑, Esc; 3 tests) and `lib/use-ledger-keys.ts` (tablet and desktop: focus moves through `[data-testid="txn-row"]`, with the pane open it switches it; Esc closes from the pane, a row or the page, not from the search field; arrows only from a row or the page). `/`: `hotkeyFor` returns `search` (tests); `use-global-keys.ts` sends `FOCUS_SEARCH_EVENT` on `/transactions` (the header focuses its field, opening it first on a narrow window) and opens ⌘K elsewhere. The keys dialog gained `/`, a Transactions group (J/↓, K/↑, Enter) and "Esc: close a sheet, a dialog or the form beside a list".
    - `lib/nav.ts` `withoutPane`: `scrollKey` and `rememberPath` ignore `txn`, so opening, switching or closing the pane never moves the list and a tab never reopens on the pane (2 tests). `app-shell.tsx`: `/transactions` is `max-w-6xl` on the desktop. Phone and tablet rows (`TransactionRow`) carry `data-testid="txn-row"` and `data-txn-id` for the keys. The desktop header lost its ⋯ (the column headers sort).
    - E2E: `27-transactions-list.spec.ts` gained an "on the Mac" group (5 tests: 🧪 3 row → pane named "Edit expense", the table still focusable, Save → "Saved", the pane closes, the row shows the note and has the focus, `scrollY` unchanged; `j`/`k`/Enter and `j` switching the pane, Back closing it; Discard changes? on `j` and on Back, Keep editing keeps the text, Discard switches, Esc closes, `/` focuses the search and opens ⌘K on Home; the Amount header sorting; `?txn=` opened directly with Close, and the same link as a sheet at 430 px). 11 (Category and Account are separate cells), 18 (the time cell has no " ·") and 25 (Record refund from the pane: Details looked up in Add's panel; back on the list with the pane) adjusted, every assertion kept. Screens: `transactions-pane`.
  - Session C (2026-12-22; inbound links, the Session B follow-ups, docs):
    - 🧪 4 in `27-transactions-list.spec.ts`: Home's category sheet (`/?month=2017-07`, Transport → See all) lands on `?month=&categoryId=` with "Category: Transport" and its one row; Net worth's account row on `?accountId=` with "Account: E2E List Bank" (kept when the month changes); Stats' category breakdown (Groceries) on the range chip "1 Jul 2017 – 31 Jul 2017 · spending" with "Category: Groceries" and "15 transactions · Spent ₹1,500"; ⌘K's "Search transactions for “Tasty”" on `?q=Tasty` with the field holding it. No code change was needed for these: every link already used the list's parameters.
    - Session B's known issues, all three fixed:
      - (1) A filter changed with the pane open: `useUrlParams` now keeps the history entry's state on its replace (the entry is the same, only its URL changes), so the pane's `txnPushed` survives; the row click also records `listSearch`. `closePane()` still goes back, and when the list's search differs from `listSearch` it then replaces the popped entry with the current filters (`restoreList`). Back from the list then leaves it. E2E: "a filter changed with the form open: closing it leaves one list entry".
      - (2) Sorted by date, a row without a time shows a muted "—" in the first column (`aria-hidden`; the day header carries the date). E2E: asserted on the 🧪 3 row.
      - (3) Leaving the page with unsaved changes in the pane: new shared `components/pane-leave-guard.tsx` `PaneLeaveGuard` (replaces Session B's `PaneBackGuard`) and core of it `leavesPage` in `lib/nav.ts` (2 tests): Back/Forward to another entry, or a push or replace to another page that isn't an overlay (Add, Edit, Paste keep the page mounted). Used by Transactions (`path="/transactions"`) and the Inbox (`path="/inbox"`, while the Mac's pane is dirty). A link's or ⌘K's navigation is held by the guard (`pendingTo`), not the blocker: ⌘K navigates with `replace` and then closes its dialog, whose history entry popping completes a navigation and resets every blocker, which made the question vanish. **Discard** then navigates to the held location; Back still uses the blocker's `proceed`. E2E: the sidebar and ⌘K from Transactions (and N over the dirty pane not asking), the sidebar from the Inbox (26).
    - DESIGN.md: §1 (`components/transactions/`), §4 (`ledgerTotals`), §7 (the `/transactions` row rewritten; Account pickers; `/` in Keys and ⌘K), §8 (six U9 decisions), §9 (unit and E2E), §22 (the Inbox pane's leave guard). §24 lists no keys, so it is unchanged. README: "Transactions (Phase U9)".
- New dependencies: none.
- Deviations from this plan (and SPEC updates):
  - Session C: 🧪 1–4 were driven with Playwright, not by hand in Chrome: spec 27 runs them at 430×932 (🧪 1, 2) and 1280×720 (🧪 3, 4), spec 27 was also run once at 1440×900, and `pnpm screens` shows every Transactions state at 430×932, 834×1194 and 1440×900. All data was synthetic (R10).
  - Session C: SPEC v0.39 amended in place (no new version): §6.2's Mac paragraph and the v0.39 changelog row now say that leaving the page with unsaved changes in the Transactions or Inbox form asks first.
  - Session C: the leave guard and the history-state fix were outside the plan's Session C list (they were Session B's follow-ups) and touch two shared files: `lib/use-url-params.ts` (keeps the entry's state; no other page uses router state with it) and `routes/inbox.tsx` (the guard).
  - U9.1 was mostly built in U8 Session B (the shared row renderer); Session A only moved its logic into `rowParts` and added `showDate`.
  - Session A: a filter sheet applies its choice **once it has closed**, not on the tap (the plan had the Category sheet filter at once while it stays open). Every panel pushes a history entry (Back closes it), and replacing the URL while that entry is current would leave it behind as a Back step holding the old filter. `afterPanelEntry` waits until the panel's entry is popped, then replaces; E2E checks that Back from a filtered list leaves the list. The Category sheet still shows the tapped category checked on its level.
  - Session A: the date on rows sorted by amount is the day label ("Tue 11 Jul 2017", "Today"), shorter than `shortDate` in the current year.
  - Session A: net refunds in the summary read "Refunded ₹50"; the summary shows only once the list has rows (as the old count did). Export CSV is disabled on an empty list.
  - Session A: on the Mac the ⋯ List options (Sort) sits beside the search field until Session B's column headers take over sorting.
  - Session B: `/` is one key of `hotkeyFor` (`search`), handled in `use-global-keys.ts`, not a fourth value of `ledgerKeyFor`: one listener decides between the list's field and ⌘K, so it never fires twice.
  - Session B: the Category column is text only; the row's one icon tile is in Description (two tiles per row repeat it, and `row.getByTestId('category-icon')` must stay unique).
  - Session B: the first column's header is the **Date** sort button in both orders; sorted by date its cells show the time (the day header has the date), sorted by amount the date and time. The container query hides Account below 760 px and Category below 560 px, never the date column (the plan hid Account below 860 and Time below 700, which would lose the dates sorted by amount with the pane open).
  - Session B: only `txn` is left out of the scroll key (sorting still starts at the top); `rememberPath` drops it too.
  - Session B (a fix outside the plan): the form's field ids (amount, merchant, note, date, holding, units, charges, the rates, the error messages) were fixed strings, so with the pane under Add (N, Record refund) the Add panel's labels pointed at the pane's fields. They now come from `useId` per form.
  - Session B: Back with unsaved changes in the pane asks (U8's Inbox pane doesn't); clicking another row with the pane open replaces like `j`/`k`, so Back always closes the pane. No `useEditFormData` hook: the pane loads the transaction, the recent categories and the instruments in a few lines.
- Decided by the agent for the owner (2026-12-22, to review): the plan's decisions 1–15 (U9 has no 🙋 decision of its own); Session A built 3 (day totals: net spending in base whole units, income for an income list, none for transfers and trades, "+₹50" green for net refunds), 4 (the summary), 5 (sort by amount within the loaded list, `?sort=amount`, flat with dates), 6 (Category sheet tap model; archived and system categories listed), 7 (range chip with "Back to months"; its category, account and label as their own chips), 8 (phone: Search button; Mac: the field in the header), 9 (Export CSV in ⋯ on phone and tablet, a header button on the Mac), 11 (tablet keeps the phone's rows), 13 (rows keep the server order within a day) and 15 (Type names from the Add form: Buy investment, Sell investment). Session B built 1 (the Mac's Edit form in the page beside the table, `?txn=` pushed so Back closes it; `/transactions/:id` still opens U7's panel), 2 (Save, Delete or Esc close it and focus returns to the row), 10 (a grid of row links, not a `<table>`), 12 (`?txn=` on a phone or tablet opens the same form in a sheet or dialog) and 14 (the keys; switching with `replace`, asking first with changes).
- Known issues / follow-ups:
  - A whole-unit day total below half a unit (e.g. 40 paise net) would read "−₹0"; not handled (the rule never sees such a day in practice).
  - Session B's three follow-ups (a filter changed with the pane open, rows without a time, leaving through the sidebar or ⌘K) were fixed in Session C (above).
  - The browser's own Back after a filter change with the pane open (rather than Close, Esc or Save) goes to the list as it was before the filter: that is the previous entry, which Back is meant to show.
  - Closing the tab or reloading with unsaved changes in a pane doesn't ask (no `beforeunload`), as in U7's forms.
  - A label spanning hundreds of rows renders them all (no virtualisation, R20); fine at today's volumes.
  - 🙋 Owner actions left open: approve the deploy; run 🧪 1–4 on the iPhone and the Mac.
- Checks (Session A): `pnpm format:check`, `typecheck`, `lint` clean; `pnpm test` all green (core 457, parsers 88, sms-sweep 27, API 234, import 24, web 196); `pnpm build` (main chunk 1,000.31 kB, gzip 317.19; `@mm/parsers` only in its own chunk); `pnpm test:e2e` 151 passed (full suite); `pnpm screens` for `transactions*`, `add-over-list` and `edit` axe-clean at phone, tablet and desktop, light and dark, images reviewed (day totals line up with the row amounts, chips scroll sideways, the Category sheet at its medium detent).
- Checks (Session B): `pnpm format:check`, `typecheck`, `lint` clean; `pnpm test` all green (core 457, parsers 88, sms-sweep 27, API 234, import 24, web 200); `pnpm build` (main chunk 1,013.22 kB, gzip 320.76; `@mm/parsers` only in its own chunk); `pnpm test:e2e` 156 passed (full suite); `pnpm screens` for `transactions*` (with the new `transactions-pane`), `add-over-list` and `edit` axe-clean at phone, tablet and desktop, light and dark, images reviewed (columns line up, amounts don't wrap, the selected row's highlight in both themes, the pane sticky beside the table, `?txn=` as a sheet on the phone and a dialog on the tablet, Add over the table and the pane).
- Checks (Session C): `pnpm format:check`, `typecheck`, `lint` clean; `pnpm test` all green (core 457, parsers 88, sms-sweep 27, API 234, import 24, web 202); `pnpm build` (main chunk 1,014.07 kB, gzip 321.12; `@mm/parsers` only in its own chunk); `pnpm test:e2e` 159 passed (full suite); spec 27 also passed at 1440×900; `pnpm screens` over every page (301 passed, axe-clean) at phone, tablet and desktop, light and dark; the `transactions*` images reviewed (the "—" for rows without a time, the pane in dark, the range chip and the Category sheet on the phone, the filtered tablet list).
- Notes for the next phase:
  - Session B: `rowParts(txn, { accounts, categories, instrument })` and `secondaryText` give every table cell (`categoryText` is "Refund · Food" / "Buy · Broker"); `AccountName` is exported from `components/transaction-row.tsx` for the account cell. `ListHeader` takes `layout`; on the desktop it shows ⋯ (Sort) which the table's column headers can replace. The page builds `rowProps` once; the desktop branch goes where `p.sort === 'amount'` / `days.map` render today. `readListParams` already reads `txn`. Filter sheets must keep applying through `afterPanelEntry` (see Deviations).
  - For U10 (Accounts): link an account's transactions as `/transactions?accountId=` (the Account chip shows it); `FilterChip`, `ChipScroller`, `OptionSheet` (`components/transactions/option-sheet.tsx`) and `AccountSheet` serve an account page's filters; the Mac pane pattern is `TransactionPane` + `?txn=` + `closePane` + `PaneLeaveGuard` (shared, `path` = the page), and `withoutPane` keeps `txn` out of the scroll key for any page in `NAV_PATHS`. `useUrlParams` now keeps the entry's history state on its replace.
  - For U13 (Stats): drill-down links (`transactionsLink`) land on the range chip plus the Category, Account and Label chips; `kind` and `merchant` show in the range chip. Keep those parameter names.
  - Session C (done): the DESIGN.md §7 row needs the table (`LedgerTable`, grid of links, container query), the pane (`TransactionPane`/`TransactionPaneSheet`, `?txn=`, `state.txnPushed`, `closePane`, the dirty `useBlocker` rule), Record refund pushing in inline chrome, `ledgerKeyFor`/`useLedgerKeys`, `/` through `FOCUS_SEARCH_EVENT`, and `withoutPane` in `scrollKey`/`rememberPath`. On the 1280 px E2E window every list is the table: rows are `getByTestId('txn-row')` or `getByRole('link')`, a row click opens `getByRole('region', { name: /^Edit / })` (not a dialog), and the pane stays in the page under Add, so look up test ids inside the dialog. A set Account filter chip ("Account: X") also matches the form helpers' `^Account ?:`; no spec hits it yet (no spec edits from the pane with an Account filter set). For 🧪 4, the inbound links land with no `txn`.
- Owner verified on:

---

## Phase U10: Accounts

**Status:** 🔍 · **Size:** M · **Depends on:** U4 · **Feedback:** FB9 · **Research:** [04 §1–2](docs/ux/research/04-accounts-networth-investments.md#2-account-cards-and-the-accounts-list) · **Parallel-safe with:** U12

### In plain words
Every account becomes a card: its bank's logo, its name, the last four digits, its balance, and its rupee value when it's in another currency. Accounts are grouped (bank accounts, credit cards, wallets, cash, lent, other assets), each group with its subtotal; credit cards show what's outstanding as a positive amount. Each account gets its own page: the card at the top, its balance month by month, its latest transactions, the debit cards linked to it, and its actions (add, transfer, update value, edit, close). The same card appears wherever you pick an account.

### 🙋 Your actions
- **After:** approve the deploy; run 🧪.

### Context
- `routes/accounts.tsx` (798 lines): groups with totals; the add/edit dialog (type, currency, institution, cards, names); Update value; close and reopen. `useAccounts` → `GET /api/accounts` (balances computed per request; up to 27 ms of CPU, Phase 14 "Worker CPU").
- Types `bank`, `credit_card`, `wallet`, `cash`, `lent`, `other` (`ACCOUNT_TYPES`); cards on bank and credit-card accounts, closed rather than removed (SPEC v0.24, Phase 9a; `components/account-options.tsx`); Update value (SPEC §6.6, DESIGN.md §21).
- One account's month-end balances: `GET /api/reports` with an account filter returns `balance.points` (month closes, the sheet, today), drawn on Reports as "‹name›: balance".
- `InstitutionLogo` and the registry (U3); the Add form's `AccountSheet` (U7).

### Research and decisions
- One account card in three densities (row, tile, hero), reused everywhere; groups with subtotals; credit cards as "Outstanding ₹X", a labelled positive amount subtracted in totals; the native balance with the base value underneath; the last 4 digits and type, since a logo can't tell two accounts at one bank apart; lists over card grids on phones (04 §2).
- An account's page: a hero card, the balance trend from month-end balances, recent transactions, linked cards, actions (04 §2).

### Design
**iPhone: Wealth › Accounts**
```
[ Net worth | Accounts | Investments ]
Cash ₹8,42,000 · Card debt ₹38,500
BANK ACCOUNTS                         ₹7,90,000
┌────────────────────────────────────────────┐
│ [ICICI] Savings              ₹5,40,000   › │
│         ICICI Bank · ••4321                │
│ [ENBD]  Salary              AED 12,400   › │
│         Emirates NBD · ••0912  ≈ ₹2,81,000 │
└────────────────────────────────────────────┘
CREDIT CARDS                 Outstanding ₹38,500
│ [KOTAK] Credit card     Outstanding ₹38,500 › │
WALLETS · CASH · LENT · OTHER ASSETS …
Closed (2) ›
                                  [+ Add account]
```
**One account** (`/accounts/:id`; pushed on phones)
```
‹ Accounts                                    ⋯  (Edit · Close)
┌────────────────────────────────┐
│ ICICI BANK                     │  the hero card in the brand colour
│ Savings              ••4321    │  (card-shaped for credit cards)
│ ₹5,40,000                      │
└────────────────────────────────┘
[ + Add ]   [ ⇄ Transfer ]   [ ✎ Update value ]
Balance at month-end   ▁▂▃▅▆▇   (12 months; tap for the figure)
CARDS    Debit ••8891 · Active
RECENT   … 10 rows · See all ›
```
**Mac:** the grouped list on the left (≈ 420 px), the selected account's page on the right; ↑/↓ move through the list.

### Scope
**In:** `AccountCard` (row, tile, hero); the grouped list with subtotals and the summary line; the account page with its trend and actions; the add/edit form as a sheet or panel on the U3 components; every account picker showing `AccountCard` rows (Add, transfers, Inbox fixes, filter sheets).
**Out:** statements on the account page (Phases 11–12 add them here); credit limits and utilisation (no data); hiding amounts (§8).

### 🤖 Agent checklist
- [x] U10.1 `AccountCard` in three densities: logo, last 4 digits, type badge, native and base amounts, "Outstanding" for credit cards, the closed state.
- [x] U10.2 The accounts list: groups in the order above with base subtotals, the summary line, Closed collapsed, Add account.
- [x] U10.3 `/accounts/:id`: hero; actions (Add with the account, Transfer from it, Update value, Edit, Close or Reopen with confirmation); the month-end trend (lazy chart, reports data); linked cards; recent transactions with See all. *(Session B: the page at every width; Session C: the Mac's two panes.)*
- [x] U10.4 The add/edit form as a sheet (phone) or panel (Mac), same fields and rules.
- [x] U10.5 Every account picker shows `AccountCard` rows grouped by type (SPEC v0.24). *(Session A: `AccountSheet`, so Add's Account/From/To, the Inbox quick fix and the Transactions Account filter; Session C sweeps the rest.)*
- [x] U10.6 Tests: `17-account-groups-cards`, `15-net-worth`, `06-multi-currency` and the helpers; new E2E for the account page (the trend, prefilled actions, closing a card). *(Session B: the helpers and the existing specs; Session C: the new spec.)*
- [x] U10.7 Screenshots reviewed; DESIGN.md §7; completion record. *(🙋 deploy with approval: left open for the owner.)*

### 🧪 How you verify
1. Wealth → Accounts: each account shows its logo, last 4 digits and balance; a foreign account also shows its rupee value; credit cards show "Outstanding".
2. Tap an account → its page: the card, its month-end balances, its transactions, its debit cards.
3. **Add** on that page → the form opens with the account set; **Transfer** → From is set.
4. Mac: click through the list → the page on the right follows.
5. In Add, the account picker shows the same cards.

### Completion record
- Built in three sessions (plan of 2026-12-22): **Session A** the data and the card (SPEC v0.40, the ledger's month-ends in reports, `AccountCard`, the trend chart, the pickers; the Accounts page itself unchanged); **Session B** the Accounts list, the account page and the form; **Session C** the Mac's two panes, Net worth's rows, the new E2E, screens and docs.
- Completed on: 2026-12-22 (Sessions A, B and C)
- What was built (key files):
  - Session A (2026-12-22):
    - SPEC v0.40: §6.1 "Account card and page" (how a card reads: "··4321", "Outstanding"/"In credit", "≈" in the base currency; the list's summary Cash · Card debt and subtotals; the page's actions with Pay bill, Close card with Undo, the closed banner; the month-end trend: closed figure, else the ledger, today; the Mac's two panes); §6.2 `?toAccountId=`; §6.9 the ledger month-ends in reports; decision log and changelog.
    - `packages/core/src/account-trend.ts`: `monthEndBalances(account, txns, months)` (one sort, one pass; null before the opening date) and `balanceTrend({ points, ledger, today }, months, currentMonth)` → `{ month, balance, source: 'closed' | 'ledger' | 'today' | null }`. `net-worth.ts`: `accountWealthClass(type)` (cash, debt, lent, other) and `accountsSummary(accounts, base)` → `{ cash, cardDebt, unconverted, approximate }`. `ReportBalance.ledger`. 8 new tests.
    - `apps/api/src/lib/reports.ts` `accountBalance()` returns `ledger` (the months of the period from the opening date on), from the transactions it already loaded. 1 new API test (an account opened two months back: a transfer in, a pending row ignored, the current month) and the existing balance test checks `ledger` beside the snapshot.
    - `apps/web/src/data/accounts.ts` `useAccountTrend(id, enabled)` (`GET /api/reports?accountId=` for the last 12 months under `['reports']`, mapped through `balanceTrend`; no placeholder data, so switching accounts never shows the previous one's bars) and `TREND_MONTHS`.
    - `lib/accounts.ts`: `accountAmount`, `cardAmount`, `groupTotal`, `accountDetail` ("HDFC Bank · ··4321 · 2 cards", the type first on request, "Closed 3 Dec 2026"), `latestMonth`, `nextId`; `lib/institution-logo.ts` `heroLook`. 8 new tests. `lib/transaction-form.ts` `newState` reads `?toAccountId=` for a transfer (the From default skips it; 1 test); `use-transaction-form.ts` keeps that To when the type changes before an account is picked.
    - `components/account-card.tsx` `AccountCard` (`row` on `Row`, `tile`, `hero`) and `AccountAmount`; `Row` gained `current` (`aria-current="page"`, highlighted) for Session C's list. `components/account-trend-chart.tsx` (default export for `React.lazy`): bars in `ChartCard` "Balance at month-end" / "Outstanding at month-end", a fixed readout ("Nov 2026 · ₹5,40,000 · closed", "· not closed yet", "Today · …"), bars picked by click and ←/→, the Table view (Month, Balance, Source).
    - `components/ui/menu.ts`: `MENU_POPUP`/`MENU_ITEM`, shared by the transaction form and the Transactions list header (the list header's version, with the disabled state).
    - Pickers (U10.5): `AccountSheet`'s rows are `AccountCard` rows (the check on the chosen one, the type on the "Last used" row); the Add form, the Inbox quick fix and the Transactions Account filter all use it.
    - Gallery `components/account-card.gallery.tsx` (every density and state, the trend chart with made-up points); `e2e/screens/pages.ts` gained `gallery-account-card`. DESIGN.md §6 notes `balance.ledger`.
  - Session B (2026-12-22; the list, the account page, the form):
    - `routes/accounts.tsx` (the list, 830 → 190 lines): the summary line (`accountsSummary`: "Cash ₹A · Card debt ₹B", "≈" with a foreign account, a note for accounts without a rate; `data-testid="accounts-summary"`), then a `GroupedList` per group (heading "Bank accounts (2)", the subtotal beside it via `groupTotal`, "Outstanding ₹…" on the card group, `data-testid="account-group-<type>"` and `group-total`), rows `AccountCard` linking to `/accounts/:id`; "Closed accounts (N)" collapsed (`closed-accounts`); the empty state and `?new=1` unchanged.
    - `routes/account.tsx` `AccountPage` (`/accounts/:id`, main chunk; `router.tsx`): `LargeTitleHeader` with Back to `/accounts` and the ⋯ menu; the hero card; the actions (Add → `/add?accountId=`, Transfer → `/add?type=transfer&accountId=` or Pay bill → `/add?type=transfer&toAccountId=` on a card, Update value → `?value=1`), or for a closed account the banner "Closed on 3 Dec 2026" with **Reopen account** (`account-closed`); **Balance at month-end** (`React.lazy` chart fed by `useAccountTrend`, `CardSkeleton` while loading; none for a hidden balance); **Cards**; **Recent** (the 10 latest of any month as `TransactionRow`s with their dates, tap = Edit over the page; See all → `/transactions?accountId=&month=<latest>`; "No transactions yet" with Add a transaction); Edit at `?edit=1`. Unknown id: "Account not found" with Back to Accounts. Close account (⋯) confirms "Close ‹name›?" and the page stays, closed.
    - `components/accounts/`: `account-form.tsx` `AccountForm` (from `AccountDialog`: same fields, labels, rules, errors, `dirty` and reset; titled sections Account · Debit cards / Other card numbers · Names on the account · Starting point · Notes; `desktop="side"`; no Update value, Close or Reopen; `onSaved` for Session C), `update-value-sheet.tsx` `UpdateValueSheet` (unchanged behaviour and texts), `account-actions.tsx` (`AccountActions`: three equal icon-over-label tiles on phones and tablets, outline buttons on the desktop, group "Account actions"; `AccountMenu`: ⋯ "More actions" with Edit account and, while open, Close account), `linked-cards.tsx` `LinkedCards` ("Debit ··8891" / "Card ··1234", Active or Closed with the card's name, **Close card** named "Close card ··8891" acting at once with a toast Undo through `mutateAsync`, an "Add card" row opening Edit).
    - `lib/accounts.ts`: `cardLabel`, `withCardClosed`, `accountLinks` (Add, Transfer / Pay bill, See all); 3 tests. `components/ui/grouped-list.tsx`: `GroupedList` gained `action` (beside its heading, outside the `h2`) and `GroupHeading` is exported.
    - E2E helpers: `accountRow` is now a link (`.first()`), new `openAccount`, `accountAction`, `editAccount`; `expectBalance` takes a RegExp. Specs updated by intent: 01 (the card reads "Outstanding ₹5,000/₹5,450/₹0"; Close from the page's ⋯ → the closed banner, the actions gone; Reopen from the closed page's banner; the cancel test on the page), 15 (Update value from the page's action; the hero and the list show the new balance), 17 (digits "··0301"; Edit through `editAccount`), 20 (the confirm-inside-a-sheet test moved to the transaction Edit sheet's ⋯ → Delete transaction → Cancel; the centred dialog checked on Categories' Add; new: the account form is a side panel on the desktop and Back closes it), 02, 04, 09 (rows found with `accountRow`).
    - Screens: `account` (Everyday Savings: trend, a debit card, recent rows), `account-card`, `account-foreign`, `account-edit`, `account-value`, `accounts-add`. `seed.setup.ts`: Everyday Savings opens eight months back with a debit card ··8891 and seven months of salary, rent and a varying spend (synthetic), so its trend has bars; `pages.spec.ts` looks the account ids up by name.
  - Session C (2026-12-22; the Mac's two panes, Net worth, the new E2E, docs):
    - `router.tsx`: `accounts` is a layout route (`AccountsLayout`) over the list (index) and `:id`, so on the Mac the list stays mounted while the selection changes. `routes/accounts.tsx`: phones and tablets render the child alone (the account page is pushed, as in Session B); the Mac renders the header with **Add**, then a `[420 px | account]` grid in `max-w-6xl` (`app-shell.tsx`): the list in a sticky pane with its own scroll (`accounts-list-pane`), the selected row `current` (`aria-current="page"`, highlighted), and the right pane is the account or "No account selected" (the index route on the Mac). Add account (`?new=1`) lives in the layout on the Mac; after saving, the new account is selected (`onSaved` → `afterPanelEntry` → navigate). A selected account that is or becomes closed opens "Closed accounts". `GroupSubtotal` moved to `components/accounts/group-subtotal.tsx` (shared with Net worth).
    - `routes/account.tsx`: on the Mac the page is a pane (`section` named by its `h2`, `account-pane`; ⋯ beside the title, no Back), the same body otherwise. Close keeps it selected in its closed state.
    - Keys: `lib/use-account-keys.ts` (`j`/↓, `k`/↑ over the list's visible rows through `nextId`, `navigate(…, { replace: true })`, the new row focused and scrolled into the list's view; not while typing or with a panel open; arrows only from the page or the list, so the chart keeps ←/→). `ledgerKeyFor` renamed `listKeyFor` (shared by Transactions and Accounts). The keys dialog lists an Accounts group.
    - No view transition between `/accounts` and `/accounts/:id` on the Mac: `isSameMasterDetail` in `lib/nav.ts` (2 tests) and `currentLayout()` in `lib/layout.ts`, used in `router.tsx`'s navigate wrapper.
    - Net worth (`routes/net-worth.tsx`, light touch): each group a heading (`home-group-<type>` kept) with the Accounts list's subtotal, the accounts as `AccountCard` rows on phones and a two-column grid of `tile`s from 640 px, each opening `/accounts/:id` (was the filtered Transactions list); the empty state's `/accounts?new=1` kept.
    - Pickers sweep (U10.5): every account picker is `AccountSheet` with `AccountCard` rows (Add/Edit chips, the Inbox quick fix and the Inbox's Mac pane (the same form), the Transactions Account filter; Paste has no account picker). Month close lists balances per account but has no picker (U14 redesigns it). Only Stats' account `<select>` (`AccountOptions`) is left, for U13.
    - The small fix asked for: Recent's rows on an account page no longer repeat the account's name (`rowParts`'s `pageAccountId`, passed by `TransactionRow`; a transfer keeps both sides; 1 test).
    - The trend chart: an all-zero trend (a paid-off card, an empty or closed account) draws one ₹0 tick instead of five.
    - E2E: new `28-accounts.spec.ts` (11 tests, its own accounts through the API): the list (groups, subtotals, Outstanding, ≈ or No rate yet, the summary); the trend's Table (ledger months, a month closed through `PUT /api/months/:m/snapshots` at a figure that beats the ledger, last month carried on without transactions (other specs lock it), today, "not open yet" before the opening); Transfer → From, Add → Account (saved, back on the page, under Recent without the account's name), Pay bill → To with From not the card; Update value; Close card ··7719 → Closed → Undo → Active, closed again → Edit shows "Card 1: closed"; ⋯ Close account → banner, selected under Closed accounts → Reopen; See all → `?accountId=&month=`; on the Mac the pane, ↓/`k`/`j` with replace and one Back to the list, ↑ at the first row stays, a new account selected; on a phone the pushed page and Back to the same scroll. `27`'s 🧪 4 Net worth step now goes Net worth → the account → See all → the Account chip.
    - Screens: `account-closed` (seed: "Old Salary", closed); every desktop account shot is now the two-pane view.
    - Docs: SPEC v0.40 §6.1's Mac paragraph amended in place (one Back leaves the walk, a new account is selected, Net worth's balances are account cards opening the page). DESIGN.md §1, §4 (`accountWealthClass`, `accountsSummary`, `monthEndBalances`, `balanceTrend`), §7 (`/accounts`, new `/accounts/:id` row, Net worth row, Account pickers, Account card, page transitions, keys, chunks), §8 (seven U10 decisions), §9 (unit and E2E), §24 (components). README "Accounts (Phase U10)".
- New dependencies: none.
- Deviations from this plan (and SPEC updates):
  - Session A: the row density uses a 32 px logo (the plan said 40, 32 with a fine pointer): `Row`'s icon slot and its inset separators are built for 32 px, and the pickers had 32 px already. The tile and hero use 40.
  - Session A: the picker rows lost the account's currency code and type from their second line (the type stays on "Last used" and in the group headings; the currency shows in the amount's symbol). A closed account's line ends "Closed 3 Dec 2026" instead of "Closed".
  - Session A: `ReportBalance.ledger` leaves out the months before the opening date rather than carrying nulls (the plan's `{ month, balance }[]` type); `balanceTrend` treats a missing month as empty.
  - Session B: a hidden-balance account (the imported-expenses ledger) shows no action row at all, not only no Update value: Add and the pickers never offer it.
  - Session B: "Closed accounts (N)" is a native `<details>` styled like a group heading over a `GroupedList`, not the `Disclosure` card (rows inside a card's padding looked nested); its text is unchanged.
  - Session B: the Cards section shows only when the account has cards (an "Add card" row inside opens Edit); an account without cards adds one in Edit. A credit card's add-on cards read "Card ··1234" and can be closed too (SPEC says "each open debit card").
  - Session B: the form's opening-balance section is titled "Starting point" (its field keeps the label "Opening balance"); Notes lost its "(optional)" label text for a placeholder, and its label is the section title (aria-label "Notes").
  - Session B: spec 20's "confirm inside a sheet" now runs on the transaction Edit sheet (Base UI Menu then AlertDialog inside the phone sheet), as the plan proposed; it worked as is.
  - Session A: `useAccountTrend` is its own `useQuery` on the report's key (not `useReport`, whose `keepPreviousData` would show the previous account's bars while the next loads).
  - Session A: a transfer's From skips a `?toAccountId=` account in `newState`, and `changeType` doesn't move the From onto it (the risk in the plan's §4); a `toAccountId` on another type is ignored.
  - Session C: the keys reuse U9's `ledgerKeyFor`, renamed `listKeyFor` (the plan proposed generalising U8's `inboxKeyFor`, whose Enter/`I`/⌘Z don't apply); Esc does nothing on Accounts (no pane to close: the right pane is the page).
  - Session C: on the Mac the list pane is sticky with its own scroll and the account scrolls with the page (the Inbox and Transactions do the reverse): the account is the long side here, and each selection starts it at the top.
  - Session C: Net worth's tiles are two columns (not three): the page is `max-w-3xl` and a tile's amount is large.
  - Session C: in `28`, the bank group's "≈" subtotal is checked only when it shows (it is none while AED has no rate, as when the spec runs on its own).
- Decided by the agent for the owner (2026-12-22, to review): the plan's decisions 1–14 (U10 has no 🙋 decision of its own), recorded in SPEC v0.40; Session C built 8 (two panes only at the desktop layout; nothing selected shows an empty pane; a click pushes, the keys replace; no view transition between the two) and 9 (Net worth's balances as tiles from 640 px, rows on phones, opening the account page); Session A built 1 (trend from reports with ledger month-ends), 2 ("··4321"), 3 (Outstanding / In credit), 4 (the summary's figures, `accountsSummary`), 6 (the `?toAccountId=` prefill for Pay bill) and 10 (the hero's colour: the registry or fallback colour with white text; plain for cash, lent, other and hidden balances; card-shaped for credit cards). Session B built 5 (the actions under the hero and the ⋯ menu with Edit and Close; the closed banner with Reopen; the form without them), 7 (Close card at once with Undo, reopening in Edit), 11 (the form keeps its fields and native controls, in titled sections, a side panel on the desktop), 12 (the list's header button keeps the name "Add"), 13 (See all opens the latest transaction's month) and 14 (the 10 latest of any month, as the ledger's rows).
- Known issues / follow-ups:
  - The account page's report reads all of an account's confirmed transactions per visit (as the balance points already did); measure with `wrangler tail` after the deploy (Phase 14 Worker CPU).
  - `cn()` (tailwind-merge) takes the app's text-size tokens (`text-caption`, `text-footnote`, `text-title`…) for colours, so `cn('text-footnote text-muted-foreground')` drops the size. `AccountCard` uses `clsx` where a size meets a colour; the same loss exists today in `components/transactions/ledger-table.tsx`'s column header (`text-footnote` dropped). The one-place fix is `extendTailwindMerge` with the size tokens in `lib/utils.ts`; left for U16, since it changes sizes on screens already reviewed.
  - The Add form gallery's made-up accounts now carry institution names ("HDFC Bank") rather than registry keys, as the account form stores them.
  - Session B: Recent's rows repeated the account's name in their second line: fixed in Session C (`pageAccountId`).
  - Session B: on the desktop the account page was a page of its own until Session C's two panes (done).
  - Session C: a closed account's hero keeps its institution's colour (with a "Closed" badge and the banner below); a muted hero for closed accounts is a possible polish (U16).
  - Session C: Net worth's tiles repeat the type as a badge under a group heading that names it; U11 redesigns the page.
  - Session C: on the Mac, `j`/`k` from `/accounts` with nothing selected replace the list's entry, so Back then leaves Accounts (as the plan's decision 8 intends for the walk).
  - 🙋 Owner actions left open: approve the deploy; run 🧪 1–5 on the iPhone and the Mac.
- Checks (Session A): `pnpm format:check`, `typecheck`, `lint` clean; `pnpm test` all green (core 465, parsers 88, sms-sweep 27, API 235, import 24, web 211); `pnpm build` (main chunk 1,018.84 kB, gzip 322.54; Recharts and `@mm/parsers` not in it; the trend chart is only imported by the dev gallery until Session B lazy-loads it); `pnpm test:e2e` 159 passed (full suite, unchanged specs: `selectAccount`, 17's picker regions, 01's and 02's sheets); `pnpm screens` for `gallery-account-card` (new) and `gallery-add-account` axe-clean at phone, tablet and desktop, light and dark, images reviewed (rows with Outstanding/In credit captions, ≈ lines and No rate yet; tiles; heroes in brand colours with white text and the card shape; the chart's gaps, faded bars and readout; the picker sheet with its check).
- Checks (Session B): `pnpm format:check`, `typecheck`, `lint` clean; `pnpm test` all green (core 465, parsers 88, sms-sweep 27, API 235, import 24, web 214); `pnpm build` (main chunk 1,028.59 kB, gzip 324.92; the trend chart its own chunk, Recharts and `@mm/parsers` not in the main one); `pnpm test:e2e` 160 passed (full suite); `pnpm screens` over every page (343 passed, axe-clean) at phone, tablet and desktop, light and dark; the account images reviewed (the list's groups, subtotals and summary; the page's hero in brand colours, the actions, the chart with eight months of bars, Cards with Close card, Recent; the card-shaped credit card hero with Pay bill; the AED hero with No rate yet; Edit as a sheet on the phone and a side panel on the desktop).
- Checks (Session C): `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test` all green (core 465, parsers 88, sms-sweep 27, API 235, import 24, web 217); `pnpm build` (main chunk 1,032.30 kB, gzip 326.14; the trend chart and Recharts in their own chunks, `@mm/parsers` not in the main one); `pnpm test:e2e` 171 passed (full suite, with the new spec 28's 11); `pnpm screens` over every page (349 passed, axe-clean) at phone, tablet and desktop, light and dark; reviewed: the Mac's two panes (selected row highlighted, the list beside the account, the closed account selected under Closed accounts), the phone's and tablet's account pages (Recent without the account's name), the all-zero trend with one ₹0 tick, Net worth's rows on the phone and tiles on the tablet.
- Notes for the next phase:
  - U11 (Net worth): reuse `accountWealthClass` (the class colours) and `accountsSummary`, the `tile` density and `GroupSubtotal`; Net worth's balance section (`home-group-<type>`, spec 17) is a light touch to replace. Per-account "why it changed" can read `useAccountTrend` (closed figure, ledger, today).
  - U13 (Stats): Stats' account filter is the last `<select>` (`AccountOptions`); `AccountSheet` serves it. Stats' "‹account›: balance" can link to `/accounts/:id`, whose trend reads the same report.
  - U14 (Month close): balance rows as `AccountCard` rows; Find it already returns via the form-over-page.
  - Any later master-detail page on the Mac: the pattern is a layout route (list stays mounted), `isSameMasterDetail` for the transition, `useAccountKeys`-style keys over `listKeyFor`.
  - Session C: `AccountView` in `routes/account.tsx` is the right pane's body (give it an h2 title mode); `AccountForm`'s `onSaved(account)` is there to select a new account on the Mac; `AccountMenu`/`AccountActions` take callbacks; the list's rows already pass `to`, add `current` for the selected one. Net worth still links its balance rows to `/transactions?accountId=` and keeps `home-group-<type>` (spec 17 checks it). The new spec can reuse `openAccount`, `accountAction`, `editAccount`; Close card's button is named "Close card ··NNNN" and the toast "Debit ··NNNN closed" has Undo.
  - Session B: the list's rows are `<AccountCard account={a} to={`/accounts/${a.id}`} />` inside a `GroupedList` (title with the count, subtotal from `groupTotal`); the summary from `accountsSummary(active, base)`; the page's hero `<AccountCard density="hero" />`, the chart `React.lazy(() => import('@/components/account-trend-chart'))` fed with `useAccountTrend(id)` → `{ currency, points }` (null for a hidden balance) and `isCard`; See all from `latestMonth`; Pay bill → `/add?type=transfer&toAccountId=<id>`; the ⋯ menu with `MENU_POPUP`/`MENU_ITEM` from `components/ui/menu.ts`.
  - Session C: `nextId` for ↑/↓, `Row`'s (and `AccountCard`'s) `current` for the selected row; `accountWealthClass` and `accountsSummary` for U11.
- Owner verified on:

---

## Phase U11: Net worth

**Status:** 🔍 · **Size:** M · **Depends on:** U10 · **Feedback:** FB11 (and FB12's "why did net worth fall") · **Research:** [04 §3](docs/ux/research/04-accounts-networth-investments.md#3-the-net-worth-page), [05 §4](docs/ux/research/05-stats-close-setup.md#4-explaining-a-change-in-net-worth)

### In plain words
One page with everything you own and owe: today's net worth and its change since the last month-end; what it's made of (cash, stocks, mutual funds, money lent, other assets, card debt) as one bar with a row each; how it has grown since 2020; and **why it changed**: one sentence and a waterfall from last month-end's figure, through what you saved, market gains or losses, currency moves and unaccounted money, to today's.

### 🙋 Your actions
- **After:** approve the deploy; run 🧪.

### Context
- `/net-worth` holds Home's former net-worth card, balances by type and Investments card (U4). Today's net worth: `netWorth` in core (`net-worth.ts`; SPEC §6.6; DESIGN.md §21) over `useAccounts` and `usePortfolio`.
- Month-end net worth (CashAsset Eq = Total Cash + Asset Value) for every month: the month closes and the imported sheet, drawn today as Reports' "Total Cash and net worth".
- A month's figures (DESIGN.md §4, Month-end tally): ΔTotal Cash = income − counted expense − unaccounted spend − net invested + FX effect; market gain = Asset Value − previous Asset Value − net invested. So **ΔNet worth = income − counted expense − unaccounted spend + FX effect + market gain**: net invested cancels. Locked months store all of them in `month_closes`; imported months store `fx_effect` 0 and `market_gain` = the sheet's Passive Income; an open month has them only in its live tally (`GET /api/months/:month`), and the months list shows null.

### Research and decisions
- One sentence first, then a waterfall of 4–6 bars anchored at the start and the end; always a residual so the bridge adds up; net invested only in the cash-versus-assets split, never as a driver; the open month labelled "so far"; history at the stored month-end prices and rates (04 §3, 05 §4).
- Composition as one 100 % bar with rows, not a donut; the same class colours on every page (04 §3).

### Design
**iPhone: Wealth › Net worth**
```
[ Net worth | Accounts | Investments ]
₹1,23,45,000
▲ ₹1,85,000 (1.5 %) since 30 Nov · prices and rates as of 20 Dec
┌ What it's made of ──────────────────────────────┐
│ ██████████▓▓▓▓▓▓▓▓▒▒▒▒▒▒░░  (one bar)           │
│ ● Cash           ₹42,10,000    34 %           › │  → Accounts
│ ● Stocks         ₹38,40,000    31 %           › │  → Investments · Stocks
│ ● Mutual funds   ₹30,20,000    24 %           › │
│ ● Lent            ₹2,00,000     2 %           › │
│ ● Other assets   ₹11,20,000     9 %           › │
│ ● Card debt        −₹38,500                   › │
└─────────────────────────────────────────────────┘
┌ Why it changed · December so far ───────────────┐
│ Up ₹1.85L: you saved ₹62K, investments gained   │
│ ₹1.31L, currency −₹8K.                          │
│ 30 Nov       ▕████████████████ ₹1,21,60,000     │
│ Saved                         ▕██ +₹62K         │
│ Market                          ▕████ +₹1.31L   │
│ Currency                           ▕▏ −₹8K      │
│ Unaccounted                        ▕ ₹0         │
│ Today        ▕██████████████████ ₹1,23,45,000   │
└─────────────────────────────────────────────────┘
┌ History            [1Y] [3Y] [5Y] [All]         ┐
│ month-end area chart; this month dashed          │
│ tap a month → its waterfall (sheet)              │
└─────────────────────────────────────────────────┘
```
- "Saved" = income − counted expense. Tapping a bar shows its parts (Saved → income and spending by category; Market → by instrument and other asset; Currency → by foreign account), with links to the transactions or holdings.
- **Months without every figure** (imported, or ended and not closed): unknown parts read "not available", the residual carries the difference, and the month links to its close.

**Mac:** the figure and composition on the left; the waterfall and history on the right; below them a month-by-month table (opening, saved, market, currency, unaccounted, closing) with the same drill.

### Scope
**In:** the page on both layouts; the composition; the bridge for the current month and any past month; the history with ranges; the drill into each part.
**Out:** Stats' net-worth card (U13 reuses this one); forecasts; goals.

### 🤖 Agent checklist
- [x] U11.1 Core: `netWorthBridge(figures)` → `{ opening, income, spending, unaccounted, marketGain, fxEffect, residual, closing }` with null for parts a month lacks; `bridgeSentence()`. Tests: the identity holds exactly for live tallies (residual 0); imported months; a negative market gain; the open month so far.
- [x] U11.2 Data: past months from `GET /api/months` (adding `assetValue` and `marketGain` to its items if missing); the current month from the live tally of `GET /api/months/:month`; today's figure from `netWorth`. CPU of both measured after deploy. *(Session A; 🙋 the CPU measurement after the deploy is left open for the owner.)*
- [x] U11.3 Composition by class (U3's class colours) with links (Accounts by group, Investments by segment).
- [x] U11.4 The bridge: sentence, waterfall (floating bars), a drill sheet per part.
- [x] U11.5 History (lazy chart), ranges, this month dashed, a month's waterfall in a sheet.
- [x] U11.6 Tests: `15-net-worth`, `16-month-prices`; new E2E: Update value on an `other` account moves Other assets and shows as Market in the bridge; a month's waterfall from the history. *(Session C: `29-net-worth.spec.ts`; 15 and 16 pass unchanged in intent.)*
- [x] U11.7 Screenshots reviewed; DESIGN.md §21; completion record; 🙋 deploy with approval. *(Session C; 🙋 the deploy is asked for, not done.)*

### 🧪 How you verify
1. Wealth → Net worth: today's figure, the change since month-end, the bar of what it's made of; each row opens Accounts or Investments. (The page no longer lists each account's balance or the Investments card: balances are on **Wealth → Accounts**, by group with subtotals, and the holdings with invested amount and gain on **Wealth → Investments**; the Stocks and Mutual funds rows here carry the invested amount and gain.)
2. "Why it changed" reads as one sentence, and its bars add up from the month-end figure to today's. (Only once last month is closed; until then it says which month to close.)
3. Update the value of an "other" asset → net worth and the Market bar move; Saved doesn't.
4. History → tap a past month → its waterfall opens.
5. Mac: the month-by-month table agrees with the waterfalls.

### Completion record
- Built in three sessions (plan of 2026-12-22): **Session A** the figures (SPEC v0.41, the tally fix, core's composition and bridge, the months list's month-end figures, the draft-rate rule, hooks and the page's pure helpers; no page change); **Session B** the page (hero, composition, Why it changed, the part drill; phone and Mac columns); **Session C** history, a month's waterfall, the Mac's table, the new E2E, screens and docs.
- Completed on: 2026-12-22
- What was built (key files):
  - Session A (2026-12-22; the figures):
    - SPEC v0.41: §6.4 *Previous Asset Value* (an `other` account opened during the month adds its opening value, so it isn't market gain), *Net invested in other assets*, and the current month's draft takes the latest stored rate (fetches only without one, stores nothing); §6.6 *The Net worth page* (today's figure and its change since the latest stored month-end, "prices and rates as of", the six classes and their links, Why it changed, History with ranges and `?month=`, the Mac's table); §6.9 *the bridge* (Opening → Saved → Market → Currency → Unaccounted → Other changes → Closing or today "so far"; net invested never a step; imported months without Currency; no waterfall without a stored opening or for an ended month that isn't closed), the sentence, the drill per part; two decision-log rows, changelog.
    - `packages/core/src/tally.ts`: the `other`-account fix in `computeTally` (with a live previous close, accounts opened in the month add `openingBase` to the previous Asset Value); `totals.netInvestedOther` (optional, absent on tallies stored before v0.41); `MonthHeadline` gains `assetValue`, `marketGain` (null when not stored) and `cashAssetEq` (Total Cash + Asset Value, as reports). 2 new tests (an `other` account opened mid-month after a live and after an imported close; Net invested in other assets apart from buys) and an extra assertion.
    - `packages/core/src/net-worth.ts`: `WealthClass` is now the six classes (`cash`, `stocks`, `funds`, `lent`, `other`, `debt`) with `WEALTH_CLASSES` in display order; `accountWealthClass` returns `AccountWealthClass` (the four account classes, unchanged values); `netWorthComposition(accounts, base, { stocks, funds })` → `{ classes: { class, value, count, shareBp }[], assets, owed, total, unconverted }` (total = `netWorth(...).total`, tested); `sharesBp` (largest remainder, sums to 10 000). 5 new tests.
    - `packages/core/src/net-worth-bridge.ts` (new): `BridgePart`, `BRIDGE_PARTS`, `NetWorthBridge`, `netWorthBridge(figures)`, `bridgePartValue`, `bridgeFromHeadlines(items, month)` (opening = the previous month's stored figure, skipping months combined into this one; imported → Currency null), `bridgeFromTally(tally, { opening, closing?, soFar? })`, `tallyOpening(tally)` (T₀ = opening Total Cash + the previous Asset Value the tally used), `latestMonthEnd(items, current)` (the hero's "since"), `bridgeSentence(bridge, { money, openingLabel })`, `bridgeBreakdown(detail, bridge, top = 5)` (saved, market split into investments and other assets with each `other` account's start and end, currency by account and conversions, unaccounted by account, other = opening difference + draft difference), `historySeries`, `HistoryRange`/`HISTORY_RANGES`, `rangeStart`, `firstStoredMonth`. 18 tests: the identity holds exactly for a `computeTally` month with income, card spending and a refund, a stock buy, a card payment, a transfer into gold and its value change, an AED revaluation and a recorded gap (residual 0, `tallyOpening` = the stored previous close); accounts opened in the month land in Other changes (residual = their openings, the market drill splits ₹5,000 investments / ₹7,000 other assets); the open month so far; a negative market gain; an imported month with a combined predecessor; no opening; a tally stored without `netInvestedOther`; five sentence variants; history with gaps, the live point and the four ranges.
    - API: `routes/months.ts` `GET /api/months` headline adds `assetValue`, `marketGain`, `cashAssetEq` (no new query). `lib/months.ts` `ensureMonthRates`: for a month that hasn't ended, a currency with a latest stored rate isn't fetched (closing source `latest`); the opening side is unchanged. 3 new tests (the current month's draft takes the stored rate with no request for its last day and stores nothing; an `other` account opened this month after a locked live close isn't market gain; the list's new fields on a locked live month) and the imported-month list test checks `fxEffect` 0, `marketGain` = the sheet's Passive Income, `cashAssetEq`.
    - Web data: `useMonth(month, { enabled })`, `useNetWorthMonths()` (= `useMonths()`, one query); `useUpdatePrices` also invalidates `['months']`, so the current month's market figure follows Update prices.
    - Web lib `lib/net-worth.ts` (pure): `CLASS_LABEL`, `CLASS_COLOR` (`var(--wealth-*)`), `CLASS_LINK`, `PART_LABEL`, `waterfallRows(bridge)` → `{ rows: { key, label, start, end, value, kind }[], change, scale }` (8 % padding, 0 and the change included; null without both anchors), `scalePercent`, `dayMonth`, `monthEndLabel`, `changeText`, `oldestRateDate`, `asOfText`, `RANGE_LABEL`, `parseRange`. 8 tests.
  - Session B (2026-12-22; the page):
    - `routes/net-worth.tsx` rewritten (still a lazy route): `LargeTitleHeader` and `WealthSegments`, then the left column (`data-testid="net-worth"`: hero and composition) and the right (Why it changed; Session C adds History) side by side on the Mac (`[5fr | 7fr]`; `app-shell.tsx` gives `/net-worth` the `max-w-6xl` width there), one column on phones and tablets. The current month's bridge is `bridgeFromTally(useMonth(current).tally, { opening: M−1's stored figure when M−1 is locked, closing: today's total, soFar })`. The per-account balance list, the former net-worth card and the Investments card are gone (R2: balances → Accounts; the Investments card's figures → the Stocks and Mutual funds rows). The empty state (no shown accounts and no holdings) keeps "No accounts yet" → `/accounts?new=1`.
    - `components/net-worth/`: `hero.tsx` `NetWorthHero` (the figure `net-worth-total` in whole units; `net-worth-change` "▲ ₹1,95,000 (1.6 %) since 30 Nov", the income colour for a rise, the text colour for a fall, "Up"/"Down" for screen readers; "prices and rates as of 20 Dec"; notes for accounts without a rate and holdings without a price); `composition.tsx` `Composition` (card "What it's made of", "Assets ₹X · Owed ₹Y", the assets bar `role="img"` named "Cash 34 %, Stocks 31 %, …", the card-debt bar on the same scale, a row per class `nw-class-<class>` linking to `CLASS_LINK`: dot, label, "2 accounts" / "1 card" / Invested and ▲ gain on two lines for Stocks and Mutual funds, the value with its whole-percent share under it; classes worth nothing hidden except Cash); `waterfall.tsx` `Waterfall` (one CSS grid with subgrid rows: the opening anchor with a marker at 0, each part a button named by its visible text "Saved +₹62,000" `nw-bridge-<part>`, a "not available" row, Other changes only when non-zero, dashed connectors, rises green and falls red, the closing anchor with the net change as an accent bar; 44 px rows with touch, 36 px with a pointer); `bridge-card.tsx` `NetWorthBridgeView` (exported for U13/U14: the sentence `nw-bridge-sentence` then the waterfall; without a stored opening "November 2026 isn't closed yet, so the change since 30 Nov can't be split." with **Close November**, or "Your first month-end figure comes when you close a month." with **Month close**, then "What's known so far:" Saved and a non-zero Currency as rows opening their drill, `nw-bridge-known`); `part-detail.tsx` `BridgePartDetail` (from `bridgeBreakdown`: Saved → Income, Spending, Top income and Top spending categories linking to `transactionsLink`, **View transactions**; Market → Investments and Other assets with each `other` account's start → end, **Open Investments**, or a note when the split isn't available or the month is imported; Currency → each foreign account and the conversions; Unaccounted → each account's gap, "No gaps yet: they're found when you close the month", **Open December**; Other changes → the accounts opened in the month and the draft difference; Market and Other changes without a stored opening say which month to close); gallery `net-worth.gallery.tsx` (`?only=net-worth`: heroes incl. ₹12,34,56,789, composition with card debt and an overdrawn account, waterfalls up with Other changes, down, imported, not closed, nothing stored).
    - The part sheet: `?part=saved|market|currency|unaccounted|other` opens a `ResponsivePanel` (`desktop="side"`, medium-large detents) titled by the part with "December so far".
    - `lib/net-worth.ts`: `parsePart`, `wholePercents` (largest remainder to 100), `shareText` ("<1 %"), `signedAmount` ("+₹62,000" / "−₹8,000"), `monthRange` and `monthTransactionsLink` (an imported month's combined range), `openedInMonth`; 5 tests.
    - Accounts `?group=<type>` (`routes/accounts.tsx` `useScrollToGroup`): once the list has loaded, the group scrolls into view once (an effect; the groups have `scroll-mt-20`), in the phone list and the Mac's list pane.
    - E2E: `helpers.ts` gained `rupees` (shared; the private copy and `15`'s removed), `netWorthFigure`, `bridgeValue(page, 'opening'|'saved'|…|'closing')` (signed whole rupees, null for "not available") and `classValue`. Specs updated by intent: `12` (Net worth's Stocks row → `/investments?type=equity`), `17` (Card debt row → `/accounts?group=credit_card` with the group in view), `27` (Net worth → Cash → `/accounts?group=bank` → the account → See all), `15` (its net worth through the helper; "Other assets" now a composition row). `e2e/screens/pages.ts`: `net-worth-part`, `gallery-net-worth`.
  - Session C (2026-12-22; history, a month's waterfall, the Mac's table, E2E, screens, docs):
    - `components/net-worth/history-chart.tsx` (default export, `React.lazy` from the page, its own 19 kB chunk): `ChartCard` **History** (`nw-history`, h2), the range `SegmentedControl` "History range" (1Y · 3Y · 5Y · All → `?range=`, All kept out of the URL), a Recharts area of the stored month-ends (gaps where a month has none, a lone month drawn as a dot), this month a dashed segment from last month-end (a lone ringed dot when last month has none); a click or tap on a month, or Enter on the focused chart (←/→ pick a month), opens its waterfall; the fixed readout `nw-history-readout` ("Nov 2026 · ₹1,21,60,000 · ▲ ₹85,000"; the hovered month with a pointer) with **Explain ‹Nov 2026›**; the Table view lists Month (a button), Net worth, Change, Saved, Market, Currency, Unaccounted, Other ("n/a", "Not closed").
    - `components/net-worth/month-sheet.tsx` `MonthSheet`: `?month=YYYY-MM` opens a `ResponsivePanel` (`desktop="side"`, medium-large) titled by the month: a stored month's `NetWorthBridgeView` from `bridgeFromHeadlines` (its closing label the month's last day), the current month the page's live bridge, an ended month without a figure "isn't closed yet" with **Close ‹Month›**, the first stored month its figure with "no earlier one to compare it with"; **Open ‹Month›** under each. A bar replaces the content with `BridgePartDetail` (`&part=`, replace) under a back button named by the month.
    - `components/net-worth/month-table.tsx` `MonthTable` (Mac only, full width under the two columns): **Month by month** (`nw-month-table`, rows `nw-month-<m>`), the history range newest first: Month (button) · Opening · Saved · Market · Currency · Unaccounted · Other · Closing; "Not closed · Close ‹Mon› ›" rows; the current month "‹Dec 2026› so far".
    - `routes/net-worth.tsx`: History in the right column (one column on phones), the table under the grid on the Mac; `?month=` pushed like `?part=` (state `nwMonthPushed`; Back closes it, Close pops it, a link-opened one removes the parameter); a month that isn't one (future, a gap, a combined month) closes itself once the list has loaded; `?part=` without `?month=` stays the current month's drill.
    - Core: `bridgeOpeningMonth(items, month)` exported (the opening month, skipping combined months), 1 test. Web lib: `shortMonth`, `MonthRow`/`monthRows` (the range's months newest first), `parseMonth`, `BRIDGE_TABLE_PARTS`, `partCell`, `keepSignWithAmount` (a word joiner after a sign so the sentence never breaks "+" from "₹12.2L"); 6 tests. `ChartCard` gained `controls` (shown in both views) and `level` (h2 for a card of its own). `niceTicks` (round axis ticks, 1 test) for History's axis.
    - Composition: the value has its own test id `nw-class-value` and screen readers hear ", 7 %" before the share (the value and the share were read as one number, "₹1,00,0007 %"); `e2e/helpers.ts` `classValue` reads it, `bridgeValue` takes a sheet as its scope.
    - E2E `29-net-worth.spec.ts` (9 tests, serial): last month open → "isn't closed yet" and **Close ‹Month›**; the two months before this one locked through the API (`lockViaApi`: fixture prices, rates, expected balances, lock; unlocked in `afterAll`) → the bridge adds up to today's figure; a new `other` account lands in Other changes (+₹40,000, Market and Saved unchanged) and its Update value (+₹5,000) moves Market, Other assets and net worth but not Saved; Saved's drill → View transactions → Back to Net worth without the sheet; History → Table → last month's waterfall → Market → back chevron → Back closes; an imported 2019 month's Currency "not available"; 1Y drops 2019 from the table; `?month=2099-01` closes itself; Stocks → `/investments?type=equity`, Cash → `/accounts?group=bank` with the group in view; at 1440 the table's Saved, Market and Closing equal the side panel's; on a 430 px touch phone one column and a sheet (grabber) Back closes.
    - Screens: `seed.setup.ts` adds Gold (`other`, 5 months back) and Lent to Ravi (4 months back), two stocks and a fund opened 3 months back with today's prices, Gold revalued in two past months and this month, and locks the last three months (one with a ₹1,200 Unaccounted gap); `pages.ts` adds `net-worth-1y`, `net-worth-history` (scrolled to History, or the Mac's table), `net-worth-month`, `net-worth-month-part`, `net-worth-not-closed` (the months list answered without last month's close).
    - Docs: DESIGN.md §4 (*Net worth's figures*: the tally fix, composition, bridge and identity, the web helpers), §6 (the months list's new headline fields), §7 (`/net-worth` row), §8 (seven U11 decisions), §9 (29), §15 (the current month's draft rate), §21, §24 (class colours, the waterfall's and history's colours); README (*Net worth (Phase U11)*; the Accounts and Phase 8 lines that said Net worth lists balances).
- New dependencies: none.
- Deviations from this plan (and SPEC updates):
  - Session A: `MonthHeadline.cashAssetEq` is a `number`, not `number | null`: a month with a headline always has Total Cash, and the rule (Total Cash + Asset Value, 0 when not stored) is the one reports use.
  - Session A: `HistoryRange` and `HISTORY_RANGES` live in core next to `rangeStart` (the plan put them in the web lib); the web lib keeps `parseRange` and the labels.
  - Session A: `netWorthComposition` counts a class below zero (an overdrawn cash total, all cards in credit counted the other way) on the side it takes from: `assets` holds the classes that add, `owed` card debt plus any negative class, so `assets − owed = total` always; only classes that add have a share. `count` is null for stocks and funds (the portfolio has no account count).
  - Session A: `bridgeBreakdown().other` carries the opening and draft differences only; the accounts opened in the month are listed by the page from `useAccounts` (their opening date), as the plan's Session B step 7 says.
  - Session B: the part sheet is opened by a **push** (`?part=` with history state `nwPartPushed`, the panel's own history entry off) rather than the `?new=1` pattern (replace + the panel's entry): Back pops it, closing it from the sheet goes back one entry, and the drill's links replace the sheet's entry, so Back from Transactions comes to Net worth without the sheet (the E2E of Session C asks for that). A `?part=` from a link (no pushed entry) is closed by removing the parameter. Session C's `?month=` sheet can do the same.
  - Session B: without a stored opening, the known parts (Saved, and Currency when not zero) are rows that open their drill (the plan had one line of text), so the drill stays reachable while last month is open; Market isn't offered then (the tally's market figure needs last month's locked Asset Value). The opening counts only when M−1 is **locked** (an unlocked imported month has a headline but its Asset Value isn't used by the tally).
  - Session B: the composition rows stack the share under the value, and Stocks/Mutual funds put Invested and the gain on two lines: on a 430 px phone one line truncated the gain.
  - Session B: the hero's change shows ▲/▼ without a "+"/"−" (the arrow is visible and screen readers hear "Up"/"Down"); the waterfall's values carry the sign.
  - Session A: the sentence writes Other changes and Currency signed after their name ("other changes +₹10K", "currency −₹8K"); a negative Saved reads "you spent ₹X more than you earned", a positive Unaccounted "₹X more than recorded"; several missing parts read "Market and currency not available."
  - Session C: History's Table view and the Mac's table leave out months the list doesn't hold (before the 12-month window, without a close) and months combined into an imported one; the chart shows them as gaps. A tap on such a gap opens nothing.
  - Session C: imported months aren't drawn in a lighter fill; History's subtitle says "imported months from your sheet" when the range holds any (one area keeps the chart simple; the month's sheet says "Imported from your sheet").
  - Session C: the first stored month has no opening, so its sheet shows its figure and "no earlier one to compare it with" instead of a "close ‹the month before›" prompt.
  - Session C: the readout carries an **Explain ‹month›** button besides the chart's tap, so a month's waterfall is reachable by keyboard and pointer without the table.
  - Session C: `classValue` read the composition row's whole text and so parsed "₹1,00,000" followed by "7 %" as ₹1,00,0007 (and Stocks' "Invested ₹X" before its value); fixed with `nw-class-value` (and a separator for screen readers).
- Decided by the agent for the owner (2026-12-22, to review): the plan's decisions 1–14 (U11 has no 🙋 decision of its own), recorded in SPEC v0.41. Session A built 1 (no new endpoint: the months list's headline gains the month-end figures), 2 (the bridge's residual "Other changes", the page passes today's figure as the closing), 3 (opening = the previous month's stored figure; `latestMonthEnd` for the hero), 4 (imported months: Currency not available, Market = the sheet's Passive Income), 6 (the tally fix and `netInvestedOther`), 7 (the current month's draft rate) and the figures behind 9 (the market drill: investments and other assets), 10 (the six classes, shares of the assets) and 12 (history and ranges). Session B built 8 (the HTML/CSS waterfall), 10 (the composition: one assets bar, card debt beside it, balances by account left to Accounts), 11 (the class links and Accounts' `?group=`), 13 (`?part=` drill sheets) and the Mac's two columns of 14. Session C built 5 (an ended month without a figure: "Not closed" rows and "isn't closed yet" with its close, no draft figures), 12 (History: the area, ranges with All as the default, the dashed live segment, `?month=` sheets), 13 inside a month's sheet (a part replaces the content, sheets never stack) and the Mac's Month by month table of 14.
- R2 (nothing disappears silently): Session B removed Net worth's per-account balances and its Investments card. Balances by account are on **Wealth → Accounts** (same groups and subtotals, U10) and each composition row opens its group there (`?group=`); the Investments card's figures (current value, invested, gain) are on the Stocks and Mutual funds rows and on **Wealth → Investments**, which those rows open (`?type=`). 🧪 1 says where they went; README says so too.
- Known issues / follow-ups:
  - Locked months keep their stored figures: a month locked before v0.41 in which an `other` account was opened counted its opening as market gain; unlocking and locking it again recomputes it (none in the E2E or seed data).
  - The current month's live tally (`GET /api/months/<current>`) loads every confirmed transaction up to the month's end; the Net worth page will call it on every visit (cached by TanStack Query). 🙋 Measure its CPU with `wrangler tail` after the deploy (Phase 14 Worker CPU: load only the month's rows when the previous month is locked).
  - The current month's opening rate (the previous month's stored rate, else fetched for its last day) is unchanged: when the previous month has ended but its page was never opened, the draft still fetches that opening rate per request until the previous month's rates are stored.
  - Session B: Net worth no longer lists accounts, so its old `home-group-<type>` and `home-portfolio` test ids are gone (specs moved to `nw-class-*`).
  - Session B: the drill's "Opened this month" shows each new account's opening in its own currency (a foreign one isn't converted at its opening rate there).
  - Session B: `?group=` is checked by E2E only for the card group (`17`); Session C's spec covers Cash → Bank accounts.
  - Session C: History and the month table don't list months before the months list's 12-month window that have no close (the list holds only closes and the last 12 ended months); the chart shows them as gaps.
  - Session C: the Mac's table and the History table show the current month's parts only once last month is locked (the live bridge needs its opening); before that its cells read "—".
  - Session C: the screens seed now locks the last three months and holds three instruments, so other pages' screens (Investments, Month close, Stats, Home) show that data too.
  - 🙋 Owner actions left open: approve the deploy; run 🧪 1–5; measure the CPU (U11.2).
- Checks (Session A): `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test` all green (core 490, parsers 88, sms-sweep 27, API 237, import 24, web 225); `pnpm build` (main chunk 1,032.37 kB, gzip 326.15: no page change; Recharts and `@mm/parsers` not in it); `pnpm test:e2e` 171 passed (full suite, unchanged specs: the current month's draft rate rule left `06`, `07`, `16` and Month close green). No screens: nothing on a page changed (Session B adds them).
- Checks (Session B): `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test` all green (core 490, parsers 88, sms-sweep 27, API 237, import 24, web 230); `pnpm build` (main chunk 1,032.88 kB, gzip 326.39; the page its own 24 kB chunk; Recharts and `@mm/parsers` not in the main one); `pnpm test:e2e` 171 passed (full suite, with `12`, `15`, `17`, `27` updated); `pnpm screens` for `net-worth`, `net-worth-part` and `gallery-net-worth` (19 passed, axe-clean) at phone, tablet and desktop, light and dark; reviewed: the phone's one column (hero, composition, Why it changed with "Your first month-end figure…" as the screens seed has no locked month), the Mac's two columns and the Saved drill as a side panel, the phone sheet in dark, the gallery's waterfalls (up with Other changes, down, imported, not closed) and the composition rows on two lines at 430 px.
- Checks (Session C): `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test` all green (core 491, parsers 88, sms-sweep 27, API 237, import 24, web 236); `pnpm build` (main chunk 1,033.01 kB, gzip 326.48; the page 33 kB and History 20 kB chunks; Recharts and `@mm/parsers` not in the main one); `pnpm test:e2e` 180 passed (full suite, with the new `29-net-worth`); `pnpm screens` all pages 385 passed (axe-clean, with the new seed), then the Net worth pages again after the axis fix (49 passed); reviewed phone, tablet and desktop, light and dark: the Mac's columns with History and the Month by month table (8 columns fit at 1440), last month's waterfall as a phone sheet, its Market part in the dark side panel with the back chevron, the not-closed card with Close November and the known Saved row, History on the phone (round axis ticks ₹4L–₹8L after the first run showed ₹4,95,000-style ticks cut at the edge; the dashed so-far segment; the readout and Explain button stacked on phones).
- Notes for the next phase:
  - Session B: the hero's change from `latestMonthEnd(useNetWorthMonths().data, currentMonth())` and `changeText`; "prices and rates as of" from `asOfText(priceFreshness(...).asOf, oldestRateDate(accounts, base))`. The composition from `netWorthComposition(accounts, base, { stocks: portfolio.totals.equity.currentValue, funds: portfolio.totals.mf.currentValue })` with `CLASS_LABEL`/`CLASS_COLOR`/`CLASS_LINK`; the shares are basis points (`percent()` in `lib/report-view.ts` prints "34.0 %"; round to whole percent for the rows). The current month's bridge: `useMonth(currentMonth())`, then `bridgeFromTally(detail.tally, { opening: <LAST's cashAssetEq when LAST has a headline, else null>, closing: <the hero's total>, soFar: true })`; with LAST not closed, show the not-closed message and the known parts (`bridge.saved`, `bridge.fxEffect`, …). The waterfall from `waterfallRows(bridge)` and `scalePercent`; the sentence from `bridgeSentence(bridge, { money: (m) => compact(m, base), openingLabel: monthEndLabel(LAST) })`. The part drill from `bridgeBreakdown(detail, bridge)`; Other changes' accounts opened in the month from `useAccounts` (`openingDate` in the month, non-zero opening).
  - Session C (from Session B): the page's right column (`routes/net-worth.tsx`, the `flex-col` after `why`) is where History goes, and on the Mac the month table goes under the grid. A past month's sheet: `<NetWorthBridgeView bridge={bridgeFromHeadlines(items, m)} openingMonth={…} closingLabel={monthEndLabel(m)} closeMonth={…} onPart={…} />` and `<BridgePartDetail part month={m} bridge items base />` (it loads `useMonth(m)` itself). Follow the `?part=` push pattern (`openPart`/`closePart`, state `nwPartPushed`, panel `history={false}`) for `?month=`. E2E helpers `bridgeValue`, `classValue`, `netWorthFigure` exist; the waterfall rows are `nw-bridge-<opening|saved|market|currency|unaccounted|other|closing>`, the known parts without an opening `nw-bridge-known`, the drill `nw-part` with `nw-part-value`.
  - Session C: `historySeries(items, { current, today, from: rangeStart(parseRange(?range), current, firstStoredMonth(items)) })`; a past month's waterfall from `bridgeFromHeadlines(items, month)` (its drill with `useMonth(month, { enabled })`).
  - U12: the live tally values held instruments without a price at 0; if U12 values them at an estimate in the portfolio, the hero exceeds the draft by that much and it shows as Other changes (its drill's draft difference). Keep the two in step or label it.
  - U13: `bridgeFromHeadlines`, `bridgeSentence`, `waterfallRows` and the months list's `cashAssetEq`/`marketGain`/`fxEffect` serve Stats' net-worth card; `ReportMonth` still lacks `fxEffect`/`marketGain`.
  - U14: the months list's headline carries the month-end net worth (`cashAssetEq`) for its rows.
  - Session C, for U12: the Market drill's "Open Investments" is where U12's "since month-end" per holding belongs; `/investments?type=equity|mf` is what the Stocks and Mutual funds rows open. If U12 values price-less holdings at an estimate, value the current month's live tally the same way, or the gap shows as Other changes (its drill's draft line).
  - Session C, for U13 and U14: `/net-worth?month=YYYY-MM` opens any month's waterfall (the link for "Explain change"); `MonthSheet`, `NetWorthBridgeView`, `monthRows` and `bridgeFromHeadlines` are reusable; `ReportMonth` still lacks `fxEffect`/`marketGain` (the months list has them). `29-net-worth` leaves the last two months unlocked as it found them; a later spec that needs a locked month can reuse its `lockViaApi`.
- Owner verified on:

---

## Phase U12: Investments (was Portfolio)

**Status:** 🔍 · **Size:** M · **Depends on:** U4 · **Feedback:** FB10 · **Research:** [04 §4](docs/ux/research/04-accounts-networth-investments.md#4-the-investments-page) · **Decisions:** D15 · **Parallel-safe with:** U10, U15

### In plain words
Investments is only about your stocks and mutual funds: what they're worth, what you put in, the gain or loss in rupees and percent, and how they moved since the last month-end. On the iPhone a clean list you can sort; on the Mac a proper table with sortable columns and a totals row. Allocation shows stocks against funds and stocks by sector. Every price shows its date; old or missing prices are flagged, never shown as zero. Check with Kite and Update prices stay one tap away.

### 🙋 Your actions
- **Before:** answer D15.
- **After:** approve the deploy; run 🧪.

### Context
- `routes/portfolio.tsx` (557 lines; at `/investments` since U4): totals, stocks and funds cards, Check with Kite, Update prices, warnings, a Holdings / Allocation switch, rows on phones and the sheet's eleven columns on wide screens. `routes/instrument.tsx` (one instrument: lots, trades, Invest, Redeem, prices), `routes/kite-check.tsx`, `components/portfolio-dialogs.tsx`.
- Core: `packages/core/src/investments.ts` (per position `invested`, `currentValue`, `unrealizedPnl` and its percentage, all-time `realizedPnl`), `prices.ts` (freshness), `month-prices.ts`. Instruments have `type`, `sector`, `amfi_code`, `isin`.
- Kite is the truth for holdings; corporate actions are fixed in the data by an agent (the owner's rule).
- XIRR is a Phase 14 item.

### Research and decisions
- Header: value, invested, unrealised P&L (₹ and %), since month-end, realised P&L. "Since month-end" = value − (last month-end value + net invested since); it replaces a day change, for which there's no daily data (04 §4).
- Phone rows: the name with a chip ("Direct · Growth") and "qty × avg" muted; value and P&L with a sign and ▲/▼, never colour alone. Desktop: a sortable table with a sticky header and first column, a totals row, tabular figures (04 §4).
- Every price with its date; stale prices flagged and counted; a missing price falls back to the last month-end price, then to cost, labelled (04 §4).
- **D15** (recommended): realised P&L for the financial year (April–March), all time beside it.

### Design
**iPhone: Wealth › Investments**
```
[ Net worth | Accounts | Investments ]
[ All | Stocks | Mutual funds ]
₹68,60,000                          ⚠ 2 prices stale
Invested ₹52,10,000
▲ ₹16,50,000 (31.7 %) unrealised
▲ ₹1,20,000 since 30 Nov · Realised this FY ₹45,000
HOLDINGS                          Sort: Value ▾
┌──────────────────────────────────────────────┐
│ Flexi Cap Fund      Direct · Growth          │
│ 1,234.567 × ₹62.10            ₹1,05,400      │
│                         ▲ ₹28,800 (37.6 %)   │
│ ABC Ltd                                      │
│ 120 × ₹1,410                  ₹1,66,800      │
│              ▼ −₹2,400 (−1.4 %) · ⚠ 18 Dec   │
└──────────────────────────────────────────────┘
ALLOCATION   Stocks 56 % ███████▒▒▒▒▒ Funds 44 %
By sector ›
[ Check with Kite ]   [ Update prices ]
```
**Mac:** the header figures in one row; the table Instrument · Qty · Avg cost · Price (date) · Invested · Value · P&L · P&L % · Since month-end · Weight, sortable, with a sticky header and first column and a totals row; allocation beside it (bars by type and by sector, or a treemap sized by value and coloured by P&L % if it reads well).
**A holding** (`/investments/:id`): its value and P&L, lots and folio, trades, realised P&L, the price and its date, month-end prices as a small chart; Invest and Redeem, unchanged.

### Scope
**In:** the page on both layouts; segments; header figures (since month-end; realised for the FY); sorting; allocation by type and by sector (where instruments have one; "Unclassified" otherwise); price dates and staleness; the holding page, Kite check, Update prices and the portfolio dialogs on the U3 components.
**Out:** XIRR (Phase 14); benchmarks; a sector data feed (sectors come from the instrument records).

### 🤖 Agent checklist
- [x] U12.1 Core: since month-end (from the last month-end value and the net invested since); realised P&L within a period; tests. *(Session A; with the API's reference month-end, the estimate for a missing price, the allocations per type and an instrument's month-end prices.)*
- [x] U12.2 Header, segments, phone rows, the sort sheet. *(Session B.)*
- [x] U12.3 The desktop table: sortable columns, sticky header and first column, totals row. *(Session B.)*
- [x] U12.4 Price dates, the stale flag and count, the fallback labels. *(Session B.)*
- [x] U12.5 Allocation by type and by sector. *(Session B; funds by fund category too.)*
- [x] U12.6 The holding page, Kite check, Update prices and the dialogs restyled. *(Session C; Update prices was restyled with the page in Session B.)*
- [x] U12.7 Tests: `11-investments`, `12-portfolio`, `13-prices`, `14-kite`; new E2E: sorting, segments, a stale price flagged, since month-end after a buy. *(Sessions B and C; 11 and 14 pass unchanged.)*
- [x] U12.8 Screenshots reviewed; DESIGN.md §7, §18–§20; completion record; 🙋 deploy with approval. *(Session C; DESIGN.md §4, §6–§9, §19–§21 and README updated. 🙋 Deploy: asked; not deployed.)*

### 🧪 How you verify
1. Wealth → Investments: value, invested, gain in ₹ and %, since month-end; **Stocks** and **Mutual funds** filter the list.
2. Sort by P&L % → the biggest gainers first.
3. A holding with an old price shows its date and ⚠; the header counts it.
4. Mac: sort the table by Value, then by P&L; the totals row matches the header.
5. Check with Kite and Update prices work as before.

### Completion record
- Built in three sessions (plan of 2026-12-22): **Session A** core, API and SPEC (SPEC v0.42; since month-end, realised P&L per period, the estimate for a missing current price, allocations per type, an instrument's month-end prices; on screen only the estimate's wording); **Session B** the Investments page on the phone and the Mac; **Session C** the holding page, Kite check, dialogs, the rest of the E2E, screens and docs.
- Completed on: 2026-12-22 (status 🔍, waiting for the owner's verification)
- What was built (key files):
  - Session A (2026-12-22; core, API, SPEC):
    - SPEC v0.42: §6.6 *The page* (segments, header figures, since month-end with its definition and reference month-end, realised P&L for the FY with the calendar year and all time, holdings rows and table, sorting, allocation by type, sector and fund category, Update prices and Check with Kite), *Prices* (every price with its date; stale after 3 working days, flagged per row and counted; a held instrument without a current price valued at its latest month-end price, else at cost, labelled and counted; was "left out of the current value"), the instrument page's month-end prices and realised FY; §6.6 *Net worth* (estimates count, the page says how many); §6.4 the current month's draft values such holdings at the same estimate. One decision-log row, changelog.
    - `packages/core/src/dates.ts`: `Period`, `financialYear(date)` (`{ from: 'YYYY-04-01', to: 'YYYY+1-03-31', label: 'FY 2026–27' }`), `yearToDate(date)`; 1 test (31 Mar / 1 Apr / 1 Jan, the century wrap).
    - `packages/core/src/investments.ts`: `realizedBetween` moved here from `investment-transactions.ts` (same function, now used by `buildPortfolio` too); `positionAt(trades, date)`, `netInvestedAfter(trades, date)` (buys/openings + cost, sells − proceeds, adjustments + their cost change; charges out), `sinceMonthEnd({ folios, monthEndDate, monthEndPrice, currentValue, currency })`, `allocationBy(holdings, keyOf, total)` (the former private `slices`). `InstrumentInput` gains optional `monthEndPrice` and `fallback` (`PriceFallback`: price, date, month); `buildPortfolio(instruments, currency, options?: { monthEnd?: MonthEndRef | null; periods?: PortfolioPeriods | null })`. `Holding` gains `priceBasis` (`'current' | 'month_end' | 'cost'`, `PRICE_BASES`), `fallbackDate`, `sinceMonthEnd`, `realizedFy`, `realizedYtd`; `PortfolioTotals` gains `realizedFy`, `realizedYtd`, `estimated`, `sinceMonthEnd`, `sinceMonthEndComplete` (`realizedPnl` stays all time; `complete` now means "every held instrument at its current price"); `Portfolio` gains `byEquitySector`, `byFundCategory` (shares of their type), `monthEnd`, `periods` (`byType`, `bySector` kept: `scripts/import`'s report reads `bySector`). Units held without a current price are valued at the fallback month-end price, else at cost (folios too), so a holding's `currentValue` is never null from `buildPortfolio`. 13 new tests (the estimate and its basis, allocation per type with Unclassified, realised in a period across 1 April and with an oversold sell, `positionAt`, `netInvestedAfter` with an opening, a buy with charges, a sell, a split, a correction and a pending buy, a demerger netting to zero, `sinceMonthEnd`'s five cases incl. a buy at the current price leaving it unchanged, `buildPortfolio` with a month-end and periods, partial and empty totals); the two existing `buildPortfolio` tests updated for the new fields and the estimate.
    - `packages/core/src/month-prices.ts`: `referenceMonthEnd(today, hasStoredPrices)` (decision 3), `priceAtMonthEnd(stored, current, date)`, `monthEndFallback(row)` (an owner-entered price dated the month's last day); `MonthPriceSource` gains `month_end` and `cost` (the draft's estimate). 3 tests. `portfolio-edit.ts`: `InstrumentDetail.monthEndPrices` (`MonthEndPriceView`: month, price, priceDate, source), `MONTH_END_PRICES_SHOWN = 24`. `import/portfolio.ts`: the import's acceptance check compares only holdings at a real price (an estimate never passes as the sheet's value).
    - API `lib/portfolio.ts` `loadPortfolio(db, id?, now?)`: one more read (live `month_prices` of M−1 and M−2, M = India's month; all instruments, so an instrument's page uses the portfolio's reference month), each input's `monthEndPrice` (stored, else a current price dated on or before the month-end), and only when some instrument has no current price `fallbackPrices(db, ids)` (its latest `month_prices` row); returns `options` (`monthEnd`, `periods` from `financialYear`/`yearToDate` of India's date), passed to `buildPortfolio` by `GET /api/portfolio` and `GET /api/instruments/:id`. `routes/instruments.ts`: `monthEndPrices` (one read, latest 24, reversed). `lib/month-prices.ts` `monthHoldings`: in a month that hasn't ended, a held instrument without a current price takes its latest month-end price (`source: 'month_end'`), else its cost (`heldCost`, `source: 'cost'`, price null, value = cost + pending), so the current month's draft (Net worth's live bridge) agrees with the portfolio (U11's note). 9 new API tests (no month-end → null; M−1 with a current price standing in; M−2; a current price newer than the month-end → partial; a buy at the current price leaves since unchanged; FY/YTD/all-time realised from sells either side of 1 April and 1 January; the month-end fallback then cost; `monthEndPrices` latest 24 oldest first; the draft's estimate with an ended month still asking for its own price).
    - Web (only what the estimate changes): Net worth's hero says "N holdings valued at an estimate (month-end price or cost)." from `totals.all.estimated` (`NetWorthHero`'s `missingPrices` prop → `estimated`; gallery updated); Investments' note reads "No current price for …: valued at its last month-end price, else at cost" and the total shows "≈" instead of "+?" while any holding is estimated. `month-close.tsx` labels the two new draft sources (never shown: an open month has no price step).
  - Session B (2026-12-22; the Investments page on the phone and the Mac):
    - `apps/web/src/lib/portfolio.ts` (pure; new `lib/portfolio.test.ts`, 12 tests): `SEGMENT_OPTIONS`, `SORT_KEYS`/`SORT_LABEL` (value, P&L, P&L %, since month-end, invested, name, price date), `naturalDir`, `parseInvestmentsParams` (`?type=equity|mf`, U11's class links, `?sort=&dir=`; unknown values fall back), `sortParams` (defaults stay out of the URL), `nextSort` (the same column flips), `sortHoldings` (unknown figures last both ways, ties by name), `shownPriceDate`, `pnlTone`, `priceFlag` (an estimate before a stale price), `holdingChip`, `holdingDetail` ("GAMMA · FMCG · Broker"), `weightOf`, `soldOut`, `platformsOf`; `TYPE_LABEL`, `signedPercent`, `pnlClass` kept.
    - `routes/investments.tsx` rewritten thin (550 → ~260 lines) over `components/investments/`: `investments-header.tsx` (`InvestmentsFigures`: the phone's stacked figures and the Mac's one-row card, `portfolio-total`, `since-month-end` with "≈ … · partial", `realised-fy` opening the Realised sheet; `PricesRow`: "Prices as of 21 Dec", "⚠ N prices stale" (`stale-prices`, a button that sorts by price date, oldest first), "N holdings estimated" (`estimated-count`), Check with Kite, Update prices; `NeedsAttention` (`portfolio-notes`: estimated holdings named with their basis, trades that don't add up, pending fund buys)), `holdings-list.tsx` (the phone's rows, `holding-row`: name + chip, value; "qty × avg" + the flag, P&L ▲/▼ signed with %; "Sort: Value" button), `holdings-table.tsx` (the Mac's 10-column table in its own scroller: sticky header, first column and `tfoot` totals row, `<th aria-sort>` with header buttons, two `tbody` groups on All, Weight with the invested share under it), `price-flag.tsx` (`PriceFlagText`, `PnlText`), `allocation.tsx` (the type bar on All, stocks by sector, funds by category: three cards on the Mac, `Disclosure`s on the phone; `allocation-type`, `allocation-sector`, `allocation-fund-category`), `realised-sheet.tsx` (FY, calendar year, all time; charges and dividends received), `investments.gallery.tsx` (figures with a partial since month-end, the needs-attention card, rows in every flag state, the Mac's table).
    - Segments **All · Stocks · Mutual funds** (radio group "Show", every layout) write `?type=`; the figures, prices row, needs-attention card, list, totals row and allocation follow the segment; "No stocks yet" / "No mutual funds yet". The Holdings/Allocation tab switch is gone; sold holdings are a `Disclosure` (`sold-holdings`) with each one's realised P&L; Show archived stays.
    - E2E: `12-portfolio` (New instrument; the allocation cards read directly), `13-prices` (the stale flag on Gamma Foods' row and the count, both gone after Update prices), `20-design-foundation` and `25-add-edit` (New instrument); new `30-investments-page.spec.ts` (segments with reload and the figures from the API; the Mac's header sorting with `aria-sort` and the totals row; the phone's sort sheet, no horizontal scroll, the Realised sheet; a stale price flagged and counted and its count sorting by price date; a holding without a price at cost, counted, named in Needs attention, and Net worth's estimate note). Screens: `seed.setup.ts` adds Fabrikam Metals (price 10 days old), Adatum Bank, Sample Gilt Fund through the closed months and Tailspin Pharma bought this month without a price; `pages.ts` adds `investments-funds`, `investments-sort-desc`, `investments-sort-sheet` and `gallery-investments`.
  - Session C (2026-12-22; the holding page, Kite check, dialogs, tests, screens, docs):
    - `InstrumentDetail` gains `monthEnd` and `periods` (the portfolio's, from `loadPortfolio`'s options), so the holding page labels "since 30 Nov" and "Realised FY 2026–27" like the list; API test extended (the page's `monthEnd`, `sinceMonthEnd` and `periods` equal the portfolio's).
    - `routes/instrument.tsx` (545 → ~230 lines) over new `components/investments/instrument-summary.tsx` (the hero `instrument-summary`: value with ≈ when estimated, unrealised P&L ▲/▼ with %, `instrument-since`, the price with its date and source in words or its flag (⚠ stale via `priceFreshness`, month-end, at cost) and Edit price; the figures: shares/units, average, invested, `instrument-realised-fy`, the calendar year, `instrument-realised-all`, dividends, charges), `month-end-prices.tsx` (`month-end-prices`: an inline SVG sparkline, `aria-hidden`, first and last month, low and high; the latest 6 months newest first with date and source "fetched / latest price / entered by you", the rest under **Earlier months**; hidden when none), `instrument-lists.tsx` (folios, trades with Enter units, dividends as `GroupedList`s; every testid and name kept). The subtitle adds the platforms. Width stays `max-w-3xl` (the screenshots read well; a two-column hero isn't needed).
    - `routes/kite-check.tsx`: a summary card with counts (Differences, Needs an agent, Explained, Matching), the groups as grouped lists under `GroupHeading`s with their actions, **Matching Kite** a `Disclosure`; rows in new `components/investments/kite-row.tsx` (`KiteRow`, `KiteRows`, `KiteStatusChip`: icon + Differs / Needs agent / Matches / Explained; Kite and App shares and cost in aligned columns). No behaviour change.
    - `components/portfolio-dialogs.tsx`: the type as a `SegmentedControl`, a trade's kind as new `RadioChips` (`components/ui/chip.tsx`, a `role="radiogroup"` of chips with arrow keys; in the chips gallery), optional fields marked "(optional)" in muted text, `size="lg"` full-width submit buttons. Labels and names unchanged.
    - `lib/portfolio.ts`: `PRICE_SOURCE_LABEL`, `MONTH_PRICE_SOURCE_LABEL`, `KITE_STATUS_LABEL`, `sparklinePoints` (+1 test); `lib/dates.ts` `shortMonthLabel`. Gallery (`investments.gallery.tsx`): the hero with month-end prices, a stale and an at-cost hero, Kite rows in three states.
    - E2E `30-investments-page.spec.ts` +3: since month-end unchanged by a buy of 5 Alpha Mills shares at the current price, invested grown by exactly that, the Mac's "Since <last month-end>"; Gamma Foods' last month at ₹210.00 "entered by you"; a sale of 2 Alpha Mills shares → `instrument-realised-fy` equals the API's `realizedFy`, the header's Realised this FY grown by it; the holding page at 390 px. Screens: `instrument` (Northwind Industries, looked up in `pages.spec.ts`), `instrument-trade`, `instrument-new`, `kite-check`.
    - DESIGN.md §4 (estimate, since month-end, periods, allocations, reference month), §6 (`GET /api/portfolio`, `GET /api/instruments/:id`), §7 (`/investments`, `/investments/kite`, `/investments/:id`), §8 (seven U12 rows), §9 (a U12 row), §19 (stale per row and counted, in §4), §20–§21 (Investments; estimates in net worth; the Kite correction difference with U11's bridge); README (Investments, price flags, Kite check).
- New dependencies: none.
- Deviations from this plan (and SPEC updates):
  - Session A: no `realizedPnlBetween`: core already had `realizedBetween(trades, from, to)` (booked profit's guard), so it moved into `investments.ts` and `buildPortfolio` uses it per folio; `positionFromTrades` wasn't refactored onto an `applyTrade` (not needed: `realizedBetween` replays twice per period, O(trades), well inside R19 for a few hundred trades).
  - Session A: `sinceMonthEnd` takes the holding's folios (`folios: TradeInput[][]`), not one trade list, so the month-end position is per folio as everywhere else.
  - Session A: a holding valued at an estimate has no since-month-end figure (null, the total marked partial); a total whose holdings are all unknown is null rather than a partial ₹0. `realizedFy`/`realizedYtd` are null (holding and totals) when no periods are passed (the import).
  - Session A: the reference month is chosen over all instruments, also for one instrument's page (the page and the list agree on "since 30 Nov").
  - Session A: the current month's draft (`GET /api/months/<current>`) values holdings without a current price at the same estimate (SPEC §6.4 amended), from U11's note, so Net worth's "Other changes" doesn't show the estimate as a gap. The plan's step 7 only changed the note.
  - Session B: the sort sheet reuses U9's `OptionSheet` (rows are buttons with a check, not radios; no `sort-sheet.tsx`); choosing a key sorts in its natural direction (the phone has no way to reverse it; `?dir=` from a link is honoured). The Weight column isn't sortable (on a segment it orders exactly as Value). Qty and Avg cost aren't sortable (as planned).
  - Session B: phone/tablet vs Mac is chosen with `useLayout()` (one DOM, so `portfolio-total` and `realised-fy` stay unique), not with CSS as the old page did; the tablet gets the phone's list.
  - Session B: the Realised P&L sheet opens on the Mac too (from the Realised cell), so the charges and dividends stay reachable there; the cell itself shows the FY figure with the calendar year and all time under it.
  - Session B: the header figures, the prices row ("N prices stale", "N holdings estimated") and Needs attention follow the segment, like the totals.
  - Session B: an estimated holding's Price cell shows "–" with "30 Nov month-end" / "at cost" under it (the view doesn't carry the fallback price itself); the phone row shows "30 Nov month-end price" / "At cost".
  - Session B: "⚠ N prices stale" is a button that sorts the list by price date, oldest first (the stale names left the notes card, as planned).
  - Session B: the Mac's figures are one card of five cells, not `StatTile`s; totals and the totals row are whole rupees (D2), rows exact; P&L on the phone's rows is whole rupees, values exact.
  - Session B: E2E selectors `getByLabel('Sector')` in 12, 20, 25 became `{ exact: true }` (the page now shows "Stocks by sector" under the dialog).
  - Session C: the holding page's Back keeps the list's segment and sort through history (`LargeTitleHeader`'s Back is `navigate(-1)` when there is history), so no query is carried in the links; a page opened directly goes back to `/investments`.
  - Session C: the Dividend button keeps its label "Dividend" (the plan's "Record dividend" was the old docs' name); the holding page also shows the calendar year's realised P&L (eight figures, an even grid; D15 offers both periods).
  - Session C: `InstrumentDetail` gained `monthEnd` and `periods` (additive), not planned; without them the page couldn't label its figures.
  - Session C: no change to `11-investments` or `14-kite` (both pass as is); the Kite rows' "Matching Kite" summary text is kept for 14.
- Decided by the agent for the owner (2026-12-22, to review): the plan's decisions 1–12 (U12 has no 🙋 decision of its own; D15 was answered (a) on 2026-12-21), recorded in SPEC v0.42. Session A built the data of 1 (realised for the FY, the calendar year and all time), 2 (since month-end on values, a Kite correction counted as invested, splits and bonuses nothing, a demerger netting to zero, charges out), 3 (the reference month-end: M−1 with any stored price, else M−2, else none; a current price dated on or before the month-end stands in), 4 (a missing current price → the latest month-end price, then cost, labelled by `priceBasis`/`fallbackDate` and counted by `estimated`, in every total, net worth and the current month's draft), 5 (the stale rule unchanged: `priceFreshness`, 3 working days; Session B shows it per row) and the data of 6 (allocation by type, stocks by sector, funds by fund category, "Unclassified"), 10 (folios as "lots") and 11 (month-end prices of an instrument). Session B built the screens of 1 (Realised this FY, the Realised P&L sheet), 4–5 (each row's flag, the counts), 6 (the type bar, sector and category lists; the tab switch gone), 7 (the chip: fund category, NSE symbol), 8 (`?type=`, U11's value, and `?sort=&dir=`), 9 (the title bar's New instrument; Update prices and Check with Kite under the figures) and 12 (one scroller with sticky header, first column and totals row; Weight with the invested share under it). Session C built 10 (folios as the holding's lots: units, cost, value), 11 (the month-end prices sparkline and list) and kept the holding page at `max-w-3xl` (the plan left the width to the screenshots).
- Known issues / follow-ups:
  - Session B: the Mac's table scrolls inside the page (its own scroller, max height the viewport less 7 rem) so its header, first column and totals stay put; with a short table there's no inner scroll. Nested scrolling may feel odd with a long table; review on the Mac (🧪 4).
  - Session B: `cn()` drops a text-size token beside a colour class; the new components use `clsx` where both meet (global fix in U16).
  - U11's bridge and U12's since month-end differ on purpose for a Kite correction (no transaction): the tally's market gain (Asset Value change − transaction-based net invested) counts it as market, since month-end as invested. Documented in DESIGN.md §8 and §21 (Session C).
  - Session C: the first full E2E run had one failure in `29-net-worth` ("a new other asset … Update value moves Market"): the net-worth figure read right after Update value's toast was still the old one (a refetch race; nothing in U12 touches it). See the checks for the re-run.
  - Session C: the screens' seed fetches every stock at ₹200 for the closed months, so the holding page's sparkline is flat there; the gallery shows a real curve.
  - 🙋 Owner actions left open: approve the deploy (no migration in U12); run 🧪 1–5 on the iPhone and the Mac; `wrangler tail` on `GET /api/portfolio` after the deploy.
  - A month-end price entered by the owner has no date; its fallback is dated the month's last day.
  - `GET /api/portfolio` and `GET /api/instruments/:id` gain one indexed read (two months of `month_prices`) and O(trades) work per period; 🙋 measure with `wrangler tail` after the deploy.
- Checks (Session A): `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test` all green (core 508, parsers 88, sms-sweep 27, API 246, import 24, web 236); `pnpm build` (main chunk 1,033.01 kB, gzip 326.47; Recharts and `@mm/parsers` not in it); `pnpm test:e2e` 180 passed (full suite, unchanged specs: priced holdings' figures unchanged; Net worth's specs green with the draft's estimate). No screens: only the estimate's wording changed on a page (Session B adds the page's screens).
- Checks (Session B): `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test` all green (core 508, parsers 88, sms-sweep 27, API 246, import 24, web 248: +12 in `lib/portfolio.test.ts`); `pnpm build` (main chunk 1,033.58 kB, gzip 326.63; the page's components only in the lazy Investments chunk; Recharts and `@mm/parsers` not in it); `pnpm test:e2e` 184 passed (full suite, 4 new in `30-investments-page`); `pnpm screens` for `investments`, `investments-funds`, `investments-sort-desc`, `investments-sort-sheet` and `gallery-investments` axe-clean at phone, tablet and desktop, light and dark, images reviewed (figures don't wrap at 430 px; ▲/▼ and the sign on every P&L; the stale ⚠ and "at cost" flags on rows and in the Price column; the sticky header, first column and totals row with opaque backgrounds in dark mode; the type bar's wealth colours; the sort sheet with its check). Fixed from the images: the type bar now lists Stocks first; tighter spacing under the phone's figures; the gallery's Mac figures scroll sideways on a phone.
- Checks (Session C): `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test` all green (core 508, parsers 88, sms-sweep 27, API 246 (two tests extended), import 24, web 249: +1 `sparklinePoints`); `pnpm build` (main chunk 1,034.47 kB, gzip 326.92: +0.9 kB for `RadioChips` and `shortMonthLabel` in shared modules; the holding page 14.8 kB, the Kite check 7.4 kB and Investments 23.1 kB stay lazy; Recharts and `@mm/parsers` not in main); `pnpm test:e2e` 187 passed on the second full run (3 new in `30-investments-page`; the first run's one failure was the `29-net-worth` race in Known issues, green on the re-run); `pnpm screens` for `instrument`, `instrument-trade`, `instrument-new`, `kite-check`, `investments`, `gallery-investments` and `gallery` axe-clean at phone, tablet and desktop, light and dark, images reviewed (the hero's figures don't wrap at 430 px; ▲/▼ and signs; the price's date and source in words; the stale ⚠ and "At cost" heroes in the gallery; the month-end list and sparkline; the trade kinds as chips in the phone's sheet; the type control in New instrument; Kite rows with status chips). Fixed from the images: the gallery's Kite rows now show consistent figures per status.
- Notes for the next phase:
  - Session B: `GET /api/portfolio` (`PortfolioView`) now carries per holding `priceBasis` ('current' | 'month_end' | 'cost'), `fallbackDate` (for "30 Nov month-end price"), `sinceMonthEnd` (null = "–"), `realizedFy`, `realizedYtd`, beside `priceDate`/`priceSource`; per `totals.all|equity|mf`: `sinceMonthEnd` (null → hide the line), `sinceMonthEndComplete` (false → "≈ … partial"), `realizedFy`, `realizedYtd`, `realizedPnl` (all time), `charges`, `estimated` ("1 holding estimated"), `complete`; top level `monthEnd` (`{ month, date }`: "since 30 Nov" from `date`), `periods` (`fy.label` "FY 2026–27", `ytd.label` "2026"), `byEquitySector`, `byFundCategory` (shares of the type), `byType`. Stale per row: `priceFreshness(holdings, today)` as today. Dividends received for the Realised sheet: sum of the holdings' `dividends`.
  - Session C: `GET /api/instruments/:id` has `monthEndPrices` (oldest first, ≤ 24; `priceDate` null = entered by you) and `holding.realizedFy`/`realizedYtd`/`sinceMonthEnd`; Net worth's estimate note is `NetWorthHero`'s `estimated`.
  - Session C (from B): reuse `components/investments/price-flag.tsx` (`PnlText` for ▲/▼ signed figures, `PriceFlagText` for the price's date and flags) and `lib/portfolio.ts` (`priceFlag`, `pnlTone`, `dayMonth` from `lib/net-worth`) on the holding page. The list's query (`?type=&sort=`) isn't carried into the holding page's links yet (Session C step 1: back to `/investments` keeping it). Screens to add: `instrument` (Northwind Industries or Fabrikam Metals in the screens seed have month-end prices for the three closed months; Tailspin Pharma has none), `instrument-trade`, `instrument-new`, `kite-check`. The "since month-end after a buy" and holding-page E2E go into `30-investments-page.spec.ts` (Alpha Mills for buys and sells, Gamma Foods read-only; `holding-since` is the table's Since cell). DESIGN.md §7 routes and the `components/investments/` files, README's Investments lines and the dashboard 🔍 are Session C's.
  - U13: reuse `financialYear`/`yearToDate` (`Period`) from `@mm/core` dates, and `realizedBetween` for realised P&L in any period.
  - U13 (from C): an instrument's realised P&L per period is on `GET /api/instruments/:id` (`holding.realizedFy`/`realizedYtd`, labels from `periods`); the class colours are `--wealth-stocks`/`--wealth-funds` (`text-wealth-stocks` etc.). `RadioChips` (`components/ui/chip.tsx`) is available for one-of-few choices that wrap; `shortMonthLabel` ("Dec 2026") in `lib/dates.ts`.
- Owner verified on:

---

## Phase U13: Stats (was Reports)

**Status:** 🔍 · **Size:** L · **Depends on:** U11 · **Feedback:** FB12 · **Research:** [05 §1–4](docs/ux/research/05-stats-close-setup.md) · **Decisions:** D15 · **Parallel-safe with:** U15

### In plain words
Stats answers "how am I doing over time?" in a few clear cards instead of eight stacked charts: the period's key figures (income, spending, saved, savings rate, change in net worth), each against the previous period and your average; where the money went; income against spending month by month; and net worth with what drove each month. Tap any bar or point and a panel shows that month or category, what's behind it, and links to its transactions, its month, or the explanation of a net-worth change. Filters become chips; the period is one control.

### 🙋 Your actions
- **Before:** answer D15 if U0 didn't.
- **After:** approve the deploy; run 🧪.

### Context
- `routes/reports.tsx` (1,130 lines; at `/stats` since U4): native selects for period, currency, account, category and label; summary tiles; **Income and spending** (a tap on a bar shows links), **Savings rate**, **Spending by category** (stacked by month: the 8 largest and "Everything else"; sub-categories with a category filter), **Category breakdown**, **Total Cash and net worth**, **Unaccounted**, **‹account›: balance** (with an account filter), **Top merchants**, **Spending by label**; each with a Table view; CSV export. Data: `GET /api/reports` (`ReportMonth` in `packages/core/src/reports.ts`). Drill-downs link into Transactions (`from`, `to`, `kind`, `merchant`).
- Imported months (2020–2025) have totals only.
- The bridge and its drill (U11).

### Research and decisions
- A strip of key figures with comparisons; "Where it went"; a trend with a comparison line; net worth with its drivers (05 §1).
- Recharts 3.11: a tap selects through the chart's `onClick` (`activeLabel`, `activeTooltipIndex`); `Tooltip` with `defaultIndex` and `trigger="click"`; the `responsive` prop; the accessibility layer is on by default. A fixed readout instead of floating tooltips; tables as the screen-reader path; no Brush (05 §2).
- A tap selects, never navigates; the selection lives in the URL; a sheet (phone) or side panel (Mac) shows the figures, the change, the top drivers and links; breadcrumbs mark the drill path (05 §3).
- Imported months shaded, "Totals only", no links to empty transaction lists (05 §1).
- **D15** (recommended): YTD and FY among the periods.

### Design
**iPhone: More › Stats**
```
Stats
[1M] [3M] [12M] [YTD] [FY] [All] [Custom]       ← one control
(Account ▾) (Category ▾) (Label ▾) (INR ▾)       ← filter chips
┌ Last 12 months ─────────────────────────────────┐
│ Income ₹24.6L ▲ 8 %     Spent ₹14.2L ▼ 3 %      │  against the previous 12 months
│ Saved ₹10.4L            Savings rate 42 %       │
│ Net worth ▲ ₹18.2L                              │
└─────────────────────────────────────────────────┘
┌ Income and spending   [Amounts | Savings rate]  ┐
│ bars by month; a dotted 12-month average         │
│ Aug 2026 · In ₹2.1L · Out ₹1.3L              ›   │  the fixed readout under the chart
└─────────────────────────────────────────────────┘
┌ Where it went           [Ranked | By month]     ┐
│ 🏠 Rent    ₹5.4L  ████████████████  38 %     ›   │
│ 🍔 Food    ₹2.4L  ███████            17 %     ›   │
└─────────────────────────────────────────────────┘
┌ Net worth                                       ┐
│ month-end line; each month's drivers as bars    │
│ above and below zero; tap → its waterfall       │
└─────────────────────────────────────────────────┘
┌ Tracking: unaccounted by month                  ┐
┌ Top merchants · Labels                          ┐
┌ ‹account›: balance (with an account filter)     ┐
```
- **Selection sheet** (a month, a category, a merchant): the figure, its change against the previous period and the average, the top three drivers, and **View transactions** (today's links), **Open month**, **Explain change** (U11's waterfall). Breadcrumbs show the path (Stats › Aug 2026 › Food › Swiggy); Back steps out.
- **URL:** e.g. `/stats?range=12m&month=2026-08&cat=<id>`. Period and view toggles replace the history entry; a drill adds one; defaults stay out of the URL. Old `/reports?…` links open the same view.
- **Imported months:** shaded; the readout says "Totals only"; no transaction links.
- **Every card** keeps a **Table** view; ⋯ in the header: Export CSV.

**Mac:** the cards in a two-column grid with the period control at the top; a selection opens in a side panel that stays open while you click through months.

**Where each of today's charts goes (R2)**

| Today | In Stats |
|---|---|
| Summary tiles | The key-figures card, with comparisons |
| Income and spending | Income and spending (Amounts) |
| Savings rate | Income and spending (Savings rate) |
| Spending by category (stacked by month) | Where it went (By month) |
| Category breakdown | Where it went (Ranked); sub-categories in the selection sheet |
| Total Cash and net worth | Net worth (Total Cash as a second line) |
| Unaccounted | Tracking |
| ‹account›: balance | The same card with an account filter (also on the account's page, U10) |
| Top merchants, Spending by label | Top merchants, Labels |

### Scope
**In:** the page on both layouts; the period control and filter chips; the cards above; selection and drill-down; the URL state; imported months; tables and CSV.
**Out:** Sankey, calendar-heatmap and day-of-week charts (§8); saved reports; forecasts.

### 🤖 Agent checklist
- [x] U13.1 Core: period ranges (1M, 3M, 12M, YTD, FY, All, Custom); comparisons with the previous period and the 12-month average; each month's drivers from U11's bridge; tests.
- [x] U13.2 API: `ReportMonth` gains `fxEffect` and `marketGain` (stored for locked and imported months, null for open ones) unless U11 already added them; tests.
- [x] U13.3 Period control and filter chips with sheets, over the same URL parameters (old links keep working).
- [x] U13.4 The cards with their Table views; selection through the chart's `onClick`, the fixed readout.
- [x] U13.5 The selection sheet (phone) and side panel (Mac), breadcrumbs, drill links.
- [x] U13.6 Imported months shaded and without links.
- [x] U13.7 Tests: `10-reports` updated (renamed `10-stats`); new E2E: tap a month → sheet → View transactions shows that month; Explain change opens the waterfall; Back closes the sheet; a period switch keeps the filters; an old `/reports?…` link.
- [x] U13.8 Screenshots reviewed; DESIGN.md §7, §17; completion record; 🙋 deploy with approval (asked; not deployed).

### 🧪 How you verify
1. More → Stats → **12M**: income, spending, saved, savings rate and net-worth change, each with its comparison.
2. Tap August in Income and spending → a sheet with August's figures → **View transactions** → August's transactions.
3. Where it went → Food → its sub-categories and top merchants → a merchant → its transactions.
4. Net worth → tap a month that fell → **Explain change** → its waterfall.
5. Pick a 2023 month → "Totals only", no transaction link.
6. Each card's **Table** shows the same figures.

### Completion record
- Built in four sessions (plan of 2026-12-22): **Session A** the figures (SPEC v0.44, core, API, data and URL helpers; no visible change but the CSV's two columns); **Session B** the page and month drill; **Session C** Where it went, Net worth and the category, merchant and Explain-change drill; **Session D** screens and docs.
- Completed on: 2026-12-22 (not deployed: waiting for approval)
- What was built (key files):
  - Session A (2026-12-22; the figures):
    - SPEC v0.44 (v0.43 was taken by a parallel fix): §6.9 *Controls* (1M, 3M, 12M, YTD, FY, All, Custom; `period=year` reads as YTD; filter and currency chips; card views), *Key figures and comparisons* (the previous period, the fair comparison of a period ending today, the 12-month average, Saved month for month, net worth's change), *Cards* with where each Reports chart went (R2), *Selection and drill* (levels, breadcrumbs, the history rule, URL), *Imported months*, *Net worth drivers*, *Export*; a decision-log row and the changelog. The old *Charts* list and *Controls* were replaced; the month-figures table, *Rules* and *Currency view* stay.
    - `packages/core/src/tally.ts` `closeHeadline(row)`: a close's stored headline (locked, or imported), now the one rule behind `GET /api/months` (`routes/months.ts` uses it) and reports.
    - `packages/core/src/reports.ts`: `ReportCloseRow` gains `fxEffect`, `marketGain`; `ReportMonth` gains `fxEffect` (locked live months; null for imported and open ones), `marketGain` (locked live and imported months) and `bridge` (U11's `bridgeFromHeadlines` over every close mapped through `closeHeadline`, so the opening may come from before the period and skips combined months; only for a month with a month-end figure); `ReportResponse.firstMonth`; `ReportQuerySchema.withBalance` (`'true' | 'false'`); the currency view converts `fxEffect`/`marketGain` and each bridge part at the month's rate and recomputes Other changes (no rate → no bridge). 5 new tests (the bridge equals `bridgeFromHeadlines` on the same closes and adds up; imported without Currency; a combined predecessor; an open month and a missing opening; the converted bridge adds up, none without a rate).
    - `packages/core/src/stats.ts` (new, exported): `STATS_PERIODS`, `StatsPeriod`, `STATS_PERIOD_LABEL`, `DEFAULT_STATS_PERIOD`, `parseStatsPeriod`, `periodRange` (FY via U12's `financialYear`), `statsPeriodTitle`, `shortMonthName`, `spanLabel`, `previousSpan`, `previousLabel`, `comparisonSpan`, `elapsed`/`Elapsed`, `perMonth`, `compareFigure`/`Compared` (`{ value, previous, average, changeBp }`, U14's shape), `statsSummary` (income, spending, saved, savings rate with `changePts`, net worth's change, previous span, elapsed, partial, averageShown; filtered = spending only), `rollingAverage`, `topDrivers`, `netWorthSeries`/`NetWorthPoint`. 20 tests (every period on 15 Dec, the FY and calendar-year boundaries, custom swapped and clamped, previous and comparison spans per period, labels, prorating on day 15 of 30 and for YTD, no comparison before the first month with data, an average needs 3 months, Saved over closed months, net worth with and without the opening month-end, All, filtered, rolling averages with gaps, drivers, the series).
    - API `apps/api/src/lib/reports.ts`: `CLOSES_SQL` reads `fx_effect` and `market_gain`; `firstMonth` passed from `FIRST_MONTH_SQL`; `withBalance=false` skips `accountBalance`. 3 tests: a locked live pair (fields, bridge = `bridgeFromHeadlines(GET /api/months)`, residual, `firstMonth`), an imported month with a combined predecessor, `withBalance=false` → `balance: null` with the same categories.
    - Web: `data/reports.ts` `useStatsReports(query, compare)` → `{ report, compare }` (the comparison with `withBalance: 'false'`; `compare` null without a span, since its disabled query would read the period's own cached "All" report); `data/persist.ts` `CACHE_VERSION` `u13-v1`; `lib/stats-url.ts` (`readStatsParams`, `statsQuery`, `periodParams`, `selectionDepth`, `selectParams` with push/replace and `deeper` for a sub-category, `withSelection`, `crumbs`, `STATS_SELECTION_PARAMS`; 10 tests incl. the old `/reports` queries); `lib/csv.ts` `MONTH_COLUMNS` + **FX effect**, **Market gain** after CashAsset Eq (test updated; Backup's monthly summaries get them too).
  - Session B (2026-12-22; the page and the month drill):
    - `routes/stats.tsx` rewritten as the orchestrator (≈ 180 lines, was 1,152): `readStatsParams` → `statsQuery` + `comparisonSpan` → `useStatsReports`; the header's ⋯ **Stats options** menu with **Export monthly summaries (CSV)** (off while a filter is set, as before); the period control and filter chips; `StatsBody`. `app-shell.tsx`: `/stats` is `max-w-6xl` on the desktop.
    - `components/stats/` (all imported only by the lazy route, and the dev gallery): `period-control.tsx` (`SegmentedControl` **1M · 3M · 12M · YTD · FY · All**, a **Custom** chip that reads "Jan 2019 – Jun 2019" with ✕ **Clear custom period**, its panel **Custom period** with **From month** / **To month** applied on close through `afterPanelEntry`); `stats-filters.tsx` (`ChipScroller` "Filters": U9's `AccountSheet`, `CategoryFilterSheet`, `OptionSheet` for Label and **Currency**, a currency chip "INR ⌄" named "Currency: INR", **Clear filters**; choices apply once the sheet has closed); `key-figures.tsx` (`report-totals`: Income, Spending, Saved, Savings rate, Net worth, each with "▲ up 8 % vs previous 12 months" (arrow, sr-only word, good/bad tone), "avg ₹…" for periods under 12 months, "₹… a month on average" for longer ones, "includes December so far"; with a filter one tile **Spending with these filters** with `filtered-spending`); `change-line.tsx`; `chart-parts.tsx` (`ImportedShade` with Recharts 3's `useXAxisScale`/`usePlotArea`, one band per run of imported bars; `ChartReadout` `chart-readout`; `MonthButton`); `income-spending-card.tsx` (`chart-income-spending`: **Amounts | Savings rate** (`trend=rate`), bars with the dotted rolling 12-month average of spending, or the rate with its dotted average; no floating tooltip; selected month at full opacity, others dimmed; imported months shaded; the Table's first cell a button named as before, plus "12-mo avg spending"); `tracking-card.tsx` (`chart-unaccounted`, title **Tracking**, readout, selection, shading); `list-cards.tsx` (`merchant-list` **Top merchants** and `label-list` **Labels** as `GroupedList`s; rows still link to their transactions this session); `balance-card.tsx` (`chart-balance` over U10's `balanceTrend`, with a Source column and **Open account**); `selection-frame.tsx` (`SelectionFrame`: a `ResponsivePanel history={false}` sheet or dialog on phones and tablets, on the desktop a sticky in-page `section` pane, `data-panel="inline"`, 400 px beside the cards with **Close** and Esc; `Breadcrumbs` `nav "Drill path"`; both `data-testid="stats-selection"`); `month-detail.tsx` (the month's Income, Spending, Saved, Savings rate and month-end Net worth against the month before and the 12-month average, via `statsSummary` over the bar's months; **Top changes** from `topDrivers`; **View transactions**, **View income** (live months), **Open ‹month›**; "Imported · totals only", "With Mar 2019 (combined)"; a quarter lists its months); `stats-body.tsx` (the period line, notices, key figures, the card grid, the selection, the combined-months note); `legacy-cards.tsx` (Spending by category, Category breakdown and Total Cash and net worth, moved unchanged until Session C replaces them); `stats.gallery.tsx`.
    - `lib/stats-view.ts` (+ test): `monthCellText`, `bucketText`, `isQuarterKey`, `isImportedBucket`, `selectedBucket` (a month inside a quarter; a combined month's empty bar isn't selectable), `bucketSpan` (with combined months), `bucketRateBp`, `importedRuns`, `formatChangePct`/`formatChangePts`, `changeView` (arrow, word, tone per figure), `useMoneyAxis`, `activeKey`. `lib/use-stats-selection.ts`: `select(level, value)` pushes or replaces through `selectParams` with `state.statsDrill`, `preventScrollReset`, no view transition; `stepTo(target, levels)` goes back over the entries this page pushed and replaces for the rest (a deep link closes by replace). `lib/use-url-params.ts`: `latestSearch()` and `rememberSearch()` (a push keeps `latest` in step). `lib/nav.ts`: `withoutSelection(pathname, search)` leaves `month`, `cat`, `merchant`, `explain`, `part` out of `/stats`' scroll key and the tab's remembered path (`txn` everywhere, as before; test). `components/ui/segmented-control.tsx`: a value that isn't an option checks none (Tab reaches the first).
    - Removed: `components/account-options.tsx` (no callers left, U10's note), `parsePeriod`/`PERIOD_LABEL`/`PeriodPreset` in `lib/report-view.ts` (and their test).
    - E2E: `e2e/10-reports.spec.ts` → `e2e/10-stats.spec.ts` (moved on disk): the period selector (12M radio, **Custom** panel, no preset checked, the months chip), the bar test (Jan opens its pane: imported, totals only, no View income; Feb's bar replaces it, its readout, **View transactions** → Feb's spending), the account filter through `filterBy`, AED through the currency chip, the CSV through ⋯ **Stats options**, the phone's **All** radio; new: key figures compare with the previous period (Feb 2019 "Income₹91,500", "▲ up 1.7 % vs Jan 2019"), a period switch keeps the filters, an old `/reports?period=year&categoryId=` link (YTD checked, the Category chip), Back closes the pane at the same scroll position, the pane stays open while clicking through months (one Back closes it; Esc closes it; "With Mar 2019 (combined)"). `e2e/helpers.ts`: `statsSelection`, `statsPeriod`, `openStatsMonth`. Screens: `stats-rate`, `stats-month`, `stats-custom`, `stats-filters`, `gallery-stats`.
  - Session C (2026-12-22; Where it went, Net worth and the drill):
    - `components/stats/where-it-went-card.tsx` (`card-where-it-went`, **Ranked | By month**, `where=months`): Ranked = `ranked-list.tsx` (`category-breakdown`: icon, name, whole amount, share, a bar in the category's own colour, ›; 8 rows then **All categories (N)**; with a category filter its sub-categories, its own spending "Food › Other" plain); By month (`chart-category-trend`) = the top-8 stack in each category's colour (`stackColors`), imported shading, a tap selects the month, a readout (spent and the two largest). Tables: Category, Amount, Share, Change vs the previous period / the stack by month.
    - `components/stats/net-worth-card.tsx` (`chart-net-worth`, replaces Total Cash and net worth): month-end net worth with Total Cash dashed (a band scale so points sit over the bars), and under it, `syncId="nw"`, each month's drivers as diverging stacked bars (Saved, Market, Currency, Unaccounted, Other changes) with a dot for the net change; titles "Net worth by month" / "What changed net worth each month"; a tap or the readout selects the month; the readout "Nov 2026 · ₹6,44,600 · ▲ ₹27,050 · saved ₹31.6K, market −₹4.5K", or "Not closed yet" with **Close ‹Mon›** (ended) / **Open Net worth** (current). Table: Month (button), Net worth, Total Cash, Change, Saved, Market, Currency ("n/a"), Unaccounted, Other.
    - `components/stats/category-detail.tsx`: the category's own report pair (`useStatsReports` with `categoryId`, `withBalance=false`, the scope = the month shown or the period, its `comparisonSpan`; only while open): spending with its change and 12-month average, **View transactions**, sub-categories (a step deeper, Δ against the previous span), top 5 merchants (a step deeper). `cat=none`: the amount only.
    - `components/stats/merchant-detail.tsx`: amount, count, share of the scope's spending, **View transactions** (`merchant` + `categoryId`); figures from the category's report (cached), a month's own report, or the page's.
    - `components/stats/explain-detail.tsx`: `MonthNetWorth` (the month sheet's Net worth: `bridgeSentence` + **Explain change**, or "Not closed yet" / "‹Prev› has no month-end figure"), `ExplainDetail` (U11's `NetWorthBridgeView` for `ReportMonth.bridge` in the report's currency, parts clickable in the base currency only, **Open in Net worth** → `/net-worth?month=`), `PartDetail` (U11's `BridgePartDetail` with `useMonths`).
    - `month-detail.tsx`: Net worth section, the links right under the figures, Top changes rows select `cat`, a "Where it went" list (5 rows + All) selecting `cat`. `list-cards.tsx`: Top merchants rows open the merchant. `stats-body.tsx`: the selection at every level (month, category, merchant, explain, part; with or without a month), titles from the crumbs, the scope, the cards wired. `legacy-cards.tsx` deleted.
    - `lib/stats-view.ts`: `stackColors`, `categoryColorVar`, `rankedRows`/`RankedRow`, `shareText`, `categoryTotals`, `NW_DRIVERS`, `topParts`, `openingMonthOf`, `runsOf` (5 tests); `lib/stats-url.ts`: `showParams` (a card's pick: push the first, replace while a selection shows; drops the month), `selectionKey` (1 test); `use-stats-selection.ts` `show`.
    - E2E `10-stats`: the biggest category → its sheet → View transactions (same range assertions); AED and the axis on `chart-net-worth`; new: Where it went → Food → sub-categories and merchants → a merchant → its transactions, Back and a breadcrumb; Explain change → waterfall (Saved/Market/Unaccounted, Currency not available, parts add up) → Saved part → Back three times; By month; a phone tap on a bar → sheet → View transactions → Back → Back. `16-month-prices` and `27-transactions-list` follow the new cards. Screens: `stats-where-months`, `stats-category`, `stats-merchant`, `stats-explain`, `stats-explain-part`, `stats-imported` (mocked imported months).
  - Session D (2026-12-22; review, polish, docs):
    - Screens reviewed (every `stats*` page and `gallery-stats`, phone, tablet and desktop, light and dark). Fixed: the breadcrumbs no longer repeat the title (`Breadcrumbs` in `selection-frame.tsx` lists the steps above it: "Stats › Oct 2026 › Net worth change" over "Market"; the gallery case shows the title under it); the per-month hint "₹86,253 a month on average" wrapped to two lines on the phone, now "avg ₹86,253 a month"; the Net worth tile's "needs month-end figures" now names the missing one ("needs the month-end of Dec 2025") through `StatsSummary.netWorth.missing` (core, +1 test case); the key figures' columns follow the card's width (container queries: two, three from 576 px, five from 896 px) instead of the window's, since with the Mac's pane open five columns ran crore figures into each other (seen in the gallery's long-figure case).
    - Looked at and left as they are: axis ticks in lakhs on every money axis (₹1L…₹4L, ₹2L steps on the drivers chart at 140 px, −₹2L below zero); the readouts' contrast and the selected bar at full strength with the others dimmed (light and dark); the imported shading visible in dark mode; the six segments at 430 px (fit at the regular size; Custom is its own chip); the pane sticky beside a long page; the tablet's dialog with a category sheet.
    - Performance: `pnpm build` main chunk 1,042.12 kB (gzip 329.87; Session C 1,042.08), Stats chunk 86.20 kB (Session C 86.25), lazy; Recharts (in the lazy `chart-format` chunk) and `components/stats/` aren't in the main chunk. Requests on `/stats`: the report and its comparison (`withBalance=false`); a category sheet adds its pair while open, a merchant under a month without a category one more.
    - Keyboard: a new E2E (`10-stats` "by keyboard"): from the card's Table button Tab reaches the chart (its arrow keys move inside it and don't trap Tab), then the readout; Enter opens the month's pane, Esc closes it. The Table's month buttons and the crumbs are buttons in the tab order (existing tests click them).
    - E2E: `10-stats` crumb assertions follow the new trail (the merchant and Saved are the sheet's headings); `e2e/helpers.ts` `gotoFresh(page, path)` and `netWorthFigure` use it; `29-net-worth`'s `bridge()` waits for the waterfall's opening and closing rows (below).
    - Flaky `29-net-worth` fixed: the app restores its IndexedDB query cache on a full load and refetches in the background, so a figure read straight after `page.goto` in the same test could be the one cached before the change (the Update value test's net worth, and the bridge read while the month-ends were still loading). `netWorthFigure` now opens Net worth with that cache deleted first (from `/favicon.svg`, a same-origin document that isn't the app, so nothing holds the database open or writes to it afterwards): the page shows a skeleton until the server's data arrives, so the figure read is the new one. `bridge()` waits for the waterfall instead of counting rows that may not be there yet. No timeouts added. 15-net-worth uses the same helper.
    - Docs: DESIGN.md §4 *Stats' figures*, §6 `GET /api/reports` (`withBalance`, the new fields, `firstMonth`), §7 `/stats` (URL parameters, `components/stats/`, `use-stats-selection`, `scrollKey`), §8 nine U13 rows, §9 the U13 testing row, §12 the cache version, §17 *Month figures* and *Stats (U13)* replacing the Reports screen paragraph, §24 *Charts that select*; the stale `AccountOptions` note in §7 removed. README: **Stats (Phase U13, was Reports)**. This record: Sessions B and C's "What was built" lines had been written into U1's completion record by mistake; moved here.
- New dependencies: none.
- Deviations from this plan (and SPEC updates):
  - Session A: SPEC v0.44, not v0.43 (taken by a parallel change to §6.4/§6.5 while this session ran).
  - Session A: no `bridgeInputs` helper: reports map every close onto the months list's shape through the new shared `closeHeadline` and call U11's `bridgeFromHeadlines` itself, so there is one opening walk and one headline rule (the months route uses it too).
  - Session A: `comparisonSpan` reaches one month further back than the plan (`from − max(n, 12) − 1`): net worth's previous change for 12M and its 12-month average need the month-end 13 months before the period.
  - Session A: Saved and the savings rate compare month for month: the previous figure sums the previous span's months at the same positions as the period's months that have savings (the plan said "likewise, without prorating"; with the current month open, comparing two closed months with three would be unfair).
  - Session A: `rollingAverage(months, field, firstMonth, window = 12)` (argument order) leaves out the current month, which is partial; `statsPeriodTitle` gives YTD/FY as "2026 so far" / "FY 2026–27 so far" always (they always end today); Custom is clamped to the current month and to 240 months.
  - Session A: `useStatsReports(query, compare, options)` takes the span as a second argument (the plan had one object).
  - Session B: with the desktop pane open the cards stack in one column beside it (the plan had two columns and the pane: at 1440 that leaves two 330 px charts); closed, two columns.
  - Session B: breadcrumbs show from two levels deep (Stats › Aug 2026 › Food); at one level the crumb only repeated the title. The pane always has **Close**, the sheet its grabber and ✕.
  - Session B: the Custom period's months apply when its panel closes (**Show**, Esc, swipe), not on each change: replacing the URL while the panel's history entry is current would leave an extra Back step (the U9 filter-sheet rule).
  - Session B: a bar's own `onClick` selects its month (with the chart's `onClick` for the line and the gaps): Recharts 3 handles the pointer a frame late, so a quick click's chart state can be empty or the previous band. The rows are memoised for the same reason (new data resets Recharts' pointer state).
  - Session B: **View transactions** shows when the bar has spending from transactions (Σ `spendingByCategory` ≠ 0). Imported months in the 2019 fixture do have the import's transactions (January's ₹10,500), so the plan's bar test still opens January's link; **View income** never shows for an imported month.
  - Session B: `AccountOptions` and `parsePeriod` deleted here (the plan had it in Session C): this session removed their last callers.
  - Session C: `merchant=` carries the merchant's name (as reports list it), matched without case against the report's key; the plan's `stats-url` comment said key.
  - Session C: a pick from a card on the page (a Ranked row, a Top merchants row) shows the period's item through a new `showParams`: the month shown is dropped; the first pick pushes, one picked while a sheet or pane is open replaces it (like another month). Picks inside a sheet keep the plan's `selectParams` (push a level deeper).
  - Session C: the month sheet also lists **Where it went** (5 rows, then All), each opening the category in that month; and its links (View transactions, View income, Open month) moved right under the figures, where the phone's half-height sheet shows them (the plan had them last). The category sheet's View transactions likewise sits under its figure.
  - Session C: the Net worth card stays monthly over periods longer than 24 months (both charts monthly, synced): a quarter has no single month-end bridge. The line chart uses a band scale and hides its X axis above the drivers chart, so points sit over their bars.
  - Session C: the net-worth axis no longer starts at ₹0 (its domain follows the values), so the axis test reads ₹1L–₹4L in round steps (the intent kept).
  - Session C: under a category filter, its own spending ("Food › Other") isn't a step deeper (it is the page already), and a sub-category's crumbs skip that parent.
  - Session C: Explain change is offered only with both month-ends; a part's detail only in the base currency (another currency shows the waterfall without links and a note). U11's part detail replaces the history entry when it links on (its rule on Net worth), so Back from there returns to the waterfall.
  - Session C: the imported zero-spending check of the plan's E2E is skipped: every 2019 month in the fixture has spending from transactions (month-detail's rule: no View transactions without it).
  - Session D: the breadcrumbs list only the steps above the title (the plan's "Stats › Aug 2026 › Food › Swiggy" now reads "Stats › Aug 2026 › Food" over the title "Swiggy"); longer periods read "avg ₹X a month" (decision 5 had "₹X a month on average"). No `pushUrlParams` was added (the plan's §7 note): pushes go through `use-stats-selection.ts`'s `navigate`, and DESIGN.md describes that.
  - Not built (plan decision 20): spending by original currency (the owner's open question from U6); a per-card CSV (decision 17: the page's Export plus each card's Table).
- Decided by the agent for the owner (2026-12-22, to review): U13's only 🙋 decision, D15, was answered (a) on 2026-12-21 (YTD and FY both offered). The plan's design decisions, recorded in SPEC v0.44: Session A built the data and rules of 1 (`period` kept with `from`/`to`; `year` → YTD; `trend`, `where`, `month`, `cat`, `merchant`, `explain`, `part`), 2 (the periods), 3 (the previous period), 4 (prorating; `firstMonth`), 5 (the 12-month average for periods under 12 months), 7 (each month's drivers from the stored figures through U11's bridge), 8 (the currency view converts the parts and recomputes Other changes), 11 (push for a first or deeper pick, replace at the same level, in `selectParams`), 14 (the comparison as a second report with `withBalance=false`), 17 (the CSV's two columns) and 18 (the rolling averages). Sessions B–D build the screens of 1–20. Session B built the screens of 1 (URL), 6 (whole units, ▲/▼ with a word, "pts" for the rate), 11 (push or replace, Back closes), 12 (the desktop's in-page pane; dialog on tablets, sheet on phones; `max-w-6xl`), 15 (imported months shaded, "Imported · totals only", no View income), 17 (Export in the ⋯ menu), 18 (the dotted averages) and 19 (filtered spending only). Session C built the screens of 9 (the Net worth card), 10 (Explain change inline, parts, Open in Net worth), 13 (merchant sheet; labels still link), 15 (no View transactions without spending from transactions) and 16 (Where it went), and decided: card picks show the period's item (replace while a selection shows); the month sheet lists its categories too; the parent's own spending under a category filter isn't a drill step. Session D decided: the trail above a selection's title leaves out the current step (the title); the net-worth tile names the missing month-end; the per-month hint is "avg ₹X a month".
- Known issues / follow-ups:
  - In another currency, each month's bridge converts its opening at that month's rate, so a month's change in the drivers card can differ from the difference of two points of the converted net-worth line by the rate's own move (the line converts each month-end at its own month's rate).
  - The server's `currentMonth()` is the Worker's clock (UTC) while the page's is the device's; near midnight IST the two can disagree for a moment (existing behaviour).
  - Session B: the main chunk grew 7 kB (1,034.59 → 1,041.64 kB): `@mm/core` is bundled into the main chunk as one module, and core's `stats.ts` functions are now used (by the Stats chunk), so tree-shaking keeps them. Moving them out would need core split into entry points (U16's performance pass).
  - Session B: in a long period's Table, a combined month (Mar 2019) is plain text, as before (its figures are in April's row).
  - Session C: `cat=none` (Uncategorized) has no `/transactions` filter for "no category": its sheet shows the amount only, without View transactions or sub-categories and merchants.
  - Session C: a merchant outside the report's top list (deep link) shows "No spending at ‹name› here among the merchants listed".
  - Session C: a category sheet asks for two more reports while it's open (its scope and comparison); a merchant under a month without a category one more. Measure `GET /api/reports` CPU after deploy (Session D note).
  - Session C: over All (several years) the Net worth card's monthly bars are thin on a phone.
  - Session C: `29-net-worth` "a new other asset … Update value moves Market" failed once (net worth read right after Update value still the old figure) and passed on a full rerun. Fixed in Session D (the cached figure; see above).
  - Session D: measure `GET /api/reports` CPU with `wrangler tail` after deploy: two calls per view, four with a category sheet open (Phase 14 Worker CPU, R19).
  - Session D: with the month-end before the period missing (a period starting before the first close), the Net worth tile has no change and says which month-end it needs; SPEC §6.9 keeps that rule (no fallback to the first month-end in the period, as All does).
  - Session D: other specs that read a figure right after `page.goto` in a test that changed data earlier can hit the same restored-cache race; `gotoFresh` is the pattern to use if one turns flaky.
  - 🙋 Owner actions left open: approve the deploy; run 🧪 1–6 on the iPhone and the Mac.
- Checks (Session A): `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test` all green (core 533, parsers 88, sms-sweep 27, API 249, import 24, web 259); `pnpm build` (main chunk 1,034.59 kB, gzip 326.97; Stats 52.0 kB stays lazy; Recharts and `@mm/parsers` not in main); `pnpm test:e2e` 187 passed (full suite, unchanged specs). No screens: no page changed (Session B adds them).
- Checks (Session C): `pnpm format:check`, `typecheck`, `lint` clean; `pnpm test` all green (core 533, parsers 88, sms-sweep 27, API 249, import 24, web 273); `pnpm build` (main chunk 1,042.08 kB, gzip 329.86; Stats chunk 86.25 kB, lazy); `pnpm test:e2e` 196 passed (full suite; a first run had one failure in `29-net-worth` "a new other asset … Update value moves Market", the net worth read straight after the update one step stale, which passed on the rerun: noted as a possible flake); `pnpm screens -g stats` 73 passed (12 Stats pages × 6 variants + seed, axe clean), images looked at (phone, desktop, light and dark).
- Checks (Session D): `pnpm format:check`, `typecheck`, `lint` clean; `pnpm test` all green (core 533, parsers 88, sms-sweep 27, API 249, import 24, web 273); `pnpm build` (main chunk 1,042.12 kB, gzip 329.88; Stats chunk 86.23 kB, lazy; Recharts and `components/stats/` not in main); `pnpm test:e2e` 197 passed on three full runs in a row (one new keyboard test; `29-net-worth` passed each time); `pnpm screens -g stats` 73 passed (12 Stats pages and the gallery × 6 variants + seed, axe clean, no `KNOWN` entries for Stats), images looked at (phone, tablet and desktop, light and dark).
- Notes for the next phase:
  - Session B: `readStatsParams(params, currentMonth())` → `period`, `range`, `filters`, `currency`, `trend`, `where`, `selection`; `statsQuery(p, base)` and `comparisonSpan(p.period, p.range)` → `useStatsReports(query, span)`; `statsSummary({ months: report.months, compare: compare?.data?.months ?? null, period, range: { from: report.from, to: report.to }, current, today: todayLocal(), firstMonth: report.firstMonth, filtered })` for the key figures, `previousLabel(period, summary.previous)` for "vs …", `statsPeriodTitle` for the card's title, `perMonth` for periods of 12 months or more, `STATS_PERIOD_LABEL` for the control. The dotted line: `rollingAverage([...compare months, ...report months], 'spending' | 'savingsRateBp', report.firstMonth)`. Selections through `selectParams` (its `mode` says push or replace), closing through `withSelection(params, { explain: false })`, breadcrumbs from `crumbs(sel, names)` (each crumb's `selection` and `depth`). `STATS_SELECTION_PARAMS` is what `lib/nav.ts`'s scroll key must leave out (copy the list there).
  - Session C: `ReportMonth.bridge` feeds U11's `NetWorthBridgeView`; `netWorthSeries(report.months)` the Net worth card; `topDrivers(month.spendingByCategory → { key, amount }, previous month's)` the month sheet's Top changes.
  - Session D: review the pane's title repeating the last crumb; the key figures' "Net worth – needs month-end figures" when the month-end before the period is missing; the drivers chart's ticks at 140 px; the tablet dialog with a long category sheet; DESIGN.md for the new files (`where-it-went-card`, `ranked-list`, `net-worth-card`, `category-detail`, `merchant-detail`, `explain-detail`), `showParams`, `stackColors`, `rankedRows`, `NW_DRIVERS`. (Done in Session D.)
  - U14: `compareFigure` returns `{ value, previous, average, changeBp }` (U14's month review can show "vs Oct" and the 12-month average the same way); `statsSummary` over a single month's report (`period: 'custom'`, the month as the range, the comparison report's months) gives the month's income, spending, saved, savings rate and net-worth change, as the Stats month sheet does (`stats-body.tsx` builds it, `month-detail.tsx` shows it); `ReportMonth.bridge`, `fxEffect` and `marketGain` are on every report month, and `netWorthSeries` turns them into points; the month-sheet pattern (figures, links right under them, Net worth with Explain change, Top changes from `topDrivers`) is in `stats-body.tsx`, `month-detail.tsx` and `explain-detail.tsx`.
  - Any phase: an E2E that reads a figure after a full `page.goto` in a test that changed data earlier should use `gotoFresh` (`e2e/helpers.ts`), not a timeout.
- Owner verified on:

---

## Phase U14: Month close

**Status:** 🔍 · **Size:** M · **Depends on:** U5, U10, U11 · **Feedback:** FB13 · **Research:** [05 §5](docs/ux/research/05-stats-close-setup.md#5-month-close-and-the-monthly-review)

### In plain words
Closing a month becomes a checklist you can do in any order and leave half-done: balances (one tap when a balance matches, or type the real one and see the difference as you type), exchange rates, prices, and the gaps left to explain. **Lock** becomes available once everything is resolved. After locking, the month's page becomes a review: what happened in one sentence, key figures against last month and your average, why net worth changed (the waterfall), how you did against your limits, the biggest changes and unusual expenses, and how well the month was tracked. The months list becomes one calm row per month.

### 🙋 Your actions
- **After:** approve the deploy; close the next month with it (December, early in January); run 🧪.

### Context
- `routes/months.tsx` (the list, with "Imported" and "Locked" badges on every row), `routes/month-close.tsx` (728 lines; Balances → Review → Lock through `?step=`), `components/tally.tsx`, `components/month-lock.tsx`; Home's `CloseMonthPrompt`.
- API (`apps/api/src/routes/months.ts`): `GET /months`, `GET /months/:month`, `PUT /months/:month/snapshots`, `PUT /months/:month/rates`, `POST /months/:month/prices/fetch`, `PUT /months/:month/prices`, `POST /months/:month/adjustments` (Record gap: Unaccounted, or Value change on `other` accounts), `POST /months/:month/lock`, `POST /months/:month/unlock`. Each part is already saved on its own, so the checklist needs no new endpoint.
- The tally and its rules (SPEC §6.4; DESIGN.md §4, §15); imported months (DESIGN.md §16); locked months are read-only.

### Research and decisions
- One question per account (does it match?), the difference shown as you type, a one-tap "Matches" and "All remaining match"; for a gap, "Find it" first and "Record as unaccounted" second; sections that save as you go instead of a strict wizard; lock only when everything is resolved (05 §5: YNAB, Actual, NN/g).
- After locking: a review with a headline sentence, figures against last month and the 12-month average, the net-worth waterfall, the biggest changes, unusual items, tracking quality; neutral wording (05 §5).

### Design
**Closing** (phone: full screen, no tab bar · Mac: two columns, the live tally on the right)
```
✕  Close November 2026
Balances 7/9 · Rates 1/1 · Prices 12/14 · Gaps 1
BALANCES                           [All remaining match]
[ICICI] Savings      expected ₹5,40,000   [ Matches ✓ ]
[KOTAK] Credit card  expected ₹38,500     [ 38,950    ]  difference ₹450 → a gap
RATES    USD 85.62 (fetched 30 Nov) ✓
PRICES   12 fetched ✓ · 2 missing [enter]      market gain so far ₹1.31L
GAPS     Kotak credit card · ₹450
         [ Find it ]          opens Add for that account, dated in November
         Record as unaccounted ›   (asks for a reason)
[ Lock November ]   ← available when every row is resolved
```
**A locked month: the review**
```
November 2026                                     🔒  ⋯ (Unlock)
You saved ₹62,000 (31 %). Net worth rose ₹1.85L, mostly from market gains.
[Income ₹2.0L ▲ 4 %] [Spent ₹1.38L ▼ 6 %] [Saved 31 %] [Net worth ▲ ₹1.85L]
Why net worth changed     U11's waterfall
Budgets                   7 of 9 within their limit · Shopping ₹1,400 over
Biggest changes           Travel ▲ ₹12,000 · Food ▼ ₹3,100 · …
Unusual                   ₹18,000 Flights (2× the usual for Travel) · …
Tracking                  Unaccounted ₹450 (0.3 % of spending) · 8 of 9 matched first time
Details ›                 accounts, tally, rates, prices (today's tables)
```
**Months list:** one row per month: its name, a status only when it needs attention (Ready to close, Open), the month-end net worth and its change; earlier years collapsed; imported years as one group ("2020–2025 · imported").

### Scope
**In:** the checklist on both layouts, the review of a locked month, the months list, the restyled detail tables, Home's prompt opening the checklist.
**Out:** statements (Phases 11–12 add "Import statement" to the balance rows); any change to the tally's rules.

### 🤖 Agent checklist
- [x] U14.1 Core: `closeProgress(detail)` (counts per section, whether Lock is allowed) and `monthReview(month, previous, average, budgets)` (the sentence, biggest changes, unusual items: the largest transactions and categories above 1.5× their 12-month average, tracking quality); tests, including the neutral wording.
- [x] U14.2 The checklist: sections, live differences, Matches and All remaining match, Find it (Add prefilled with the account and a date in the month, returning to the checklist), Record as unaccounted with a reason, rates and prices with the implied market gain, Lock; `?section=` replaces `?step=` (old links still work).
- [x] U14.3 The review of a locked month (budgets from U5, the waterfall from U11), details collapsed; imported months keep their sheet-figures card.
- [x] U14.4 The months list.
- [x] U14.5 Full screen on phones; two columns on the Mac.
- [x] U14.6 Tests: `07-month-close`, `09-history-import`, `16-month-prices`; new E2E: close in a different order, leave and come back, All remaining match, Find it, the review after locking.
- [x] U14.7 Screenshots reviewed; DESIGN.md §7, §15; completion record (🙋 deploy with approval left to the owner).

### 🧪 How you verify
1. Home → "November is ready to close" → the checklist; tap **Matches** on two accounts, leave, come back → they're still done.
2. Type a wrong balance → the difference shows at once; **Find it** → add the missing expense → back in the checklist the gap is gone.
3. **All remaining match** → Lock becomes available → lock.
4. The month now reads as a review: a sentence, figures with comparisons, the waterfall, budgets, biggest changes, tracking.
5. The months list shows one row per month; 2020–2025 sit in one collapsed group.

### Completion record
- Built in four sessions (plan of 2026-12-22): **Session A** rules, API and data (no visible change); **Session B** the checklist on both layouts; **Session C** the review of a locked month and the open and imported month pages; **Session D** the months list, touchpoints, final checks and docs.
- Completed on: 2026-12-23
- What was built (key files):
  - Session A (2026-12-22):
    - SPEC v0.45: §6.4 "The checklist in detail" (sections and `?section=` with the old `?step=` mapped; saved as you go: Matches, a typed balance on Enter or leaving the field, All remaining match; the difference while typing; credit cards as the outstanding amount; Find it; Record as unaccounted with a reason kept in the note; Record value change for `other` accounts; Lock in the checklist once no gap is left while the API's rule stays; full screen on phones, the tally beside the sections on the Mac; the review's definitions: comparisons, biggest changes, unusual, budgets, tracking, neutral sentence templates); §6.4 "Gaps and locking": the reason. Changelog and two decision-log rows.
    - `packages/core/src/month-close.ts` (new, exported): `closeProgress(detail)` → balances (rows `missing | matched | gap`, the same set as `missingSnapshots` plus any entered), rates (foreign currencies; missing = in `missingRates` or no closing rate), prices (held instruments; missing names), gaps, unconverted, `remaining`, `canLock` (= open, ended, the server's `canLock` and no open gap); `CLOSE_SECTIONS`; `marketGainWithPrices(tally, holdings, edits, currency)`; `monthReview(input)` → `figures` (income, spending, saved, net-worth change as U13's `Compared` via `compareFigure`, against M−1 and the average of the 12 months before with figures, none with fewer than 3; the savings rate), `headline` (with `driver` and `driverMostly`), `bridge` (the report month's U11/U13 bridge, else `bridgeFromTally`), `budgets`, `changes`, `unusual` (categories and the 3 largest expenses), `tracking`; `reviewSentence(headline, money)`; constants `UNUSUAL_RATIO_BP`, `MIN_SHARE_BP`, `REVIEW_TOP`, `MIN_AVERAGE_MONTHS`, `AVERAGE_MONTHS`. `month-close.test.ts`: 38 tests (progress for a fresh month, all matched, a gap, a closed account, rates, prices with pending units, unconverted, not ended and locked; market gain with a typed and a missing price; comparisons and averages over fewer months, net-worth change, a negative saving, the tally fallback; the driver for a market gain, a market loss with savings, a currency move, spending more with "led by", no change; budgets within/over/none; top-3 changes with the 1 % floor and Unaccounted left out; unusual at exactly 1.5×, below the floor, a new category, fewer than 3 months; largest expenses without adjustments, transfers, pending or unconverted ones, with the ratio note; tracking; a month without market gain; every sentence template and a neutral-wording test).
    - `schemas.ts`: `MonthAdjustmentSchema` gains `reason: optionalText(200)` (`MonthAdjustmentInput`). `apps/api/src/routes/months.ts` `POST …/adjustments` appends `: ‹reason›` to the note. 1 new API test (trimmed reason in the note, 400 at 201 characters, an empty reason gives the old note).
    - `data/months.ts`: month mutations share a TanStack mutation `scope` per month (run in order); after a mutation that answers with the detail, the months list is invalidated exactly and every other month's detail, not this one (no second live tally); `useRecordGap(month)` takes `{ accountId, reason? }` and refetches the detail; `useFetchMonthPrices` in the same scope; `useMonthReview(month, { enabled })` (the month, `useReport` M−12…M, `useBudget`, `useTransactions({ month })`, categories → `monthReview`; returns `review`, `detail`, `isLoading`, `error`, `budgetError`, `retry`). `data/budgets.ts`: `useBudget` and `useCategoryLimits` take `{ enabled }`.
    - Web libs: `lib/month-close.ts` (`actualFromInput` via U7's `evaluateAmount`, cards as outstanding, `inputFromActual`, `shownBalance`, `isCardRow`, `differenceText` incl. "value up/down" for `other` accounts, `remainingText`, `sectionFromParams`, `closeHref`, `findItHref`), `lib/months.ts` (`monthNetWorth` = the stored `cashAssetEq`, `monthStatus`, `groupMonths` with each row's change against `bridgeOpeningMonth`), `lib/nav.ts` `isFullScreen`. Tests: `lib/month-close.test.ts` (9), `lib/months.test.ts` (4), `nav.test.ts` (+1).
    - `routes/month-close.tsx`: only the `useRecordGap` call's new argument (no visible change).
  - Session B (2026-12-22): the checklist on both layouts.
    - `components/month-close/`: `CloseProgressBar` (`<ul aria-label="Close progress">` of links "Balances 7/9 · Rates 1/1 · Prices 12/14 · Gaps 1", each replacing `?section=` and scrolling there, its state in words for screen readers, a check when done), `CloseSectionShell` (a section with an `h2`, a scroll margin under the phone's bar), `BalanceSection`/`BalanceRow` (logo, U10's `accountDetail` line, "Expected ₹48,000" or for a card "Expected outstanding ₹38,500"; *missing*: a field labelled with the account's name ("Actual balance" / "Outstanding") and **Matches**, the difference while typing ("Difference: ₹450 unaccounted", `aria-live`), Enter (moves on to the next field) or leaving the field saves the row, Escape cancels a change; *matched*: "✓ Matched ₹48,000" with **Change**; *gap*: "₹500 unaccounted · see Gaps" with the actual and the expected; **All remaining match** saves every row without a balance in one request, toast "N balances match"; a draft is local to its row), `RatesSection` (`rate-<CUR>` kept: "USD 85.6200 · rate of 30 Nov, fetched ✓" with Change, a field when missing, the opening rate only when this month stores it), `PricesSection` (auto-fetch once, **Fetch again**, missing prices first with a field, the rest in a disclosure "N prices fetched" (or "N prices" once one is yours) with Change, units, date, source and the live "Value ₹…", "Market gain so far" from `marketGainWithPrices` with the drafts), `GapsSection` (`gap-row` "Axis · ₹500 unaccounted" with **Find it** first and **Record as unaccounted** under it; an `other` account's "value up ₹12,000" with **Record value change** (one tap) and Find it; foreign transactions without a base amount as a row linking to the month's transactions; `no-gaps` "Nothing to explain: every balance matches." or "No gaps so far."), `RecordGapSheet` (`ResponsivePanel` "Record ₹450 as unaccounted" / "…as unaccounted income", **Reason** required ("Give a reason"), toast "Recorded as Unaccounted on ‹name›"), `LockPanel` (**Lock ‹Month YYYY›**, disabled until `closeProgress().canLock`, `remainingText` under it; the sheet "Lock ‹Month YYYY›?" with the server's blockers, **Notes (optional)** `#close-notes` and **Lock month**; the sheet stays open while the navigation replaces its history entry), `LiveTally` (`TallyCard` and a **Sheet figures** disclosure with `LegacyCard`).
    - `routes/month-close.tsx` rewritten: one page of sections (Balances; Exchange rates and Prices only with foreign accounts or holdings; Gaps), `?section=` scrolled into view on load (`sectionFromParams`, old `?step=` mapped); the detail is fetched again on every visit (`useMonth(month, { fresh: true })`) and a locked month redirects to `/months/M` only once the server confirms it; imported and not-ended months keep their cards. Phone: a ✕ (`LargeTitleHeader`'s new `dismiss`), no tab bar or add button (`TabBar` reads `isFullScreen` on the page's location, so they stay away under Find it's sheet), the Tally in a disclosure at the end, a sticky bar with the Lock button above the home indicator (hidden while the keyboard is open). Tablet: one column, Back, the same bar. Mac (≥ 1024 px): `grid-cols-[minmax(0,1fr)_22rem]`, the right column sticky with the progress, Lock and the live tally; `app-shell.tsx` gives the page `max-w-6xl` and no tab-bar padding when full screen.
    - `transaction-form.tsx` `goBack()`: over a page it goes back to it before `returnTo` (Find it returns to the mounted checklist; `returnTo` is kept for a form opened directly). `lib/use-row-save.ts` (a row's save on Enter/blur/button, skipping the value just sent), `lib/month-close-view.ts` (`scrollToSection`), `lib/month-close.ts` `sectionId`, `progressItems` (+2 tests).
    - E2E: `helpers.ts` `closeRow`, `matchBalance`, `enterBalance`, `recordGap`, `lockMonth`. `07` rewritten by intent (the difference while typing, Enter saves, the gap row, Lock disabled with "1 gap left", **Find it** over the checklist back to `/months/LAST/close`, Record with a reason, Sheet figures, `lockMonth` with notes; the phone test: full screen, ✕, Change → Matches ≥ 44 px, the ₹100 gap recorded before Lock). `16`: heading **Prices**, the "N prices fetched" disclosure, the market gain follows the typed price, Enter saves, **All remaining match**, `lockMonth`. New `31-month-close` (9 tests, M−3 with its own bank, card and wallet): leave and come back, `?section=gaps` in view, a card's outstanding, a price, All remaining match, Lock disabled with the gap, Find it (Add prefilled with the account and the month's last day, back to the checklist, gap gone), Record's required reason kept in the note, an old `?step=review` link, the phone (no tab bar or add button, the Lock bar at the bottom, no sideways scroll, ✕ to `/months/M3`), the Mac's tally beside the sections, lock (M−3 stays locked for Session C).
    - Screens: `seed.setup.ts` leaves M−4 half-done (prices fetched, Everyday Savings matched, Rewards Card ₹450 off, Gold and Lent to Ravi not entered); Rewards Card opens six months back and the holdings four months back; a ₹18,450 trip on the card in M−4, paid in M−3. `pages.ts`: `month-close`, `month-close-gaps`, `month-close-record`.
  - Session C (2026-12-22): the review of a locked month, the open and imported month pages.
    - `components/month-review/`: `MonthReviewView` (the lock line "Locked on 22 Dec 2026", the sentence `review-headline` from `reviewSentence` in whole units, then the cards; skeletons while the report loads, an error with Retry; the notes; on the Mac the cards in two columns with Tracking full width, Details below), `ReviewKeyFigures` (`region` **Key figures**: Income, Spent, Saved with "31 % of income", Net worth's signed change; "▲ 4 % vs Oct" through Stats' `ChangeLine` with the tone forced neutral; "avg ₹…" from the 12-month average; two columns, four once the card is wide), `review-cards.tsx` (`ReviewCard` = a `section` named by its `h2`; **Why net worth changed** = U11's `NetWorthBridgeView` for the review's bridge, its parts opening `/net-worth?month=M&part=`; **Budgets** "7 of 9 within their limit", the over ones with their icon and "₹1,400 over", **Budgets for ‹Month› ›**, or "No limits were set for ‹Month›." with **Set limits ›**, its own error with Retry; **Biggest changes** rows "Travel · ₹34,000 vs ₹22,000 · ▲ ₹12,000" linking to `/transactions?month=M&categoryId=`; **Unusual**: categories "7.8× your average of ₹30,621" and **Largest expenses** "12 Oct · Shopping · 7.8× the usual for Shopping" linking to `/transactions/<id>` (Edit opens over the review); **Tracking** "Unaccounted ₹450 (0.3 % of spending)" and "8 of 9 accounts matched without an adjustment"), `MonthDetails` (a `Disclosure` **Details**, "Accounts, tally, sheet figures, rates, categories": accounts with logos (`month-account` kept), the tally, the sheet figures, exchange rates with date and source, spending and income by category, the unlock log), `MonthNotes`, `OpenMonthView` (`month-open`: "Not closed yet", `month-progress` "Balances 2 of 4 · Prices 6 of 6 · Gaps 1" from `closeProgress`, **Close ‹Month YYYY›**; the current month "December hasn’t ended: draft figures"; Details open), `ImportedMonth` (moved out of the route: the status line with its texts kept, **Lock month** while unlocked, `combined-into`/`combined-from`, the sheet's figures first, balances, spending by category, the unlock log, notes), `MonthMenu` (⋯ **More actions** → **Unlock month**, the unchanged `UnlockMonthDialog`).
    - `routes/months.tsx` `MonthPage`: the header's ⋯ on locked months (live or imported); locked live → the review, open live → the open-month view, imported → `ImportedMonth`. `app-shell.tsx`: `/months/YYYY-MM` is `max-w-5xl` on the desktop.
    - `components/tally.tsx` restyled on U3's look (44 px rows, 36 with a pointer, hints as footnotes, tabular figures that don't wrap, separators between the groups; `CategoryList` rows with the category's icon); every `aria-label` and test id kept.
    - `data/month-review.ts` (`useMonthReview` moved out of `data/months.ts`, plus `retryBudget`), imported directly by the review rather than through `@/data` (see Deviations). `packages/core/src/month-review.ts` (`monthReview`, `reviewSentence`, their types and constants moved out of `month-close.ts`; tests unchanged but for the import). `packages/core/package.json` `"sideEffects": false`.
    - `lib/month-review.ts` (`monthShortName`, `monthName`, `ratioText` "2.1×", `shareText` "0.3 %", `budgetsLine`, `matchedLine`, `changeArrow`, `progressLine`) + `month-review.test.ts` (4 tests).
    - E2E: `helpers.ts` `unlockMonth(page, label, reason)` (⋯ → Unlock month → Reason → toast). `07`: after lock the review (headline, "Locked on", the notes, Tracking "Unaccounted ₹300", Details → "Unaccounted"); test 2's open month "Not closed yet" with **Close ‹LAST›**. `09`: unlock through `unlockMonth`; its phone test checks ⋯. `16`: `unlockMonth` twice; `asset-value` read under Details. `31` + 4 tests: the review of M3 (headline, notes, the four key figures, Why net worth changed, Budgets' empty state and its link, Travel first in Biggest changes with its link, the ₹18,000 trip first in Largest expenses, Tracking ₹450 and "matched without an adjustment", Details holding the tally and the card's row "Matches"); the largest expense opens over the review and Back returns; ⋯ Unlock → the open-month card ("Gaps ✓", the unlock reason) → **Close ‹M3›** → Lock → the review again; the review at 430 px (no sideways scroll, key figures two to a row).
    - Screens: `pages.ts` `month-review` (`/months/<M−2>`: M−3 is its opening, a ₹1,200 gap left unexplained), `month-review-details`, `month-open` (`/months/<M−4>`, half-done).
  - Session D (2026-12-23): the months list, the two follow-ups of Session C, docs.
    - `routes/months.tsx` `MonthsPage` on `groupMonths`: **Close ‹last month›** while it's open; the last 12 months' live months in a `GroupedList` (`Recent months`), each a `Row` with the month's name, "Combined with ‹month›" when combined, a status only when it needs one (`month-status`: **Ready to close**, whose row opens the checklist, or **Open**), the month-end net worth in whole units and its change "▲ ₹…" (the word for screen readers); each older year a folded `Disclosure` ("2025", "12 months · 1 open"); every imported month in one folded group ("2019 · imported", `months-imported`). The "Imported" and "Locked/Open" badges, lock icons and "Spent · unaccounted" lines are gone. `lib/months.ts` `groupSummary` (+1 test).
    - Follow-ups fixed: an open or imported month's page keeps the usual `max-w-3xl` column on the Mac (the review alone uses `max-w-5xl`; `MonthPage` narrows itself once the detail says which); the review's sentence no longer repeats itself when spending more than was earned drove the fall: "You spent ₹1,74,000 more than you earned. Net worth fell ₹1,62,000, mostly because of that." ("partly" under half; SPEC v0.46, core `reviewSentence`, +3 tests).
    - Touchpoints checked, no change needed: Home's prompt, More's line and ⌘K's "Close last month" open the checklist; `rememberPath` skips `/close`.
    - E2E: `09` test 1 opens the folded "2019 · imported" group (April has no status chip and shows its net worth; March "Combined with April 2019" → its page); its phone test opens the group and checks the fit. `07`: the locked `LAST` row has no status and shows its net worth. `31` + 2 tests: M3 **Ready to close** in the list opens the checklist; once locked its row opens the review with its net worth and no status.
    - Docs: DESIGN.md §1 (the two component folders), §4 (month close and the review in core, thresholds, `sideEffects`), §6 (the adjustment's reason), §7 (`/months`, `/months/:month`, `/months/:month/close` rewritten; the month data paragraph: mutation scope, invalidation, `useMonthReview`; `goBack()`'s order), §8 (U14 decisions), §9 (U14 tests), §15 (the checklist's flow and the two lock rules); README "Month close (Phase U14)" and the troubleshooting line (⋯ → Unlock month); IMPLEMENTATION_PLAN 11.7: Import statement goes into `BalanceRow` beside Matches.
- New dependencies: none.
- Deviations from this plan (and SPEC updates):
  - Session A: SPEC v0.45. `MonthHeadline.assetValue`/`marketGain` were already added by U11 (with `cashAssetEq`) and their list test exists, so no schema or API change there; `monthNetWorth` reads `cashAssetEq` (U11's rule, as reports) rather than adding the two again. The review's net-worth change and driver come from the report month's `bridge` (U13 put U11's `bridgeFromHeadlines` on every report month), so the review, Stats and Net worth agree; the tally is the fallback. `monthReview`'s budget input is a flat list of `{ categoryId, limit, spent }` (not `{ lines }`). Unusual categories with no spending in the 12 months before count as "new" (`ratioBp` null) instead of being left out; Unaccounted is left out of biggest changes and unusual (Tracking covers it). "Matched without an adjustment" also needs the actual to equal the expected (a gap left open isn't matched). The invalidation after a mutation also refreshes the other months' details (a snapshot moves the next month's opening). The headline sentence says "mostly from" when the driver is at least half of the change, else "led by".
  - Session B: no SPEC change (v0.45 already holds the checklist's rules). The Prices section's heading is **Prices** (was "Month-end prices"; 16 updated). Matches shows only while a row has its field: a matched or gapped row has **Change**, which brings the field (and Matches) back, so 07's phone test taps Change first. On the Mac the right column is progress, **Lock**, then the tally (the plan had the tally before Lock: Lock first keeps it in view on a 720 px window). Tablets keep Back (✕ is for phones only) and use the phone's sticky Lock bar. A locked month's checklist redirects to `/months/M` only after a fresh fetch (`useMonth(month, { fresh: true })` refetches on every mount): the restored IndexedDB cache could otherwise hold a just-unlocked month as locked and bounce the visit (found by 16). Screens close M−4 rather than M−1: U11/U13's screens rely on M−3…M−1 being locked, so the seed leaves M−4 half-done instead (Rewards Card now opens six months back, the holdings four months back, a trip on the card in M−4 paid in M−3; today's balances unchanged). 31's setup matches a balance 28 left ₹100 off in M−3, so its gap count is its own. Enter in a balance field moves to the next one still to enter (not in the plan).
  - Session C: no SPEC change (v0.45 holds the review's definitions). The bridge's parts open Net worth's month sheet (`/net-worth?month=M&part=`) rather than a sheet on the review (U11's drill lives there; no second copy). The Budgets card's over rows carry the amount over, not a `BudgetBar` (`monthReview` returns `{ categoryId, over }` only; limits can't be set for a past month, so no screen or E2E could show one). The open month's Details start open (they are its content); the unlock log sits in Details on live months (on imported months under the balances). The savings rate under Saved is left out when savings are negative ("−158 % of income" read badly). The Net worth tile shows the previous month's change ("Sep: +₹…") rather than a percentage of a change. **Main chunk:** the review first grew the main chunk by 11 kB (core's `monthReview` sat in `month-close.ts`, whose checklist helpers the main chunk uses, so the review and U11's bridge were bundled with it; and `@/data`'s barrel is in the main chunk). Fixed by moving the review to core's own `month-review.ts`, `useMonthReview` to `data/month-review.ts` imported directly (not re-exported from `@/data`), and declaring `@mm/core` free of import-time side effects (`"sideEffects": false`; no core module runs code at import, checked), which also lets the bundler drop unused core modules: the main chunk is now 1,029.60 kB, 14 kB under Session B's.
  - Session D: SPEC v0.46 (§6.4: the sentence's "mostly/partly because of that" when spending more than was earned drove a fall). The year groups' title is the year alone with "12 months" as the summary (the plan had "2025 · 12 months" in one line); the imported group's title is the span and "imported" with the count and open months as its summary. A locked month's change in the list needs the previous month-end stored, so in E2E (where M−4 isn't locked) it is covered by `lib/months.test.ts` rather than 31. **Close ‹last month›** shows only for a live last month (an imported one can't be closed with the checklist). No `BalanceRow` slot was added for Import statement: Phase 11 adds it next to Matches (noted in 11.7).
- Decided by the agent for the owner (2026-12-22, to review): the plan's decisions 1–17 (U14-plan §2) are taken as written; those built in Session A: (1) Lock in the checklist needs every gap resolved, the API's rule unchanged; (2) Record as unaccounted asks for a reason (UI-required, API-optional, 200 characters) kept in the note; (4)/(5) save per row on Enter/blur, one request for All remaining match, mutations serial per month with no refetch of the detail they returned; (6) credit cards as the outstanding amount; (10) "matched without an adjustment"; (11) the review's definitions and thresholds (1.5×, 1 % of spending, top 3, at least 3 months for an average); (12) neutral sentence templates. The UI decisions (3, 7–9, 13–17) are built in Sessions B–D.
  - Session B built decisions (3) Record value change for `other` accounts (one tap, no reason), (7) one page of sections with `?section=`, matched rows kept in place, fetched prices folded, (8) Find it over the checklist with `goBack()` preferring the page underneath to `returnTo`, (9) the Lock sheet with notes, (16) full screen on phones and two columns from 1024 px. Also: **All remaining match** has no Undo (snapshots can't be deleted; each row stays changeable), and a reason for Record as unaccounted is capped at 200 characters in the field.
  - Session C built decisions (13) Unlock in ⋯ More actions on locked months, live and imported (the form's banner keeps its button), (14) the open month's progress card with **Close ‹Month›**, the current month's "hasn’t ended: draft figures", imported months with the sheet's figures first and no review, (17) the Budgets card's empty state with **Set limits ›**, and the review's side of (11)/(12) (neutral ▲/▼ with words, whole units, the sentence's templates).
  - Session D built decision (15) the months list: rows for the last 12 months' live months with a chip only for **Ready to close** (straight to the checklist) or **Open**, the month-end net worth and its change, older years and every imported month in folded groups. All 17 decisions of U14-plan §2 are now built.
- Known issues / follow-ups:
  - Session A: measure `PUT /api/months/:month/snapshots` CPU with `wrangler tail` after deploy (each per-row save recomputes the live tally; Phase 14 Worker CPU). Limits can't be set for a past month, so the review's Budgets card can only be seen empty in E2E and screens (core tests cover within/over).
  - Session B: every visit to the checklist fetches the live tally again (`fresh`), on top of one per saved row; part of the same Worker-CPU check. Section headings are `text-headline`, which reads small beside the 34 px title on a phone: U16's consistency pass may want a larger section style. The full-page phone screenshots show the sticky Lock bar mid-image (expected: fixed bars sit where the first screen ended).
  - Session C: a review costs five requests on its first visit (the month, the 13-month report, limits, spending and the month's transactions), cached afterwards; part of the Worker-CPU check (`GET /api/reports`). The open and imported months' single column sits in the Mac's `max-w-5xl` width (wide tables; U16 may narrow them). The headline repeats Saved's point when spending drove the fall ("You spent ₹1,74,000 more than you earned. Net worth fell ₹1,62,000, mostly from spending more than was earned."): core's fixed templates; U16 may shorten the second clause when the driver is `spentMore`.
  - Session D: the screens seed has no imported or older-year months, so the folded groups are seen only in E2E (09), not in `pnpm screens`. In the seed five months (M−8…M−4) read **Ready to close** in a row, each with the solid primary chip; with a real close every month there is at most one, but U16 may want a quieter chip if it reads loud. The list's net worth of an imported month is the sheet's stored CashAsset Eq.
  - 🙋 Owner: approve the deploy; close December with the checklist early in January; run 🧪.
- Checks (Session A): `pnpm format:check`, `typecheck`, `lint` clean; `pnpm test`: core 571, parsers 88, API 250, web 287, import 24, sms-sweep 27 (all pass); `pnpm build` main chunk 1,042.38 kB (gzip 329.97 kB; was 1,042.12); `pnpm test:e2e` 197 passed (full suite; no E2E change in Session A).
- Checks (Session B): `pnpm format:check`, `typecheck`, `lint` clean; `pnpm test`: core 571, parsers 88, API 250, web 289 (+2), import 24, sms-sweep 27 (all pass); `pnpm build` main chunk 1,043.98 kB (gzip 330.62 kB; was 1,042.38: `LargeTitleHeader`'s ✕, `TabBar`, the shell and `useMonth`'s `fresh`), the checklist's own chunk `month-close` 23.92 kB; `pnpm test:e2e` 206 passed (full suite; 9 new in `31-month-close`); `pnpm screens` 523 passed, axe clean, the month-close PNGs reviewed at phone 430 × 932, tablet and desktop 1440 × 900, light and dark.
- Checks (Session C): `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test`: core 571, parsers 88, API 250, web 293 (+4), import 24, sms-sweep 27 (all pass); `pnpm build` main chunk 1,029.60 kB (gzip 325.95 kB; was 1,043.98: see Deviations), the month page's chunk `months` 26.16 kB, `month-close` 22.24 kB, `@mm/parsers` and Recharts not in the main chunk; `pnpm test:e2e` 210 passed (full suite; 4 new in `31-month-close`; one earlier run had a `25-add-edit` failure while files were being edited under the dev server, not seen again); `pnpm screens -g month` 73 passed, axe clean; `month-review`, `month-review-details` and `month-open` looked at on the phone 430 × 932 and desktop 1440 × 900, light and dark (fixed from them: the sentence's size on phones, cards of uneven height stretched on the Mac, a negative savings rate, truncated expense lines).
- Checks (Session D): `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test`: core 574 (+3), parsers 88, API 250, web 294 (+1), import 24, sms-sweep 27 (all pass); `pnpm build` main chunk 1,029.60 kB (gzip 325.96 kB; unchanged: the months list is in the lazy `months` chunk); `pnpm test:e2e` 212 passed (full suite; a first run failed only on 09's phone test, whose new locator matched March's "Combined with April 2019" too, fixed; 2 new in `31-month-close`); `pnpm screens -g month` 73 passed, axe clean; `months`, `month-open`, `month-review` looked at on the phone 430 × 932 and desktop 1440 × 900, light and dark (the list's rows, the open month back in the 3xl column on the Mac, the review's sentence).
- Notes for the next phase:
  - Session B: `closeProgress(detail)` drives the progress bar and Lock (`remainingText` under the button); `sectionFromParams(params)` maps `?section=` and the old `?step=`; balance rows use `actualFromInput`/`inputFromActual`/`shownBalance`/`differenceText` (cards: "Expected outstanding", input "Outstanding"); Find it is `findItHref(month, accountId)` (change `transaction-form.tsx` `goBack()` to prefer `overPage` over `returnTo`); Record as unaccounted calls `useRecordGap(month).mutateAsync({ accountId, reason })`; the prices' "market gain so far" is `marketGainWithPrices(detail.tally, detail.holdings, drafts, base)`; `isFullScreen(pathname)` for the tab bar and the shell. All month mutations are already serial per month.
  - Session C (from B): the checklist ends on `/months/M` after Lock (`navigate` replace), so the review is what 07's and 31's lock land on; 31 leaves **M−3 locked** with a ₹1,500 Food spend added by Find it, a ₹450 Unaccounted on "Close test card" with the note "…: Lounge snacks", a ₹18,000 Travel and ₹3,500 Groceries on the card and ₹12,000 Rent on "Close test bank" (append the review tests there). 07's after-lock checks ("Locked on", "Test close", "Unaccounted") still run against today's month page; 16 and 07 test 2 still use the month page's **Unlock month** button. The screens seed leaves M−4 open and half-done (for `month-open` use `/months/<M−4>`, or M−1 if it's re-seeded open); M−3…M−1 stay locked (M−2 with a ₹1,200 gap on Everyday Savings, no adjustment). `LargeTitleHeader` now takes `dismiss`.
  - Session C: `useMonthReview(month, { enabled: detail.kind === 'full' && detail.status === 'locked' })` → `review` (`figures`, `headline` for `reviewSentence(headline, wholeMoney)`, `bridge` for U11's `NetWorthBridgeView`, `budgets` (null → "No limits were set"), `changes`, `unusual`, `tracking`); `budgetError` lets the Budgets card fail alone.
  - Session C (for D): the month page is done (review, open month, imported month, ⋯ Unlock); `unlockMonth` is the E2E helper. 31 leaves **M−3 locked** (re-locked by its unlock test). 09's list checks ("Imported"/"Locked" badges, `month-imported`) and 07's `/months` "Locked" check still run against today's list. DESIGN.md §4 should name core's `month-review.ts` and the `sideEffects` flag; §7 the `components/month-review/` files and `data/month-review.ts` (imported directly, not via `@/data`).
  - Session D: `groupMonths(useMonths().data, todayLocal())` → `recent`, `years`, `imported` (label, open count); rows carry `netWorth`, `change`, `status` (`ready` links to the checklist).
  - For U15/U16: U14 is complete (🔍). Month-close pages are lazy (`months`, `month-close` chunks). E2E finds list rows by their month name and `month-status`; the imported group by `months-imported` / "2019 · imported". U16's consistency pass: section headings in the checklist (`text-headline`), the Ready to close chip's weight, the review's two-column cards. The Worker-CPU follow-ups above (`PUT …/snapshots`, `GET /api/reports` for the review) belong with Phase 14's measurement.
- Owner verified on:

---

## Phase U7b: Add: may already be recorded

**Status:** 🔍 · **Size:** S · **Depends on:** U7, U14 (built after it, in its own session) · **Decisions:** SPEC v0.47 (owner, 2026-12-23)

### In plain words
When you add a transaction by hand that is already in the ledger, for example one you confirmed from the Inbox earlier, the Add form points it out above the save button: "May already be recorded: Swiggy · ₹450 · 21 Dec". Tap it to open that transaction; or save anyway, since two purchases of the same amount on the same day are common. Nothing is ever blocked.

### 🙋 Your actions
- **After:** approve the deploy; run 🧪.

### Context
- Deduplication has three layers (SPEC §6.7): raw text within 24 hours (server), grouping of pending messages (`packages/parsers/src/group.ts`, twins and re-sent alerts), and the Inbox's **Possible duplicate · Merge** against the ledger: `mergeCandidates` (`packages/parsers/src/items.ts`). The last one runs only in the Inbox, so a transaction already in the ledger can be typed again in Add without a word. A bank that only sends push notifications (Mashreq) makes manual entry and capture overlap more.
- `mergeCandidates(item, transactions)`: the same reference number (6+ characters), else the same amount, the same account on either side and a date within ±2 days. The Inbox feeds it `useTransactions({ from: date−2, to: date+2, limit: 1000 })` (`routes/inbox.tsx`).
- The Add form: `components/transaction-form/use-transaction-form.ts` (`submit`, `evaluateAmount`, `existing`, `inbox`) and `transaction-form.tsx` (the footer with the save button; the locked-month footnote is the style to follow). Leaving with unsaved input already asks "Discard changes?" (`routes/transaction-form.tsx`).

### Design
```
            [ Food ] [ Transport ] …
May already be recorded: Swiggy · ₹450 · 21 Dec  (and 1 more)
[            Add expense            ]
```
- Add only: not on Edit (it would match itself), not when opened from the Inbox (it has Merge).
- Checked once an amount parses and an account and date are set; updates as they change, and again after ⌘Enter (save and add another).
- The match names the merchant, else the category (a transfer: its two accounts), the amount with its currency, and the date. With several, the closest date first, then "and N more".

### Scope
**In:** a pure `possibleDuplicates` in core shared by Add and the Inbox; the line on Add; tests; docs.
**Out:** matching other pending Inbox items from Add (the Inbox flags those once one is confirmed); a reference field on the form; any change to the Inbox's behaviour.

### 🤖 Agent checklist
- [x] U7b.1 Core: `packages/core/src/duplicates.ts` → `possibleDuplicates(draft: { date, amount, accountId, counterAccountId, refNo? }, transactions)`, the body of `mergeCandidates` moved unchanged; exported from `index.ts`; `mergeCandidates` calls it. Tests: reference match; amount and account within 2 days; 3 days off excluded; the counter-account side; a null amount and another account give none.
- [x] U7b.2 Form hook: on Add without `inbox`, `useTransactions({ from: date−2, to: date+2, limit: 1000 })` from `@/data` (R18), enabled once an account and date are set; `duplicates` derived with the parsed amount, sorted by distance in days; exposed on the hook.
- [x] U7b.3 Form UI: the line above the save button (`text-footnote text-muted-foreground`, `data-testid="maybe-duplicate"`), the match a link to `/transactions/:id`; whole line within the footer at 375 px.
- [x] U7b.4 E2E in `25-add-edit.spec.ts`: shown for the same amount and account a day apart, and Save still adds; not shown for another amount, another account, 3 days apart, or on Edit; the link opens the match after "Discard changes?". Specs 18 and 26 still pass unchanged.
- [x] U7b.5 `pnpm screens` (phone and Mac, Add with the line); DESIGN.md (the Add form, deduplication); completion record; status 🔍.

### 🧪 How you verify
1. Add an expense of ₹450 on an account; open Add again with ₹450 on the same account for yesterday → the line names the first one.
2. Tap it → "Discard changes?" → the existing transaction opens.
3. Add again and save anyway → both are in the list.
4. Change the amount or account, or the date to 3 days away → the line goes.
5. Edit a transaction, and confirm a message from the Inbox → no line.

### Completion record
- Built in one session (2026-12-23).
- Completed on: 2026-12-23
- What was built (key files):
  - Core: `packages/core/src/duplicates.ts` (new, exported from `index.ts`): `possibleDuplicates(draft: { date, amount, accountId, counterAccountId, refNo? }, transactions)`, the body of `mergeCandidates` moved unchanged (the same reference of 6+ characters, else the same amount, the same account on either side and a date within ±2 days, in the order given); `DUPLICATE_WINDOW_DAYS` (2), `duplicateWindow(date)` → `{ from, to }`, `closestFirst(date, matches)` (by distance in days, stable). `packages/parsers/src/items.ts` `mergeCandidates(item, transactions)` now returns `possibleDuplicates(item.draft, transactions)`; its signature and `MergeCandidate` are unchanged, and `routes/inbox.tsx` is untouched.
  - Form hook (`components/transaction-form/use-transaction-form.ts`): on Add without `inbox`, once an account and a valid date are set, `useTransactions({ from: date−2, to: date+2, limit: 1000 }, { enabled })` from `@/data` (R18); `duplicates` = `closestFirst(date, possibleDuplicates({ date, amount: the parsed amount, accountId, counterAccountId: a transfer's To }, …))`, empty until the amount parses; exposed on the hook.
  - Form UI (`transaction-form.tsx`): `MaybeDuplicate`, right above the save button (`data-testid="maybe-duplicate"`, `role="status"`, `text-footnote text-muted-foreground`): "May already be recorded: ‹match› (and N more)"; the match is a `Link` to `/transactions/:id` (replace, as Record refund does the other way), and while the form is dirty a click asks **Discard changes?** first (its own `Confirm`: the route's blocker only sees Back). `lib/transaction-form.ts` `duplicateText(t, { accounts, categories }, money)`: the merchant, else the category path (a transfer: "From → To"; a trade: its type), the amount with its currency, the day (`dayLabel`).
  - Tests: core `duplicates.test.ts` (7: reference match, amount and account within 2 days, 3 days off excluded, the counter-account side both ways, a null amount and another account or amount give none, the window over a month end, the order); web `transaction-form.test.ts` (+2, `duplicateText`); parsers' `mergeCandidates` test unchanged and passing. E2E `25-add-edit.spec.ts` (+2): the line for the same amount and account on the same day and a day apart, gone 3 days apart, for another amount and another account, Save still adds (two in the ledger), "(and 1 more)", the match opening after **Discard changes?** (Keep editing keeps the amount), none on Edit though the other one matches; on a phone at 375 px the line fits and sits above the save button. Specs 18 and 26 unchanged.
  - Screens: `add-maybe-duplicate` in `e2e/screens/pages.ts` (Fresh Mart's ₹4,820.50 on the Rewards Card typed again for the 3rd).
  - Docs: DESIGN.md §1 (core `duplicates.ts`, parsers' `mergeCandidates`), §7 the Add form's "May already be recorded" and `duplicateText`, §8 a decision row, §9 the E2E row, §22 Merge's rule shared with Add; README's Add section.
- New dependencies: none.
- Deviations from this plan (and SPEC updates):
  - No SPEC change (v0.47 already says it). The plan put the sorting in the hook; it is core's `closestFirst`, with `duplicateWindow` for the fetch, both pure and tested. Among matches equally far, the API's order (newest first) is kept.
  - The day reads as the app's day headings (`dayLabel`: "Today", "Yesterday", "Mon 21 Dec") rather than the design's "21 Dec"; the amount follows U1 ("₹450", "₹4,820.50").
  - On touch the line sits between the keypad and the save button (directly above Save, as designed).
  - A foreign spend is checked with its account amount (the estimate until the actual charge is typed); trades are checked by the same rule (named by their type).
- Decided by the agent for the owner (2026-12-23, to review): the day as "Today / Yesterday / Mon 21 Dec" (one date style across the app); `role="status"` on the line so a screen reader hears it appear; the match opens with `replace` (Back from it goes to the page under Add, not to the discarded Add).
- Known issues / follow-ups:
  - An Add opened with a prefilled amount (from the URL) and not yet changed isn't dirty, so the link opens the match without asking (nothing typed is lost).
  - As in the Inbox, a match through the other account of a cross-currency transfer compares amounts in different currencies (the rule is unchanged, by design of this phase).
  - Pending Inbox items aren't matched from Add (out of scope: the Inbox flags them once one is confirmed).
  - 🙋 Owner: approve the deploy (no migration); run 🧪.
- Checks: `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test`: core 599 (+7), parsers 88, API 258, web 297 (+2), import 24, sms-sweep 27 (all pass); `pnpm build` main chunk 1,033.52 kB (gzip 327.30 kB; was 1,031.17: the line, `duplicateText` and core's `duplicates.ts`), `@mm/parsers` still lazy; `pnpm test:e2e` 214 passed (full suite; +2 in `25-add-edit`, 18 and 26 unchanged); `pnpm screens -g add` 67 passed, axe clean; `add-maybe-duplicate` looked at on the phone 430 × 932 (light, dark) and desktop 1440 × 900 (dark): one line above the button, the match in the link colour.
- Notes for the next phase:
  - U15 Session B/C and U16: the line's test id is `maybe-duplicate`; `possibleDuplicates`/`closestFirst`/`duplicateWindow` are in core for any other screen that records by hand. Specs that add two equal amounts on one account within 2 days now see the line above Save (no existing spec's locators were affected).
- Owner verified on:

---

## Phase U8b: Inbox: Confirm saves the open form, and asks about duplicates

**Status:** 🔍 · **Size:** S · **Depends on:** U8, U7b (built after U16) · **Decisions:** SPEC v0.62 (owner, 2026-12-24)

### In plain words
Two fixes from using the Inbox. On the Mac, Confirm on an item's card now saves what the form on the right shows, so a category changed there is no longer lost. And confirming something that may already be in the ledger stops and asks: a dialog shows the message and the transaction already recorded, with **Merge**, **Add anyway** and **Cancel**. The form also shows a clear warning before you get that far.

### 🙋 Your actions
- **After:** approve the deploy; run 🧪.

### Context
- `routes/inbox.tsx` `confirmRow` sent the item's draft with the card's picks, never the pane's form. A pick on the card also remounted the pane (its key holds the picks), dropping what was typed there.
- `mergeCandidates` matched the item's own draft, against a list up to 30 seconds old, and only fed a chip and a Merge button.

### Scope
**In:** the card's Confirm submits the open form; its changes survive every action on other items; the warning in the form; the dialog on Confirm (card, form, Enter; Mac and phone); a fresh list before deciding; Confirm all ready checked again; tests; docs.
**Out:** manual Add's line (U7b, unchanged); the matching rule itself; duplicates between two waiting Inbox items; statement import.

### 🤖 Agent checklist
- [x] U8b.1 Core and data: `duplicateWindow` over several dates; `useFindDuplicates` in `data/transactions.ts` (the server's list within 4 s, else the device's copy with its waiting entries). Unit tests.
- [x] U8b.2 The form: matches on the values about to be saved, the highlighted warning, the question on Confirm, Cancel keeps the changes.
- [x] U8b.3 The list: the open item's Confirm submits the pane's form; "Edited in the form"; no quick fix while edited; the selection stays while other items go; the question for a card.
- [x] U8b.4 Confirm all ready: leaves out possible duplicates (test) and the edited item; checks again before saving.
- [x] U8b.5 E2E: the category changed in the pane then Confirm on the card; the dialog from the card, the form and Enter; Merge, Add anyway, Cancel; the phone; offline.
- [x] U8b.6 DESIGN.md, README.md, completion record; status 🔍.

### 🧪 How you verify
1. On the Mac, open an Inbox item, change its category on the right, press Confirm on its card → the transaction has the new category.
2. Change a category on the right, then Confirm another item's card → the change on the right is still there.
3. Add ₹450 on a card by hand, then receive or paste a message for the same spend → its form shows **May already be recorded** with that transaction.
4. Press Confirm (card, form, then Enter) → the dialog. Cancel → still in the Inbox with your changes. Merge → no second transaction. Add anyway (on another one) → both are in the list.
5. The same on the iPhone.

### Completion record
- Completed on: 2026-12-24 (one session); deployed 2026-12-24 (commit `67d4fb2`, no migration)
- What was built (key files):
  - Core and data: `duplicateWindow(...dates)`; `data/transactions.ts` `currentTransactions` and `useFindDuplicates`; `data/offline.ts` `heldRange` (the newest cached answer that holds the dates in full).
  - The form: `draftFromForm`, `duplicateDetail`, `typeAndAccounts` (`lib/transaction-form.ts`); `InboxDuplicate` in `transaction-form.tsx`; the check, the question and one submit at a time in `use-transaction-form.ts`. `InboxFormState.inbox.candidates` is gone: the form finds its own matches.
  - The question: `MergeSheet` with `onAddAnyway`. Each match now also shows its date, type and accounts, in the Merge sheet too.
  - The list (`routes/inbox.tsx`, `inbox-item-card.tsx`, `status-chips.tsx`): the open item's Confirm submits the pane's form, **Edited in the form**, the pinned selection, the question for a card, the batch checked again.
  - Found on the way and fixed: after Merge in the pane, the next row didn't get the keyboard focus; an action that ended after another item was opened could move the selection and drop its changes.
  - Tests: `41-inbox-confirm.spec.ts` (11, group `lists`); unit tests in core, parsers and web; screens `inbox-duplicate` and `inbox-duplicate-form`.
- New dependencies: none. No migration, no API change.
- Checks: `pnpm typecheck`, `lint`, `format:check`, `test` (core 800, parsers 407, API 346, web 459, import 26, sms-sweep 27) and `build` pass (main chunk 322.08 kB gzip of 326); E2E, all four groups: basics 62, months 53, pages 94, lists 104 passed.
- Decided by the agent for the owner (to review): SPEC §15, the v0.62 rows marked so.
- Known issues / follow-ups:
  - Each Confirm makes one more request first, up to 4 seconds on a weak signal (the button says Checking…).
  - Two waiting items for the same payment that weren't grouped are not compared with each other, only with the ledger; the second asks once the first is confirmed.
  - If the Inbox's own refresh fails with an error while online, the page shows the error in place of the list and the open form, and its changes are lost (since U8; not changed here).
- Owner verified on:

---

## Phase U15: Categories, Settings, Backup & export, System status

**Status:** 🔍 · **Size:** M · **Depends on:** U4 (with U3's icons, U5's limits and U6's spending endpoint) · **Feedback:** FB14 · **Research:** [05 §6](docs/ux/research/05-stats-close-setup.md#6-setup-pages), [02 §5](docs/ux/research/02-add-inbox-dataset.md#5-category-taxonomy) · **Decisions:** D4, D5, D11 · **Parallel-safe with:** U12, U13

### In plain words
The setup pages become proper settings screens: grouped lists with icons, short descriptions and a chevron, like the iPhone's Settings. Categories shows the tree with each category's icon and colour, this month's spending and its limit, and can be reordered (handles, or move up and down). Settings groups Appearance (theme, number format), Money, Inbox and Data. Backup & export says when a backup was last downloaded and what each export holds. System status puts any problem first, gives each job a state in words (OK, Late, Failed, No runs yet), and shows when bank messages last arrived from each channel.

### 🙋 Your actions
- **After:** approve the deploy; run 🧪.

### Context
- `routes/categories.tsx` (355 lines): add, rename, archive (system categories can't be changed); Expense and Income; archived ones collapsed. `CategoryUpdateSchema` already accepts `sortOrder`, but no screen sets it; a category's parent can't be changed (that would rewrite history).
- `routes/settings.tsx`: Number format (U1), Theme (U3), the base-currency note.
- `routes/backup.tsx`: **Download backup** (built in the browser from `GET /api/export/:table`), **Export all transactions (CSV)**, **Message dataset** (U2).
- `routes/system-status.tsx`: the jobs `fx-rates`, `stock-prices`, `mf-navs` (`JOB_NAMES`, `job_runs`; `GET /api/jobs`, `POST /api/jobs/:job/run`) and recent runs.
- Messages arrive by `paste`, `shortcut` (iPhone) or `mac` (the sweep) (`raw_messages.channel`).

### Research and decisions
- Grouped lists with chevrons; reordering in an edit mode, with move up/down besides drag; archive rather than delete (05 §6).
- Backup: the time and age of the last backup, what each export includes and leaves out, how to restore (05 §6).
- Status: problems first; a word and an icon with every state; "No runs yet" isn't green (05 §6).
- Categories: "Other" is the parent itself (D4); the same sub-category name under several parents, shown with its parent (D5) (02 §5).

### Design
- **Categories:** `[Expense | Income]`; each top-level category with its sub-categories indented; a row: icon tile, name, "₹8,200 this month · limit ₹10,000". Tap → a sheet: name, icon, colour, limit (opens U5's editor), Archive. **Edit** → reorder mode with handles and ↑/↓ (writes `sort_order`). Adding a sub-category suggests names used under other parents ("Fuel is also under Transport"). Archived (n), collapsed.
- **Settings:** *Appearance*: Theme (System · Light · Dark), Number format (with examples). *Money*: the base currency (INR) and one line on how amounts are converted. *Inbox*: how messages arrive (iPhone Shortcut, Mac sweep), linking to their guides. *Data*: Backup & export ›, System status ›. *About*: the app's version and build date.
- **Backup & export:** a status card ("Last backup downloaded 3 days ago, 21 Dec 13:05"; amber after 30 days); rows **Download backup** (every table, JSON), **Transactions (CSV)** (the columns, a date range), **Message dataset** (U2), each with a line on what it holds and what it leaves out; **How to restore** (the README's steps).
- **System status:** one overall line ("All good" or "1 problem"); problems first; each job: a pill with an icon and a word (OK · Late · Failed · No runs yet), its last run (relative and exact), how often it should run, its last error, **Run now**; **Capture**: the last message received per channel ("iPhone Shortcut: today 13:05 · Mac sweep: 18 Dec · Paste: 2 Dec"); recent runs collapsed.

### Scope
**In:** the four pages on both layouts; reordering; the last-backup time; job states; the capture line.
**Out:** merging categories (§8); changing a category's parent; a scheduled server backup; settings beyond theme and number format.

### 🤖 Agent checklist
- [x] U15.1 Categories: the tree with icons and figures (U6's `/api/spending`, U5's limits), the edit sheet, reorder mode with ↑/↓, the name suggestions, the archived group; tests.
- [x] U15.2 Settings, grouped as above.
- [x] U15.3 Backup & export: a `lastBackupAt` setting written after a successful download (a new settings key: SPEC first, R4); the status card; rows with contents and exclusions; restore steps.
- [x] U15.4 System status: job states from the expected period plus a grace time (`jobState(job, now)` in core, tested for OK, Late, Failed, No runs yet); the capture line (`GET /api/jobs` gains the latest `received_at` per channel, one SQL `MAX … GROUP BY`).
- [x] U15.5 Tests: `03-categories-settings`; new E2E: reorder with ↑/↓ (Add and Home follow the order), the last-backup line after a download, a job shown as Late.
- [x] U15.6 Screenshots reviewed; DESIGN.md §7, §13, §14; completion record; 🙋 deploy with approval. *(Session C; DESIGN.md §3, §6, §7, §9, §13, §14, §24 and README updated. 🙋 Deploy of Session C: left open for the owner.)*

### 🧪 How you verify
1. Categories: icons, colours and this month's figures; **Edit** → move Groceries up (Food is already first) → Add's categories follow the new order; Home follows it among rows that are otherwise equal (it stays ordered by status and amount).
2. Settings: Appearance holds Theme and Number format; Data opens Backup & export and System status.
3. Backup & export → **Download backup** → the card reads "Last backup downloaded just now".
4. System status: each job's state in words; the Capture line shows when the last SMS arrived on each channel.

### Completion record
- Built in three sessions (plan of 2026-12-22): **Session A** data and rules (SPEC, core, API, hooks; no visible change but the backup time being recorded); **Session B** the Categories page; **Session C** Settings, Backup & export, System status, docs and 🔍.
- Completed on: 2026-12-23
- What was built (key files):
  - Session A (2026-12-23):
    - SPEC v0.48: §6.2 categories' order (Edit mode, ↑/↓ and drag, saved on Done, system last, a restored one at the end, Home and Budgets use it among equal rows), "Other" reserved as a sub-category name, name suggestions, the Categories page; §6.10 the last backup on any device (`lastBackupAt`, Overdue after 30 days, the Mac's backups not counted) and what each export holds; §7.6 job states and the Capture line; §6.12 Settings groups; four decision-log rows, changelog.
    - Core: `jobs.ts` (new): `JOB_EXPECTED` (`fx-rates` 24 h + 6 h grace, the price jobs on demand), `JOB_STUCK_MS` (15 min), `jobState(job, now)` → `{ state: ok | late | failed | never | running, stuck, dueAt }`, `JOB_STATE_LABEL`, `JOB_STATE_RANK`, `jobsOverview(jobs, now)` → `{ problems, line, ordered }` (each with its `status`). `backup.ts`: `BACKUP_STALE_DAYS`, `backupFreshness(lastBackupAt, now)` → `never | fresh | stale`. `category-names.ts` (new): `subCategoryNameHints(all, parentId, text, limit = 4)` → `{ matches: { name, parentId, parentName }[], exact: { parentId, parentName }[] }`. `spending.ts`: `categoryMonthAmounts(byCategory, categories)` (top level rolled up, rows without a known category under Uncategorized; a sub-category its own amount). `validate.ts`: `assertNotReservedName`, `validateCategoryCreate` checks a sub-category's `name`, `validateCategoryUpdate(category, update, parent?)`, `validateCategoryOrder(ids, siblings)`. `schemas.ts`: `CategoryOrderSchema` (+ `CATEGORY_ORDER_MAX` 90, kind required at the top level), `Settings.lastBackupAt` (default null), `SettingsUpdateSchema.lastBackupAt` (ISO with offset, stored as UTC), `CaptureChannel`, `JobsResponse.capture`.
    - API: `PUT /api/categories/order` (`{ parentId, kind?, ids }`; exact set of active non-system siblings else 409 "The categories changed. Reload and try again"; one `db.batch`; answers with every category); unarchive puts the category at the end of its active siblings; create and rename refuse a sub-category named Other. `GET /api/jobs` gains `capture` (one `MAX(received_at) … GROUP BY channel` over stored, not deleted, messages; shortcut, mac, paste, null for none). `PATCH /api/settings` takes `lastBackupAt`. The seed skips null defaults (no `lastBackupAt` row until the first download).
    - Web (data and helpers): `data/categories.ts` `useReorderCategories()` (sets the categories cache from the answer, refetches on error); `data/settings.ts` `useRecordBackup()` (cache written in the mutation's options); `lib/download.ts` `saveFile` → `Promise<boolean>` (false only for a cancelled iOS share sheet); `lib/backup.ts` `downloadBackup` → `{ tables, rows, saved }`; `lib/use-download-backup.ts` (new) `useDownloadBackup()` records the time after a saved file (a failure to record only warns), used by ⌘K's **Download backup** and the current Backup & export page (no "Backup saved" toast after a cancelled share sheet); `lib/more.ts` `jobsSummary(jobs, now)` on `jobsOverview` ("Exchange rates is late", "Fund NAVs failed", "… didn’t finish", "N problems", "A job is running", "All good", "No runs yet"); `routes/more.tsx` passes the ticking `now`.
    - Tests: core `jobs.test.ts` (8), `backup.test.ts` (2), `category-names.test.ts` (4), `spending.test.ts` (+1), `validate.test.ts` (+3); API `jobs.test.ts` (2), `categories.test.ts` (+5), `summary.test.ts` (+1); web `more.test.ts` (rewritten, 3).
  - Session B (2026-12-23): the Categories page.
    - `routes/categories.tsx` rewritten (U15.1): `LargeTitleHeader` with **Edit** and **Add** (Edit mode: **Cancel** and **Done**); `SegmentedControl` "Kind" Expense · Income (`?kind=income` kept; hidden in Edit mode, where one line says what the order is used for); figures from `useBudget(currentMonth())` and core `categoryMonthAmounts` (income: none); Esc leaves Edit mode; a polite live region says "‹Name› moved to position n of m".
    - `components/categories/` (new): `category-tree.tsx` (`CategoryTree`: one `GroupedList` of every top-level category with its sub-categories indented at 24 px, a row = icon, name, "₹8,200 this month · limit ₹10,000" and "₹600 over" trailing in `text-over`; the system categories in their own group "System" with a footer; `ArchivedCategories`: `Disclosure` "Archived (n)", a sub-category's row says "In ‹parent›"); `category-sheet.tsx` (`CategorySheet`, a side panel on the desktop: **Monthly limit** row "₹10,000 from Dec" / "No limit" for a category that can have one, which closes the sheet and opens U5's `BudgetLimitSheet` for this month; Name, `CategoryStylePicker`, **Save**, **Add sub-category**, **Archive** with its Confirm, **Restore from archive**); `add-category-sheet.tsx` (`AddCategorySheet`: title "Add sub-category to ‹parent›" or "Add expense category", Name with the name-hint chips "Fuel · Transport" (tap fills the name) and the line "Fuel is also under Transport. They stay separate; pickers show each with its parent.", **Inside**, style picker, **Add category**; the API's "Other" error shows under Name); `reorder-list.tsx` (`ReorderList`: per row **↑** "Move ‹name› up", **↓** "Move ‹name› down" (44 px with touch, disabled at the ends, focus kept on the moved row) and a grip to drag; a top-level category moves with its sub-categories; system categories listed last without controls).
    - `lib/reorder.ts` (new, pure: `moveTo`, `moveBy`, `moveInDraft`, `groupOf`, `changedGroups`, `movedMessage`); `lib/use-drag-reorder.ts` (new: pointer events on the handle, the target index from the siblings' midpoints, followed on the window so React moving the row's element doesn't end the drag, scrolls near the window's edges; no dependency); `lib/categories-page.ts` (new: `categoryDetail`, `orderDraftOf`, `limitValueText`, `alsoUnderText`). **Done** saves one `PUT /api/categories/order` per changed group (top level with its kind), then "Order saved"; a 409 shows its message and leaves Edit mode (the hook refetched the categories); nothing changed → just leaves.
    - Tests: web `reorder.test.ts` (8), `categories-page.test.ts` (7); E2E `32-setup-pages.spec.ts` (new, categories part, 4 tests: reorder with ↑/↓ and Add's picker and Home follow, then the starter order restored; Cancel discards a move by ↑/↓ and by a mouse drag; this month's figures and the limit from the sheet (side panel), Back closes the limit editor, income without figures; name suggestions, Food › Fuel added then archived, "Other" refused). `03` and `21` unchanged and green. Screens: `categories-income`, `categories-edit`, `category-sheet`, `category-add-hint` added to `e2e/screens/pages.ts` (the seed already sets a limit on Food).
  - Session C (2026-12-23): Settings, Backup & export, System status, More's lines; docs.
    - App info: `vite.config.ts` `define` gives `__APP_VERSION__` (the git short commit, `git rev-parse --short HEAD` read-only, "dev" on failure) and `__BUILD_DATE__`; declared in `src/globals.d.ts`; `lib/app-info.ts` (new) exports `APP_VERSION`, `BUILD_DATE` (guarded with `typeof`, so Vitest works) and `GUIDES_URL`.
    - `routes/settings.tsx` rewritten (U15.2) as `GroupedList`s: **Appearance** (Theme's `SegmentedControl` in a row with "Applies to this device only."; Number format as two radio rows in the radiogroup "Number format", "Indian ₹12,34,567.89" / "International ₹1,234,567.89", a check on the chosen one); **Money** (Base currency INR and how other currencies are converted); **Inbox** (iPhone Shortcut and Mac sweep linking to their guides on GitHub in a new tab, Paste messages ›); **Data** (Backup & export with the backup's age, amber when overdue; System status with `jobsSummary`); **About** (MoneyManager, Version = commit, Built).
    - `routes/backup.tsx` rewritten (U15.3): the status card (`backup-status`, `data-freshness`; "Last backup downloaded just now" and the exact time; none or > 30 days: amber, an **Overdue** pill; the footnote that the Mac's backups aren't counted; neutral while the settings load); **Export** rows with an icon, the title and **Save** (`Save: ‹title›`) on one line and what the file holds and leaves out under it at full width: Download backup, **Transactions (CSV)** (was "Export all transactions (CSV)"; the range "May 2026 – Dec 2026" from `useReport({})`), Monthly summaries (CSV), Message dataset; **How to restore** (`Disclosure`, the README's commands in a wrapping `<pre>`).
    - `routes/system-status.tsx` rewritten (U15.4): the overall line (`jobs-overview`, icon + words), **Jobs** problems first (`jobsOverview(…).ordered`), each `Card` region "‹Label› job" with a state pill (`job-state`: icon + OK · Late · Failed · Running · No runs yet), "How often: …" or the on-demand line (`scheduleText`), "Expected by …" when Late, "Didn’t finish: started …" when stuck, the `last-run` block (Succeeded/Failed, relative and exact, message, last success after a failure), **Run now**; **Capture** (iPhone Shortcut, Mac sweep, Paste: the newest message's time or "Never"); **Recent runs (n)** collapsed. A 60 s clock (`useNow`, now exported from `data/sync-status.ts`) recomputes the states. Desktop: `max-w-5xl` (`app-shell.tsx`) and two columns from `lg` (jobs | Capture and recent runs).
    - `routes/more.tsx`: Backup & export's detail is the backup's age ("Last backup 3 days ago", amber "No backup yet" / "Overdue: last backup 40 days ago"); Categories' and Settings' details reworded. `lib/setup-pages.ts` (new, pure): `backupStatus`, `backupShortLine`, `backupCardText`, `CHANNEL_LABEL`, `captureRows`, `scheduleText`. `components/ui/grouped-list.tsx`: `Row` takes `href` (outside the app: a new tab, ↗ instead of the chevron).
    - Session B's follow-up fixed: an over-limit category row's second line now wraps (with "limit ₹1,500" kept together) instead of cutting the limit off beside "₹600 over".
    - Tests: web `setup-pages.test.ts` (5). E2E `32-setup-pages.spec.ts` +4 (Download backup records "just now" on the card and More; Overdue 31 days on through `page.clock.setFixedTime`, also on Settings; Exchange rates Late two days on, "Expected by", listed first, "1 problem", the price jobs never Late, More's "Exchange rates is late"; Capture per channel after a Shortcut message (ignored at once), Mac sweep "Never", Recent runs open); `03` +1 (Settings' five groups, Theme and Number format under Appearance, the guide link's href and new tab, About's Version, Data → Backup & export and System status); `06` and `13` assert the OK pill after Run now; `10` and `19` unchanged. Screens: `backup-restore`, `system-runs` added; `seed.setup.ts` runs the exchange-rate job and sends one Shortcut message (ignored), so System status shows OK, No runs yet and two Capture channels.
- New dependencies: none.
- Deviations from this plan (and SPEC updates):
  - Session A: SPEC v0.48 (v0.47 was taken by U7b's "May already be recorded", in the tree uncommitted when this session started). `jobState`: a run in progress under 15 minutes reads **Running** even past its due time (the plan had Failed > Late > Running); a stuck one is Failed. `categoryMonthAmounts` adds rows without a category to Uncategorized's own (`rollUpSpending` lists them apart), so the Uncategorized row shows the whole figure. Name hints leave out names already used under the same parent and the exact match itself, and skip archived sub-categories and those under an archived parent. `PUT /order` also refuses a `parentId` that is itself a sub-category (400). The current Backup & export page already uses `useDownloadBackup` (the plan only named ⌘K), so every download from the app records the time from now on. More's line keeps "A job is running" when nothing is wrong and a job runs. The 🧪 step 1 is reworded now ("move Groceries up").
  - Session B: the system categories sit in a group of their own titled "System" (with a footer) instead of a "System" badge on each row. "₹600 over" is the row's trailing value rather than part of the second line (on a phone the line truncated it). The Add sheet stays a centred dialog on the desktop (`20-design-foundation` checks one there); only a category's sheet is a side panel. The Kind control is hidden in Edit mode (the order is per kind) and replaced by one line on what the order is for. Archived sub-categories show "In ‹parent›" under the name. The Monthly limit row sits at the top of the sheet, above Name.
  - Session C: no SPEC change (v0.48 already said it). The Transactions row's title is "Transactions (CSV)" (no spec named the old one). The Download backup row also says it leaves out the job log (SPEC §6.10 says so; `job_runs` isn't in `EXPORT_TABLES`). System status's job list follows core's rank (failed, late, running, never, ok), so on a fresh database the two on-demand jobs with No runs yet sit above Exchange rates' OK. Settings' Inbox group has a footer that the guides open on GitHub; About also has a "MoneyManager" row. Backup's card is neutral (no amber) until the settings have loaded, and More and Settings show their old static line meanwhile, so a first visit never flashes "No backup yet". The export rows put **Save** on the title's line (on the phone the descriptions were squeezed into a narrow column beside the button).
- Decided by the agent for the owner (2026-12-22, to review): the plan's decisions (U15-plan §2) are taken as written; those built in Session A: (1) the last backup is one server setting, `lastBackupAt`, for any device; (2) recorded only after the file is saved, from the page and ⌘K, the Mac's weekly backup not counted; (3) Overdue after 30 days (`backupFreshness`); (7) the job states, `fx-rates` Late after 24 h + 6 h, on-demand jobs never Late, 15 minutes for "Didn't finish"; (8) the overall line and More's line on the same logic; (9) Capture from `MAX(received_at)` per channel, all three listed; (11) `PUT /api/categories/order`, all or nothing with the exact-set check; (12) a restored category goes to the end; (13) "Other" reserved at the sub-level; (14) the name hints' data; (15) Home keeps U6's order. Decisions 4–6, 10, 16–21 are UI and land in Sessions B and C. Built in Session B: (10) reordering in an Edit mode with ↑/↓ on every row and a drag handle, saved on Done (one request per changed group), Cancel and Esc discard; (16) income categories show no monthly figure; (17) a category's sheet is a side panel on the desktop and a sheet on the phone, its Monthly limit opens U5's `BudgetLimitSheet` (close first, then open), shown only for a category that can have a limit. Built in Session C: (4) the backup stays an SQL file (the row says "Every table as SQL"); (5) no date-range picker on Transactions (CSV): the row names the range it covers and points to Stats' Export CSV for a period or filter; (6) Monthly summaries (CSV) stays as a fourth row; (18) Settings' Inbox guides link to `docs/setup/*.md` on GitHub (`GUIDES_URL`), plus Paste messages ›; (19) About's version is the git short commit and the build time from Vite's `define`; (20) Number format stays radio rows with examples, Theme the `SegmentedControl`; (21) **Run now** stays on all three jobs.
- Known issues / follow-ups:
  - Session A: the persisted query cache from before v0.48 has settings without `lastBackupAt` until the next fetch: Session C should read `settings.lastBackupAt ?? null`. A browser download can't be confirmed, so a download the owner discards still counts (SPEC §6.10 says so).
  - Session B: Done saves the changed groups one after another; if a later group gets a 409, the earlier ones stay saved (each request is all or nothing on its own). Dragging is tested with a mouse only (Playwright can't drive a touch drag); ↑/↓ are the tested path on the phone; try the grip on the iPhone (🧪). Tapping Monthly limit with an unsaved name change in the sheet drops the change (the sheet closes from code, as Home's does). On a phone, an over-limit row's second line can truncate the limit beside "₹600 over" (fixed in Session C: the line wraps).
  - Session C: `cn()` (tailwind-merge without the app's size tokens) takes `text-footnote`, `text-headline`, … for text colours and drops them when a colour class follows: System status keeps its sizes out of `cn`; other places may be affected (the Inbox's status chips use `cn(PILL, TONE)`), for U16's consistency pass (fix: `extendTailwindMerge` with the `font-size` group). The guide links point at the GitHub repository: if it's private they need the owner's GitHub login (one constant, `GUIDES_URL`). Late and Overdue are computed on the device's clock. The About version is the commit the build was made from; a build from a dirty tree shows the last commit.
  - 🙋 Owner: approve the deploy (no migration this phase); run 🧪.
- Checks (Session A): `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test`: core 592 (+18), parsers 88, API 258 (+8), web 295 (+1), import 24, sms-sweep 27 (all pass); `pnpm build` main chunk 1,031.17 kB (gzip 326.63 kB; was 1,029.60: core's `jobsOverview` for More's line, `useRecordBackup`); `pnpm test:e2e` 212 passed (full suite; no E2E change in Session A). No migration.
- Checks (Session B): `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test`: core 599, parsers 88, API 258, web 312 (+15 this session; the other counts moved with U7b, committed after Session A), import 24, sms-sweep 27 (all pass); `pnpm build` main chunk 1,034.30 kB (gzip 327.46 kB, after U7b; this session's code is in the lazy `categories` chunk, 19.46 kB); `pnpm test:e2e` 218 passed (full suite); `pnpm screens` for `categories`, `categories-income`, `categories-edit`, `category-sheet`, `category-add-hint` axe-clean at phone, tablet and desktop, light and dark, images reviewed (figures and the red "over" in both schemes, sub-rows indented with their separators at the text, Edit mode's 44 px ↑/↓ and grips, the side panel beside the list, the name chip).
- Checks (Session C): `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test`: core 599, parsers 88, API 258, web 317 (+5), import 24, sms-sweep 27 (all pass); `pnpm build` main chunk 1,036.10 kB (gzip 328.17 kB; was 1,034.30: More's backup line and `lib/setup-pages.ts`; the pages are lazy: `settings` 4.45 kB, `backup` 6.18 kB, `system-status` 5.77 kB); the build carries the commit (checked in `settings-*.js`); `pnpm test:e2e` 223 passed (full suite); `pnpm screens` for `more`, the categories pages, `settings`, `backup`, `backup-restore`, `system`, `system-runs` axe-clean at phone, tablet and desktop, light and dark, images reviewed (Settings' groups, the amber Overdue card in both schemes, the export rows on the phone, the pills' icons and words, the two columns on the Mac, Capture, the over-limit row wrapping on the phone). No migration.
- Notes for the next phase:
  - Session B: figures from `useBudget(currentMonth())` and `categoryMonthAmounts(spending.byCategory, categories)` (keys: category ids, Uncategorized under `UNCATEGORIZED_ID`); limits from `budget.lines` and `canHaveLimit`. Reorder with `useReorderCategories().mutateAsync({ parentId: null, kind, ids })` for the top level of a kind and `{ parentId, ids }` for a parent's sub-categories: `ids` must be every active, non-system category of that group (archived and system ones left out), at most 90; a 409 carries "The categories changed. Reload and try again" (the hook refetches the categories). Name hints: `subCategoryNameHints(categories, parentId, typed)`; the API's reserved-name error has `field: 'name'` and the message "“Other” already means Food itself". Restoring from the archive now moves the category to the end (03's archive/restore tests may see a changed order).
  - From Session B for Session C: DESIGN.md (§7 `/more/categories` row, §24 the reorder list and `useDragReorder`) and README (Categories: Edit to reorder; the limit from a category's sheet) still to update; `32-setup-pages.spec.ts` exists, append Session C's tests to it (it leaves the starter order and archives what it adds; it adds an account "E2E Setup bank" and a ₹250 Food expense this month). U15.5 stays unticked until Session C's tests land.
  - Session C: `useSettings().data.lastBackupAt` with `backupFreshness(…, now)`; downloads go through `useDownloadBackup()` (`run(onProgress)` → `{ tables, rows, saved }`), already wired in `routes/backup.tsx` and ⌘K. System status: `jobsOverview(jobs.data.jobs, now)` → `line`, `problems`, `ordered[i].status` (`state`, `stuck`, `dueAt`), words from `JOB_STATE_LABEL`; Capture from `jobs.data.capture` (shortcut, mac, paste; `lastReceivedAt` null → "Never"). DESIGN.md §3/§6/§13/§14 and README are left for Session C (the API changes above: `PUT /api/categories/order`, `capture`, `lastBackupAt`, the seed skipping null defaults, `JOB_EXPECTED` needed for a new job).
  - Session C for U16: the setup pages are done; E2E finds the backup card by `backup-status` (`data-freshness`), a job's pill by `job-state` inside the region "‹Label› job", the overall line by `jobs-overview`, Capture as the region "Capture". U16 could take up the `cn()` size-token issue above, the Inbox's status chips' sizes, and More's static details. Specs that move the browser clock use `page.clock.setFixedTime` in their own page only.
- Owner verified on:

---

## Phase U16: Final pass: accessibility, performance, consistency

**Status:** 🔍 · **Size:** M · **Depends on:** U1–U15 · **Feedback:** FB8 · **Research:** [01 §6–7](docs/ux/research/01-shell-native-feel.md#7-quality-tooling)

### In plain words
One pass over the whole app on both devices: every screen checked for accessibility (labels, contrast, keyboard, screen reader, reduced motion), for speed (what loads first and how big it is), and for consistency (words, numbers, icons, empty and error states). Leftovers of the old design are removed. You run a short checklist on your iPhone and Mac, and the milestone closes.

### 🙋 Your actions
- **After:** run the on-device checklist (🧪) on the iPhone and the Mac; approve the deploy; confirm Milestone F is done.

### Context
- `pnpm screens` with its axe check (U3.9); each phase's completion record lists its follow-ups.
- The main chunk was ≈ 763 kB before U4; U4 recorded the sizes after.

### Scope
**In:** the checks and fixes below; removing dead code; the final documentation.
**Out:** new features; anything a completion record moved to IMPLEMENTATION_PLAN.md.

### 🤖 Agent checklist
- [x] U16.1 Axe on every route × phone and desktop × light and dark: no serious or critical issues. A keyboard-only run through Add, the Inbox, Transactions and Stats on the desktop; accessible names checked through the accessibility tree.
- [x] U16.2 Performance: the main chunk (Home, Transactions, Add, Inbox) and each lazy chunk measured; a size budget written into DESIGN.md §24 and checked by a script that fails above it; logos and icons precached.
- [x] U16.3 Consistency: one word per thing across pages; U1's number policy everywhere; icons and logos wherever a category or account appears; empty, loading and error states on every page; toasts and confirmations as in §6.
- [x] U16.4 Remove the old design's leftovers (unused components, `SyncIndicator`, `compactTick`, `/api/summary` if nothing uses it).
- [x] U16.5 The follow-ups of U0–U15: fixed, or moved to IMPLEMENTATION_PLAN.md with the owner's agreement. *(Moved without asking, decided by the agent for the owner: Phase 14's "Worker CPU" row and "Milestone F follow-ups (owner's feedback round)".)*
- [x] U16.6 The on-device checklist (🧪) handed to the owner; findings fixed. *(Handed over in the completion record and §1's summary; fixing what the owner finds belongs to the feedback round.)*
- [x] U16.7 DESIGN.md §24 complete; README screenshots (from the E2E database only, R10); SPEC changelog; Milestone F closed in IMPLEMENTATION_PLAN.md; completion record; 🙋 deploy with approval. *(Done except the two owner steps: IMPLEMENTATION_PLAN.md says "Milestone F built, awaiting the owner's review"; "closed" and the 🙋 deploy wait for the owner.)*

### 🧪 How you verify (on the devices)
1. iPhone: nothing hidden under the status bar or the home indicator; tab bar and add button within thumb reach; sheets drag down; the keyboard never covers the field being typed; rotate to landscape and back.
2. iPhone in dark mode, from a cold start: no white flash; everything readable.
3. iPhone in Airplane mode: the app opens and shows the pages it has cached (adding while offline comes with Phase 13).
4. Mac: add an expense, review the Inbox and fix a transaction with the keyboard only.
5. Both: every page looks like part of one app.

### Completion record
- Built in four sessions (plan of 2026-12-23, `U16-plan.md`): **Session A** performance and dead code (U16.2, U16.4); **Session B** consistency and the follow-up fixes (U16.3, U16.5); **Session C** accessibility (U16.1); **Session D** the full screen review, docs, owner checklist, 🔍 (U16.6, U16.7).
- Completed on: 2026-12-23 (🔍, waiting for the owner's review, the on-device checklist below and the deploy).
- What was built (key files):
  - Session A (2026-12-23): performance and dead code.
    - **Analysis** of the main chunk (a throwaway source-map script over a `vite build --sourcemap` into the scratchpad; not committed). Before: 1,036.09 kB raw (Vite gzip 328.16). Top packages (raw kB): react-dom 202, Base UI 169 (+ its utils 13), React Router 99, Zod 84, TanStack Query 37, lucide 34, sonner 33, tailwind-merge 29, core 47 (schemas 11, institutions 5, category styles 4, message events 3, money 3); the app's own code 214 (Add form 38, `lib/` 36, routes 22, data 17, transactions 16, `ui/` 15, accounts 15). Largest app files: `transaction-form.tsx` 14.4, `account-form.tsx` 8.7, `use-transaction-form.ts` 7.0, `budget-limit-sheet.tsx` 5.7, `ledger-table.tsx` 5.6.
    - **Reductions** (decision 5): `components/lazy-panels.tsx` (new) loads `AccountForm` and Home's `BudgetLimitSheet` in their own chunks the first time they open (`React.lazy`, mounted from the first opening on so closing animates and Add keeps what it remembers); `routes/accounts.tsx`, `routes/account.tsx`, `routes/home.tsx` import them from there. `AccountForm` took Base UI's Autocomplete with it (now the shared `AutocompleteItem` chunk, 31.6 kB, with the lazy portfolio dialogs). Main chunk after: **987.82 kB raw, Vite gzip 312.77** (−48.3 kB raw, −15.4 gzip). Not split (each < 5 kB): `CategorySpendSheet` 3.0, `UpdateValueSheet` 2.6, `CurrencySheet` (Add uses it), `KeysDialog` 1.4; Accounts' list and page (< 30 kB without the form) stay in main.
    - **Size budget** (decision 4): `apps/web/scripts/check-bundle.mjs` (new, Node only): the entry from `dist/index.html`; Recharts' chunks told apart by their modules, which a small Vite plugin (`chunkModules()` in `vite.config.ts`) writes per chunk to `apps/web/.cache/chunks.json` (git-ignored, outside `dist`); gzip level 9; checks the precache in `dist/sw.js` (every file in `dist/assets`, `index.html`, the manifest and icons listed, no `splash/`, every listed file built); prints a table and exits 1 above a budget. Budgets: main ≤ 326 kB gzip (measured 309.42 by the script), each other chunk ≤ 100, Recharts together ≤ 130 (121.29), CSS ≤ 20 (14.07), precache ≤ 3,000 kB raw (1,943.6, 55 files). `apps/web/package.json` `build` = `vite build && node scripts/check-bundle.mjs`, `size`; root `pnpm size`. `BUNDLE_BUDGET_SCALE=0.5` failed it as expected (main, CSS, Recharts, precache), then normal passed.
    - **Precache checked by hand:** `vite preview` of the build with the E2E API (synthetic database), Chrome via a scratch Playwright script: after one online visit and the service worker in control, offline reloads of `/`, `/stats`, `/investments`, `/transactions`, `/net-worth` all load from the cache (200) with their page. The first run showed **"You're offline"** instead of the cached data on Home's spending, Investments and Net worth: TanStack Query takes itself to be online until an `offline` event, so a cold start offline fetched every query, failed, and the persister then dropped those queries. Fixed in `data/query-client.ts` (`onlineManager.setOnline(navigator.onLine)` in `createQueryClient`; test `data/query-client.test.ts`, 2); rerun: every page shows its cached data under the Offline banner.
    - **Dead code** (U16.4, decisions 2–3): `SyncIndicator` and `compactTick` are gone (grep over `apps/web/src`, `e2e`, packages, scripts, README, DESIGN: no match). Removed `GET /api/summary` (`apps/api/src/routes/summary.ts`, its mount in `app.ts`), `useSummary` (`data/summary.ts`, its re-export, `keys.summary`, five `invalidateQueries(['summary'])`), core's `SummaryQuerySchema` (`SpendingQuerySchema` is now its own `z.object({ month })`), `MonthSummaryResponse` and `AccountBalance` (no other user: web, API, `scripts/import`, the Mac sweep, e2e and docs grepped); core's `monthSummary`/`baseMonthSummary`/`balancesFor` stay (tally, imported months, accounts, reports). knip (`pnpm dlx knip@5`, workspace config in the scratchpad, exports used in their own file ignored) then reported as unused: `StatTile` (`components/stat-tile.tsx`, only in the Money gallery: file and its gallery case removed), `PanelClose` and its `DialogClose` alias, `pnlClass` (`lib/portfolio.ts`), core's `unauthorized()` (the API has its own), `app.ts`'s duplicate `export default`, the `TransactionFormModel` type. Left as they are: the gallery `title` exports (read through `import.meta.glob`), `globals.d.ts` (ambient), core's `z.infer` types beside their schemas (the API's input types), and exports used only in their own file.
    - **API tests ported** (decision 2): `summary.test.ts` → `settings.test.ts` (the owner verification scenario: balances from `GET /api/accounts`, spending from `GET /api/spending`, the month's income and spending from `GET /api/reports`; settings; health); `spending.test.ts` compares `/api/spending` with Stats' month (`/api/reports`: total, rolled-up categories, unconverted count); `reports.test.ts` checks each month against `/api/spending` and the explicit figures; `fx.test.ts` reads balances, `baseBalance` and `rateDate` from `/api/accounts` and the base totals from `/api/spending` and `/api/reports`; `account-value.test.ts` and `investments.test.ts` read `/api/spending` and `/api/reports`. Every figure kept except the per-currency totals (the owner scenario's "AED stays separate" `totals` and `fx.test.ts`'s AED 101 / INR 500 per currency: no endpoint returns them now) and the `/summary` month-validation test (−1 test).
    - Docs: DESIGN.md §6 (summary row removed), §7 *Chunks* (the lazy panels), §8 (three U16 rows; the U6 row notes the removal), §9 (`settings.test.ts`), §10 (no dependency), §12 *Offline* (the cold start), §24 *Performance* (budgets, the script, what main holds, the precache rule) and `StatTile` out of the components list; README Commands: `pnpm size`, `pnpm build` checks the budget.
  - Session B (2026-12-23): consistency and the follow-up fixes (SPEC v0.49).
    - **`cn()` keeps text sizes** (§2 row 1, U15 C's chips): `lib/utils.ts` extends tailwind-merge's `font-size` group with the seven type tokens (`extendTailwindMerge`); `lib/utils.test.ts` (3). Call sites whose rendering changed (a scratch script ran every `cn()` call, constants resolved, through the old and the new merge): `Chip`/`FilterChip`/`RadioChips` (`text-subhead` back: chips everywhere were body-size), the Inbox's status pills (`text-footnote`), `SegmentedControl` (`text-subhead`), `ledger-table.tsx` column headers and day headers, `day-group.tsx`'s total, `budget-bar.tsx`'s label, `swipe-row.tsx`'s action labels, the account sheet's and the Add form's small text, the amount pad's display (`text-title`); colours that a size passed in `className` had silently replaced came back: `Money kind="income"` with a size (income green, e.g. Stats' ranked rows), `Card`'s `text-card-foreground`, `PanelTitle`'s `text-lg` no longer beside `text-title`. `Money`'s long-amount step-down moved to an inner `0.875em` span so it no longer fights a caller's size. `clsx` workarounds replaced in the files touched (`account-card.tsx`, `tally.tsx`, `change-line.tsx`, `system-status.tsx`, `net-worth/composition.tsx`, `part-detail.tsx`); the other 15 files keep `clsx` (harmless, no churn).
    - **Numbers** (decision 9, §2 row 12): `percentText(bp, { decimals, trim, signed })` and `wholeIsZero(minor, currency)` in `lib/money-display.ts` (pure, beside `isLongMoney`, rather than `lib/format.ts`, which holds the settings hooks); `percent` (report-view), `signedPercent`, the three `shareText`, `formatChangePct`, net worth's `changeText` and composition's growth call it. Months: `monthName` and `monthShortName` in `lib/dates.ts` with the one `MONTH_SHORT` list; the copies in `month-review.ts`, `stats-body.tsx`, `report-view.ts`, `net-worth.ts`, `routes/net-worth.tsx` and the account trend chart's axis (it read "Sept") removed (`shortMonth` re-exports `shortMonthLabel`). Zero: `dayTotal(totals, measure, currency)` shows nothing under half a unit; `signedAmount` drops the sign when the text shows 0; Stats' Top changes, a category's change and the composition's debt use `wholeIsZero`. Policy table (page → figures → policy): Home and Budgets (spent, limits, totals → whole ✓; rows' amounts exact ✓); Transactions (rows exact ✓, day totals and summary whole ✓); Inbox (amounts exact ✓); Accounts and an account's page (balances exact ✓, subtotals and summary whole ✓); Net worth (hero, composition, bridge whole ✓; the bridge sentence compact as a chart readout); Investments (values and P&L whole, prices 2–4 decimals ✓, P&L % one decimal ✓); Stats (key figures whole ✓, axes and readouts compact ✓, shares whole %, savings rate one decimal ✓); Month close (balances exact ✓, tally whole ✓); the review (figures whole ✓, shares one decimal trimmed ✓). Compact callers: chart axes, Stats' readouts and the bridge/explain sentences, the where-it-went and tracking summaries, `Money format="compact"` on tiles; none in a list.
    - **Words** (decision 10): Investments' **New instrument** → **Add instrument** (12, 20, 25 and the screens act changed); the error state's **Try again** → **Retry**; the new-version banner's **Reload** → **Update**; ⌘K's **Paste SMS** → **Paste messages**; "hidden from the portfolio" → "hidden from Investments". Kept: **Remove** for a monthly limit (the limit isn't deleted, earlier months keep theirs), **Set limit** on a category without one, sidebar **New** (`N`). Glossary in SPEC §6.12 and DESIGN §24.
    - **Titles** (decision 7, §2 row 10): `SectionTitle` (page sections: `text-title` on touch, `text-headline` with a fine pointer) and `CardTitle` (`text-headline` semibold) in `ui/misc.tsx`; the month-close checklist's sections use `SectionTitle`, the review's cards, Net worth's cards, composition and month table, Stats' key figures and Investments' Needs attention (was body-size) `CardTitle`; Home's Recent, Investments' Allocation and Holdings and System status' Jobs use `GroupHeading` (`GroupedList`'s heading, now with `className`); `page-header.tsx`'s old `SectionTitle` (uppercase `text-sm`, only Home used it) removed; the Inbox's day headers match Transactions' (no letter-spacing).
    - **States** (step 6): audit (route → loading / empty / error): Home (skeletons / "No transactions this month", no-limit card / error now with **Retry**), Transactions (list skeleton / one sentence + **Add a transaction** or the filter bar's Clear filters / Retry), Inbox (skeleton / All caught up + **Paste messages** / error now with **Retry**), Net worth (card skeletons / first-run **Add your first account** / Retry), Accounts (skeleton / empty with Add / Retry), an account (✓ / No transactions yet / Retry), Investments (✓ / ✓ / Retry), Budgets (skeleton / no limits card / error now with **Retry**), Stats (✓ / ✓ per card / Retry per card), Months and a month (✓ / ✓ / Retry), Month close (✓ / n.a. / Retry), Categories and System status (✓ / n.a. / Retry), Settings (✓ / n.a. / Retry), More and Backup (no list). `useBudget` and `useInboxItems` return `retry` (refetches what failed). Offline: `waitingForConnection` (`data/sync-status.ts`, tested) makes the banner read "Offline · this page loads when you’re back online" over the skeleton of a page never loaded (Session A's note). `e2e/33-states.spec.ts` (15 tests): eleven pages with their main GET answering 500 in a fresh context show the error with Retry and recover after it; an empty Transactions month and an empty Inbox with their one action; a held request's skeleton then the list; the offline line on a phone.
    - **Feedback** (step 7): confirmations sit only before what can't be undone or loses typing (delete a transaction or trade, archive a category, close an account, remove a limit, match Kite, discard changes); undoable actions act at once with Undo (Inbox confirm/ignore/bulk, close a card). No mismatch to fix; earlier phases' choices kept (archive a category is confirmed although Restore exists: U15's decision; delete a transaction is confirmed, not undoable: U7's). Toast words checked against the glossary (no change needed).
    - **Icons and logos** (step 5) audit: Home lines, Budgets, Transactions rows and table, Add's pickers, Inbox cards, Accounts, an account's page, Month close's balances, the review's Biggest changes / Unusual / Largest expenses and Details' accounts, Categories, Stats' Ranked rows: ✓ already. Added: Net worth's drill (Saved's top income and spending categories, the currency and unaccounted accounts, Opened this month: 32 px icon or logo), the month close's gap rows (logo), Stats' month Top changes (icon). Top merchants keep no icon (merchants have none).
    - **Follow-ups:** row 3 (a closed account's hero: neutral card colour, logo as is, name and balance muted, `data-look="closed"`); the Categories sheet asks **Discard changes?** (Keep editing / Discard) before Monthly limit or Add sub-category drops an unsaved name, icon or colour (E2E in 32). Verified: row 2 (`TransactionRow`'s `pageAccountId` leaves the account out of an account page's rows; `account` screen), row 6 (`routes/months.tsx` already narrows open and imported months to `max-w-3xl`, U14 D), row 7 (core's `reviewSentence` "…, mostly because of that." with its test, SPEC v0.46), row 13 (26 leaves the Inbox through the sidebar with unsaved pane changes: Discard changes?), row 16 (Net worth's balances are U10's account cards; the type isn't repeated on the `net-worth` screens), the over-limit category row (U15 C) and `settings.lastBackupAt ?? null` (`routes/backup.tsx`, `backupStatus` in `lib/setup-pages.ts`).
  - Session C (2026-12-23): accessibility (SPEC v0.50).
    - **Screens for every route and state** (`e2e/screens/pages.ts`): `not-found` (`/nope`), `months-close-entry` (`/months/close`), `home-category` (Home's category sheet), `offline` (Home with its cached data under the banner, `context.setOffline`), `error-home` (`/api/spending` answering 500: the error with Retry), `months-years` (the months list with two months of last year and three imported 2019 months added to `/api/months`, both groups open; the seed has neither), `budget-limit` (Budgets → Food's limit sheet), `transactions-search`, `add-more-types`, `inbox-ignore-reasons`, `account-close-confirm`. The U15 pages were already there. `playwright.screens.config.ts` runs in IST (`timezoneId: 'Asia/Kolkata'`, §2 row 11).
    - **Structural checks** (`e2e/screens/structure.ts`, `pages.spec.ts`): exactly one `main` and one `h1` on every page and state (all passed on the first run: the shell's `main`, `LargeTitleHeader`'s `h1`, panels titled with `h2`); the **44 px target check** on the phone and tablet projects (`smallTargets`: every visible button, link, field, `summary` and radio/tab/switch/checkbox/option/menu-item role, with its `::before`/`::after` hit area; covered by a 44 px label or row that takes the tap, a link in a sentence, or a 1 px input with a 44 px label; `TARGET_EXEMPT` empty; the gallery left out). Run report-only first: 75 distinct small controls on the phone, 139 on the tablet (90 of them the gallery's index links and the Mac's holdings table shown in the gallery). Moderate and minor axe results are printed: none.
    - **Target fixes:** a `tap-target` utility in `index.css` (an invisible centred `::after` of at least 44 × 44 under `pointer: coarse`) replaces the three hand-rolled `after:-inset-y-1` extensions, which measured 42 px (an absolute box is inset from the padding box, inside the 1 px border): `Chip`/`FilterChip`/`RadioChips` (Add's category chips, the filter bars, Stats' Custom, the trade dialog's kinds, Done), the range chip's ✕, Month close's progress chips. Added to: `SegmentedControl` segments (40 px in the 44 px track), the Inbox's Category? Pick and Possible duplicate · Merge chips (28 px), both Clear filters, Clear custom period, the review's Set limits ›, the balance row's "see Gaps". Grown on touch: the Inbox's Ignore-with-a-reason chevron (`pointer-coarse:min-w-11`, was 34 px), a trade's Delete, Stats' breadcrumbs, the category sheet's See all (43 px wide); the month switcher's label is `min-h-11` (was 24 px on Transactions and Budgets) with the ring of the other controls. Then the check fails the run.
    - **Keyboard-only journey** `e2e/34-keyboard.spec.ts` (1440 × 900, serial, its own card, payees and messages; 7 tests): Add from the sidebar's New transaction reached by Tab, the amount, the category search by type-ahead, ⌘Enter (another) and Enter, focus back on New; the Inbox's j/k (`aria-current`), Enter, the toast in sonner's live region, ⌘Z, I; Transactions' `/`, Esc, j, Enter, Tab into the pane (Details opened with Enter), the note, ⌘Enter, focus back on the row, Enter and Esc; Stats' period by ←/→ after Tab, the income-spending readout, Enter, Esc, focus back on the readout. A focus ring is asserted at every stop; the sidebar's `navigation "Main"` and the Add dialog by partial `toMatchAriaSnapshot`. Reduced motion on a phone (`emulateMedia`): the Add sheet's transition and animation durations are 0, and nothing animates after a pushed page. The `main` trees of the Inbox, Investments and the months list are attached and have no unnamed control.
    - **Fixes the journey found:** (1) Esc in Transactions' search cleared it (the browser's search field) and kept focus, so j/k never reached the rows: Esc now leaves the field with the search kept (`list-header.tsx`). (2) ⌘Enter from the category search saved but left the old amount in the field: the amount's focus handler, run before the cleared form rendered, wrote the old value back; the focus now waits a frame, the form's ⌘Enter is caught in the capture phase (before the search's own Enter), and the next one opens with the Mac's category search as Add does (`transaction-form.tsx`). (3) A closed Add or Edit left focus on the page body: `routes/transaction-form.tsx` gives it back to what opened it (New, a row) after the navigation back, unless focus already went elsewhere (the Transactions pane's row focus still wins). (4) Home with its spending failed kept a "Loading" list under the error for good: no list skeleton under the error now (`routes/home.tsx`).
    - Docs: SPEC v0.50 (§6.2 keys, changelog, decision log); DESIGN §7 (keys, saving), §9 (U16 C row), §24 (screens coverage and IST; a new **Accessibility** paragraph: the checks, tap areas, keyboard, motion, screen readers); README (`pnpm screens`, the form's and the list's keys).
  - Session D (2026-12-23): the full screen review, docs, owner checklist, 🔍 (U16.5–U16.7).
    - **Full runs first:** format, typecheck, lint, test, build (budget OK), `pnpm test:e2e` and `pnpm screens` (all six projects) on the tree as Session C left it: all green (counts under Checks).
    - **Screen review:** contact sheets (a throwaway PIL script in the scratchpad, not committed) of every page and state except the gallery entries (reviewed by U3–U15 and not pages): 90 pages at phone light + dark (15 sheets), desktop light + dark (15) and tablet light (8), read in full, with full-size images opened where a detail needed it. Checked per page: nothing cut off or wrapping mid-number, amounts right-aligned and tabular, icons and logos on every category and account row, one title style (large title, `SectionTitle`, `CardTitle`, `GroupHeading`), one accent, dark contrast, nothing under the tab bar or status bar, sheets at their detent, the Mac's empty space (month pages narrowed, System status in two columns), no "−₹0", IST times, the muted closed hero, error and empty states with one action, Retry. **No defect found that needed a code change**; two observations went to Known issues (below).
    - **README screenshots** (decision 13): `docs/screens/` six JPEGs made with `sips` (85 %; phone 430 × 932, desktop 1200 × 750; 57–143 kB each) from this run's `test-results/screens` (the E2E database's made-up data, R10): phone light Home and Add, phone dark Inbox, desktop light Transactions with the form beside it, desktop dark Net worth, desktop light Stats; a **Screens** section and a Milestone F line at the top of README.md.
    - **Docs:** DESIGN.md §24's opening says what Milestone F built (no more "until each page is redesigned"); §7's routes table gains `/inbox`, `/inbox/paste`, `/dev/gallery` and the Not found page (checked against `router.tsx`), its data-access line names `useSpending` instead of the removed `useSummary`; §8's Phase 8 row notes `useSummary`'s removal; §9 the counts at Milestone F and E2E order 01 → 34. SPEC v0.51 (status line: Milestone F built, awaiting the owner's review; changelog, with `/api/summary`'s removal noted as technical). IMPLEMENTATION_PLAN.md: header, the U0–U16 row, Phase 14's "Worker CPU" row gains the requests to measure (§2 rows 17, 18), a new list **"Milestone F follow-ups (owner's feedback round)"** under Phase 14 (rows 4, 19–28, the owner items of row 35 and of Sessions A–C, each with its source phase), changelog. UX_PLAN.md: the Status row, U16 → 🔍, U16.5–U16.7 ticked with what waits for the owner, and §1's **Milestone F built: summary for the owner** (what to verify phase by phase on the iPhone and the Mac, and where the agent's decisions are).
- New dependencies: none (knip ran once through `pnpm dlx`).
- Deviations from this plan (and SPEC updates):
  - Session D: SPEC v0.51 (status and changelog only, no behaviour change). The gallery entries weren't in the contact sheets (components, reviewed by the phases that built them; their screens still ran with axe). The full E2E suite ran twice (before the review and after the docs), not twice in a row before it. The consolidated on-device checklist is split between §1's summary (phase by phase, for the owner) and the list below (device steps and owner actions), rather than one list in this record. The followups file of the autonomous run (`~/.claude/plans/ux-auto/U16-followups.md`, outside the repository) has each item marked fixed or moved.
  - Session C: SPEC v0.50 for the keyboard fixes (they change how Add and the search behave). Add is opened in the journey from the sidebar's **New transaction** reached by Tab (N is covered by 22 and 25) and the last one saved with Enter (⌘Enter keeps the form open by design; both are in the spec). Opening a transaction's pane keeps focus on the row (U9's j/k design) rather than moving it to the pane's title; Tab from the row reaches the pane. The accessibility-tree spot check reads the months list instead of a month's review (the E2E database's review months depend on earlier specs); the month close's `aria-live` difference was checked in the code (`balance-section.tsx`), not in E2E, as it shows only while a balance is typed. `months-years` adds its rows to `/api/months` in the browser (the screens seed has no older or imported months). The target check measures each control's box and its pseudo-element, not overlaps between neighbours.
  - Session B: SPEC v0.49 (closed hero, zero day totals and signs, percent and month formats, Words, States). `percentText`/`wholeIsZero` live in `lib/money-display.ts`, not `lib/format.ts` (pure helpers beside `isLongMoney`; format.ts imports the data layer); `monthLabel(month, 'long' | 'short')` not introduced: the existing `monthLabel`, `shortMonthLabel`, `monthName`, `monthShortName` in `lib/dates.ts` are the one set (renaming 35 callers was churn). Percent text keeps a plain space before "%" (it is a plain space today, not the thin no-break space the plan assumed; E2E and tests read it). Visible changes beyond the plan: chips, pills and segmented controls at their intended `subhead`/`footnote` size (the `cn()` fix), income amounts green again where a size was passed, short months "Sep" where `Intl` wrote "Sept" (day headers, dates), positive slivers "<0.1 %" where "0.0 %" showed, Inbox day headers without letter-spacing. No new E2E for words beyond the changed locators; the states spec is new (33).
  - Session A: no SPEC change (SPEC never named `/api/summary`; the offline fix makes the code do what DESIGN §12 already said, "queries pause"). The lazy panels' Suspense fallback is nothing rather than a panel skeleton: the chunk comes from the precache in milliseconds and the panel animates in once mounted (as it did when opened with a new `key`). The main budget is set from the script's own gzip (level 9, 309.42 kB; Vite reports 312.77) → 326 kB, not the plan's expected ≈ 340 (the reductions brought the chunk down). The Recharts chunks are classified by their modules (a Vite plugin writes them per chunk) rather than by name or by searching the code for "recharts" (Stats' own chunk contains that word in class names). Not in the plan: the offline cold-start fix above.
- Decided by the agent for the owner (2026-12-23, to review), Session D: (1) the follow-ups that need the owner were moved to IMPLEMENTATION_PLAN.md without asking (U16.5 said "with the owner's agreement"): Phase 14's "Worker CPU" row and "Milestone F follow-ups (owner's feedback round)"; nothing dropped; (13) six README screenshots as listed; (14) the on-device checklist handed over in §1 and below, U16.6 ticked as "handed over"; (15) Milestone F's status "built, awaiting the owner's review" everywhere, never ✅, U3 🟨.
- Decided by the agent for the owner (2026-12-23, to review), Session C: (11) the 44 px check on the phone and tablet, failing, with `TARGET_EXEMPT` empty and the gallery left out; small controls keep their look and get an invisible 44 px tap area (`tap-target`) rather than growing, except where a wider button reads fine (the Ignore chevron, Delete, breadcrumbs); (12) one `main` and one `h1` asserted on every page and state, `toMatchAriaSnapshot` only for the shell's navigation and the Add form; Esc in Transactions' search leaves the field and keeps the search (instead of the browser's clear); ⌘Enter from any field of Add; focus back to the opener after Add or Edit closes; Home shows only the error when its spending fails.
- Decided by the agent for the owner (2026-12-23, to review), Session B: (6) the closed account's hero as above; (7) one section-title style plus `CardTitle` for cards and `GroupHeading` for grouped lists; (8) no day total and no sign when a figure rounds to ₹0; (9) one percent and month format (above); (10) the glossary, with **Remove** kept for a monthly limit and **Update** for the new-version banner; the Categories sheet asks before leaving with unsaved changes (rather than saving them silently); a never-loaded page offline keeps its skeleton with the banner's sentence (rather than replacing each page's skeleton).
- Decided by the agent for the owner (2026-12-23, to review): (2) `GET /api/summary` removed with `useSummary`, its key and its tests ported; (3) `StatTile` and the other unused exports above removed; (4) the size budget as above, failing `pnpm build`; (5) only `AccountForm` and Home's `BudgetLimitSheet` made lazy (≥ 5 kB each), Accounts stays in the main chunk, no core split (core is 47 kB in main, almost all of it used), no `codeSplitting` groups; (16) no new dependency. Also: TanStack Query starts offline when the device is, so a cold start in Airplane mode shows cached pages (a page never loaded shows its skeleton under the Offline banner until the connection returns, instead of "You're offline").
- Follow-ups triaged (plan §2 row 35, the U14 D, U7b and U15 records): Months list's solid "Ready to close" chips in a row (U14 D) → **Owner** (only the seed has several; a real close leaves at most one). Screens seed without imported or older-year months (U14 D) → **Owner** (no action; E2E 09 covers them). Categories: Monthly limit drops an unsaved name change (U15 B) → **Fix B** (ask or keep the change); partial save when a later group gets a 409 (U15 B) → **Owner** (single user; each request is all or nothing); drag tried with a mouse only (U15 B) → **Owner** (iPhone 🧪); over-limit row cut off (U15 B) → **Verify B** (fixed in U15 C); `cn()` and the Inbox's status chips (U15 C) → **Fix B** (with row 1); guide links need a GitHub login if the repository is private (U15 C) → **Owner**; Late and Overdue on the device's clock, the About version from a dirty tree (U15 C) → **Owner** (no action); settings cached without `lastBackupAt` (U15 A) → **Verify B**. U7b: a prefilled amount not dirty, a cross-currency transfer compared across currencies, pending Inbox items not matched → **Owner** (no action). Rows 5 (29-net-worth), 14 (07 phone), 15 (18's chips) verified by this session's full E2E run (below); row 9 (core in main) verified: core is 47 kB of the main chunk, its schemas 11 kB, nothing large unused.
- §2 triage, final outcome: **Fix** rows 1, 3, 8, 10, 11, 12 done (B, A, C); **Verify** rows 2, 5, 6, 7, 9, 13, 14, 15, 16 confirmed (A, B; rows 5 and 14 again in Session D's two full runs); **Owner** rows 4, 17–28 and row 35's owner items moved to IMPLEMENTATION_PLAN.md (rows 17, 18 into "Worker CPU"; the rest into "Milestone F follow-ups"); rows 29–31 are in the on-device checklist and owner actions below; rows 32–34 need no action and are listed once here so they aren't raised again: ⌘K searches pages, actions and payees only (not every field); More isn't in the Mac's sidebar (its pages are); `j`/`k` on Accounts replace the URL (no history entry per account); Back after a filter change with the pane open goes to the previous filter; an open modal hides the page from the accessibility tree (by design); `MoneyInput`'s fill race is test-only; the review's Budgets card is seen empty in E2E (limits can't be set for a past month; core tests cover it); sticky bars sit mid-image in full-page phone captures.
- **On-device checklist for the owner** (U16.6; after the deploy; the phase-by-phase list is §1's *Milestone F built: summary for the owner*):
  - Owner actions first: approve the deploy (U16 has no migration; the API loses `/api/summary`); production **Settings → Number format → Indian** once; delete the Home Screen icon and add it again from Safari; the U3 logo files (done 2026-12-23) and the sheet trial (U3.4); after the deploys, `wrangler tail` for Phase 14's Worker CPU list.
  - iPhone (U4's nine steps and U16's 🧪 1–3): cold start in light and in dark: the launch image matches, no white flash; nothing under the status bar or home indicator, the compact bar's Back below the status bar; a long page's large title slides under the bar and the small title fades in, tapping the status bar scrolls to the top; push and Back slide, an edge swipe animates once, tabs switch instantly; typing pushes the tab bar and + away, the keyboard never covers the field, a sheet drags down; landscape keeps the phone layout with nothing cut off, and back; Settings → Theme → Dark while the phone is light darkens the status-bar area; Airplane mode opens the cached pages under the Offline banner.
  - iPhone, from Session C: a filter chip and its ✕ each take their own tap (their tap areas may overlap by a few pixels); **VoiceOver** through Home, Add, the Inbox and Transactions (names read as shown, toasts announced, chips and pills say their state in words); in Month close, typing a balance announces the difference (`aria-live`); Categories' drag to reorder by touch.
  - Mac (U4 step 9 and U16 🧪 4): **N**, **⌘K** → "stats", "swiggy", **?**; an 800 px window shows the icon rail; add an expense, review the Inbox and fix a transaction with the keyboard only.
  - Both (U16 🧪 5): every page looks like part of one app.
- Known issues / follow-ups:
  - Session D: in the tablet and desktop screens, Edit and the keys list open with the focus ring on their ✕ (the panel's first control; Chrome shows the ring for focus given before any pointer use, as in the screenshot run; after a tap or click it doesn't). Several months in a row read **Ready to close** in the seed (moved to the follow-ups list). Nothing else open from the review.
  - Session C: a `tap-target` area can overlap a neighbour by a few pixels (a filter chip and its ✕: a tap in the overlap goes to the ✕); worth a look on the iPhone (🧪). Controls only the Mac shows (Transactions' column headers, the holdings table, the sidebar) aren't size-checked (fine pointer). The tablet rail's Search button shows the browser's outline rather than the ring (visible, not the same style). The keyboard spec covers the Mac; VoiceOver itself wasn't run (owner 🧪 on the devices).
  - Session B: 15 files still import `clsx` directly (harmless now; replace when touched). Compact amounts also appear in Stats' readouts and the bridge/explain/tracking sentences (chart text, by U13's design), not only on axes and tiles. The states spec answers 500 for one GET per page; pages with several requests (Stats, Net worth) were checked for that one request only. Archive a category stays confirmed although it can be restored, and deleting a transaction stays confirmed without Undo (earlier phases' choices; the owner may prefer Undo). Session C should add the `offline` and `error-home` screens its plan lists (the states now have text worth capturing).
  - Session A: Zod (84 kB raw) stays in the main chunk because core's `schemas.ts` builds its schemas at import and the main chunk imports constants from it; no browser form validates with Zod. Moving the constants out of `schemas.ts` (or marking the schemas pure) would drop most of it: left for the owner (Phase 14), not a U16 change. The service worker's precache list has 61 entries for 55 files (`includeAssets` and the manifest icons repeat files the glob already takes; same revisions, harmless). Offline, a page whose data was never loaded shows its skeleton under the Offline banner (paused queries): Session B's states pass may want a sentence there. The budget check reads `apps/web/.cache/chunks.json` from the same build; `pnpm size` after a build from another checkout says to build again.
- Checks (Session A): `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test`: core 599, parsers 88, API 257 (−1: the `/summary` month validation), web 319 (+2, `query-client.test.ts`), import 24, sms-sweep 27 (all pass); `pnpm build` with the budget check: main chunk 987.82 kB (Vite gzip 312.77; was 1,036.09 / 328.16), check OK (main 309.42 / 326, Recharts 121.29 / 130, CSS 14.07 / 20, precache 1,943.6 kB / 3,000), `@mm/parsers` and Recharts not in main; `pnpm test:e2e` 223 passed on the first full run (no E2E change; 05's offline test, 24's Edit limit and every `addAccount` exercise the lazy panels; rows 5, 14, 15 green); `pnpm screens` for `home`, `accounts`, `accounts-add`, `account`, `account-card`, `account-edit`, `account-value`, `gallery`, `gallery-account-card`: 55 passed, axe clean, `account-edit` (phone light, desktop dark), `accounts-add` (phone dark) and `home` (phone light) looked at: the forms open in full as before. No migration.
- Checks (Session B): `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test`: core 599, parsers 88, API 257, web 327 (+8: `utils.test.ts` 3, `money-display.test.ts` 4, `sync-status.test.ts` 1; `dates`, `transactions-list`, `net-worth` tests extended), import 24, sms-sweep 27 (all pass); `pnpm build` with the budget check: main chunk 989.91 kB (Vite gzip 313.49; the script's 310.13 / 326), Recharts 121.29 / 130, Size budget OK; `pnpm test:e2e` 238 passed (full suite; 33-states new with 15 tests, 32 extended; the first full run after the trend chart's change failed only 28, whose month-label helper used the browser's "Sept": it now writes "Sep" like the app, and the next full run passed); `pnpm screens` full set 583 passed, axe clean at phone, tablet and desktop, light and dark; contact sheets read for 24 pages on phone (light, dark) and tablet and 15 on desktop (light, dark), with crops of Home's Recent header and the closed account's chart, then `home`, `account-closed`, `instrument-new`, `gallery-account-card` re-run (25 passed) after aligning Home's See all and the trend chart's "Sep". No migration.
- Checks (Session D): first, on the tree as Session C left it: `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test`: core 599, parsers 88, API 257, web 327, import 24, sms-sweep 27 (all pass); `pnpm build` with the budget check: main chunk 990.31 kB (the script's gzip 310.28 / 326), Recharts 121.28 / 130, precache 1,946.3 kB / 3,000 (55 files), Size budget OK; `pnpm test:e2e` 245 passed (6.5 min, first run); `pnpm screens` 649 passed (16.7 min; axe clean, one `main` and one `h1`, no touch control under 44 px). After the docs and README: format, typecheck, lint, the same unit counts and the build (main 990.31 kB, gzip 310.26 / 326, Size budget OK) again, and the second full `pnpm test:e2e`: 245 passed (6.4 min, first try; rows 5 and 14 green in both runs). No code changed after the screens run, so it wasn't repeated. No migration.
- Checks (Session C): `pnpm format:check`, `typecheck` (e2e included), `lint` clean; `pnpm test`: core 599, parsers 88, API 257, web 327, import 24, sms-sweep 27 (all pass; no new pure logic, the changes are in components and covered by E2E); `pnpm build` with the budget check: main chunk 990.31 kB (Vite gzip 313.62; the script's 310.27 / 326), Size budget OK; `pnpm test:e2e` 245 passed (full suite; 34-keyboard new with 7 tests; the first full run failed only 34, whose Add test assumed the remembered account was its own card: it now counts the two new amounts),  `pnpm screens` full set 649 passed (108 pages and states × 6 projects + seed): axe clean (no serious or critical; no moderate or minor either), one `main` and one `h1` everywhere, no control under 44 px on the phone and tablet; the first report-only run (647 passed, 2 failed on the tablet's ambiguous Search button, fixed in `pages.ts`) gave the target list above. Contact sheets read: the 11 new screens on the phone (light), the changed controls on the phone (dark) and tablet (light), four new screens on the desktop (light, dark): nothing cut off, the larger tap areas invisible, the Ignore chevron slightly wider, times in IST. No migration.
- Notes for the next phase:
  - Session D: Milestone F is complete for the agents. What follows is the owner's review: the deploy, the on-device checklist, the agent's decisions (§1 says where), then a feedback round that takes items from IMPLEMENTATION_PLAN.md's "Milestone F follow-ups". README screenshots are regenerated with `pnpm screens` and `sips` as in Session D (only from `test-results/screens`, R10). Nothing else in the tree was changed by others during this session.
  - Session C for D: `pnpm screens` now fails on a missing `main`/`h1` and on a touch control under 44 px: give a small control `relative tap-target` (or `pointer-coarse:min-w-11`/`min-h-11`), or list it in `TARGET_EXEMPT` (`e2e/screens/structure.ts`) with a reason. Each run writes `test-results/screens-report/<project>/<page>.json` (the counts, the small controls, the moderate axe results) for contact-sheet work. `e2e/34-keyboard.spec.ts` is the keyboard journey (next free number 35). Nothing else in the tree was changed by others during this session.
  - Session B for C–D: type sizes can go through `cn()` now (no `clsx` workaround needed). Page sections use `SectionTitle`, cards `CardTitle`, grouped lists `GroupHeading`. Percentages through `percentText`, months through `lib/dates.ts`, signs on whole amounts through `wholeIsZero`/`signedAmount`. Investments' button is **Add instrument** (specs scope the submit to the dialog); ⌘K's **Paste messages**; error states say **Retry**. `e2e/33-states.spec.ts` uses `page.route` in a fresh context; the keyboard spec of Session C takes the next number (34). Nothing else in the tree was changed by others during this session.
  - Session A for B–D: new lazy panels go through `components/lazy-panels.tsx` (the props of the real panel; mounted from the first opening on). `pnpm build` now fails above a budget: raise one only with a reason, in `scripts/check-bundle.mjs` and DESIGN §24. `/api/summary` is gone: API tests that need balances read `/api/accounts`, month totals `/api/spending` or `/api/reports`. E2E and screens are unchanged by this session; nothing else in the tree was changed by others during it.
- Owner verified on:

---

## Changelog

| Date | Change |
|---|---|
| 2026-12-21 | First version: the owner's feedback (§2), audit (§3), principles (§4), target structure (§5), design system (§6), decisions (§7), risks (§8), phases U0–U16 with research notes in `docs/ux/research/` |
| 2026-12-23 | U16 🔍 (Session D): Milestone F built and awaiting the owner's review (U0–U16 🔍, U3 🟨); §1 gains the owner's summary (what to verify, where the agent's decisions are); the follow-ups moved to IMPLEMENTATION_PLAN.md |
| 2026-12-24 | U8b added and built, 🔍 (SPEC v0.62): Confirm saves the open form, and asks about possible duplicates |
