# MoneyManager: Implementation Plan

| | |
|---|---|
| **What this is** | The build plan: phases in order, each with what you get, your action items, an agent checklist and a test to verify it |
| **Read with** | [SPEC.md](SPEC.md) (what and why: the source of truth) · `DESIGN.md` (how it's built; created in Phase 1) · [UX_PLAN.md](UX_PLAN.md) (Milestone F, the UX overhaul: phases U0–U16) |
| **Last updated** | 2026-12-23 |
| **Current phase** | Phase 8 🟨 (started 2026-12-19; planned in SPEC v0.14). Phase 7 ✅ 2026-12-18, in production. **Milestone F built** (U0–U16 🔍; U3 🟨 waiting on the iPhone Drawer trial; logos added 2026-12-23), awaiting the owner's review: the on-device checklist is in [UX_PLAN.md](UX_PLAN.md) U16's completion record |

## How to read this document

It has two readers:

- **You, the owner.** In each phase, read **In plain words**, **🙋 Your actions** and **🧪 How you verify**. You can skip the agent checklists.
- **The AI agent.** Follow the **Rules for AI agents** (§3), then the phase's checklist, the Definition of Done (§4) and the completion record.

| Marker | Meaning |
|---|---|
| 🙋 | Something **you** must do or decide. The agent stops and asks you when it reaches one. |
| 🤖 | Work for the AI agent |
| 🧪 | How to check that the phase was done correctly |
| ⚠️ | A known risk or gotcha |
| `[ ]` / `[x]` | Checklist item open / done. The agent ticks items as it goes, so a later session can pick up where the last one stopped. |

**Status values:** ⬜ Not started · 🟨 In progress · ⏸️ Waiting on owner · 🔍 Ready for your review · ✅ Done (you verified it)

---

## 1. Status dashboard

| Phase | Name | Milestone | Size | Status | Verified on |
|---|---|---|---|---|---|
| 1 | Local MVP: accounts and expenses on your Mac | A | L | ✅ | 2026-12-17 (test suites) |
| 2 | Go live: Cloudflare, Google login, iPhone app, backups | A | M | ✅ | 2026-12-17 |
| 3 | Multi-currency and automatic exchange rates | B | M | ✅ | 2026-12-18 |
| 4 | Month-end close and tally | B | M | ✅ | 2026-12-18 |
| 5 | Import history from the cash sheet and the expense app | B | L | ✅ | 2026-12-18 |
| 6 | Reports and trends | B | L | ✅ | 2026-12-18 |
| 7 | Investments: holdings, trades, portfolio import | C | L | ✅ | 2026-12-18 |
| 8 | Automatic prices, Kite holdings check and net worth | C | M | 🟨 | |
| 9 | Inbox and SMS parsing (9a accounts ready for SMS, 9b the Inbox, 9c Make template) | D | M | 🟨 9a 🔍, 9b ✅, 9c ⬜ | |
| 10 | Automatic capture channels (10a–10c) | D | L | 🟨 10a ✅, 10b ✅, 10c ⬜ | 10a, 10b: 2026-12-21 |
| 11 | Statement import: framework, review and Reset balance (11a–11g) | D | L | 🔍 deployed 2026-12-24; the owner's check is open | |
| 12 | Statement parsers beyond the first (12a–12f) | D | S each | 🟨 12a–12c and 12e 🔍; 12d and 12f ⬜, waiting for the owner's statements | |
| 13 | Offline-first: offline entries with an outbox (13a–13e) | E | M | 🔍 | |
| 14 | Extras backlog | E | varies | ⬜ | |
| 15 | Owed: who owes you what, and money paid ahead (15a–15f) | E | M | 🔍 built 2026-12-24; the owner's check is open | |
| U0–U16 | UX overhaul: its own dashboard and phases in [UX_PLAN.md](UX_PLAN.md) §1 | F | varies | 🔍 built 2026-12-23 (U0–U16 🔍; U3 🟨: the Drawer trial); deploys and on-device checks open | |

**Size:** **S** about one agent session · **M** one or two sessions · **L** several sessions.

**What changes for you after each milestone**

| Milestone | Done after | What changes |
|---|---|---|
| **A. Use it every day** | Phase 2 | You record real expenses on the Mac and iPhone |
| **B. Replace the cash sheet** | Phase 6 | You stop updating the monthly cash sheet; history since 2020 is in the app |
| **C. Replace the portfolio sheet** | Phase 8 | You stop updating the portfolio sheet |
| **D. Automatic capture** | Phase 12 | Most expenses arrive by themselves; month end takes minutes |
| **E. Polish** | Phase 15 | Offline entry, who owes you what, and extras |
| **F. UX overhaul** | Phase U16 ([UX_PLAN.md](UX_PLAN.md)) | The app is designed for the iPhone and for the Mac separately: a spending-first Home with budgets, a faster Add, an Inbox that shows what will be recorded, a Wealth area (net worth, accounts, investments), Stats with drill-down, and a dataset of your decisions on bank messages |

---

## 2. How a phase runs

1. 🙋 Do the phase's **Before** actions, if it has any.
2. 🙋 Start a **fresh** agent session and paste:
   ```
   Read AGENTS.md, SPEC.md, IMPLEMENTATION_PLAN.md and DESIGN.md.
   Implement Phase <N> of IMPLEMENTATION_PLAN.md, following its "Rules for AI agents".
   Start by summarising what you will build in this phase and listing anything you need from me.
   ```
   (In Phase 1, AGENTS.md and DESIGN.md don't exist yet; the agent creates them.)
3. 🤖 The agent summarises the phase, asks its questions, marks the phase 🟨, and works through the checklist, ticking items as it goes.
4. 🤖 At each 🙋 item, it stops, explains exactly what you need to do, and waits (⏸️).
5. 🤖 When it's finished, it runs the automated checks, fills in the completion record, marks the phase 🔍 and gives you the verification steps.
6. 🙋 You run **🧪 How you verify**. If something fails, tell the agent what you saw (the steps, a screenshot, the error text). It fixes the problem within the same phase.
7. 🙋 When everything passes, tell the agent **"Phase N verified"**. It marks the phase ✅ with the date and suggests a commit message. You commit; the agent doesn't run git.
8. Only then start the next phase.

**Test data:** 🧪 steps that add test entries should be done in local dev (`pnpm dev`) unless the step says production. If you test in production, delete the test entries afterwards.

**Changing the plan:** if you or the agent want to change what gets built, update SPEC.md first (with changelog and decision-log entries), then this plan, then the code.

---

## 3. Rules for AI agents

Follow these in every phase.

**Scope**
- **R1.** Work on one phase: the one the owner names, otherwise the first phase that isn't ✅. Read the previous phase's completion record before starting.
- **R2.** Build only what the phase lists as in scope. Build nothing from later phases, even small things; if something seems needed early, ask. Don't remove or weaken existing behaviour without asking.
- **R3.** Later phases are outlined less precisely than early ones. If a checklist is too vague to execute, expand it in this file first, show the owner, then build.
- **R4.** If a task is wrong or impossible as written, stop and propose an alternative. Once the owner agrees, update SPEC.md first (changelog + decision log), then this plan, then the code.

**Owner actions and anything outward-facing**
- **R5.** At a 🙋 item, stop and ask. Give exact, numbered steps for anything the owner does in a dashboard or on the phone. Never pretend an owner step was done, and never skip one silently.
- **R6.** Ask before touching the cloud or the outside world: creating Cloudflare resources, deploying, production migrations or imports, creating tokens or secrets.
- **R7.** From Phase 2 on, run `pnpm db:backup` before any production migration or import.
- **R8.** For third-party steps (Cloudflare dashboard, Google Cloud console, iOS Shortcuts, Gmail), check the current official docs instead of relying on memory; these UIs change.

**Git, secrets and private data**
- **R9.** Never run git commands that change state (commit, add, push, pull, branch, checkout/switch, stash, reset, revert, merge, rebase, tag, …) unless the owner explicitly asks for that exact operation. Read-only git (status, diff, log) is fine. Leave changes in the working tree, list the changed files, and suggest a commit message.
- **R10.** Nothing from `data/` or `backups/` is ever committed, uploaded, published or pasted into another service. Committed test fixtures must be synthetic or fully masked. Tests that use the owner's real files read them from `data/` and are skipped when the files are absent.
- **R11.** Secrets go in `.dev.vars` (local, git-ignored) or `wrangler secret put` (production). Never put them in code, config files or logs.

**Engineering conventions**
- **R12.** TypeScript strict mode everywhere. All API input is validated with Zod schemas from `packages/core`. Errors use the shape `{ "error": { "code": "...", "message": "..." } }`.
- **R13.** Money is integer minor units plus a currency code. Never use floats for money. Exchange rates aren't money: convert only through the shared `convert()` function, with explicit rounding.
- **R14.** A transaction's `date` is the local calendar date (`YYYY-MM-DD`) shown on the SMS or statement; months come from it. Timestamps are UTC ISO strings.
- **R15.** Every user-data table has `id` (UUIDv7, which may be generated on the device), `created_at`, `updated_at` and `deleted_at`. Soft delete only. Accounts, categories and instruments are closed or archived, never deleted.
- **R16.** Business logic (balances, summaries, conversions, tally, holdings, parsing) lives in `packages/core` or `packages/parsers` as pure, unit-tested functions. API routes stay thin.
- **R17.** Never edit a migration that has already been applied; add a new one. Destructive schema changes need the owner's approval and a backup.
- **R18.** The web app reads and writes data only through hooks in `apps/web/src/data/`, never with `fetch` inside components, so the caching layer can change in Phase 13 without touching screens.
- **R19.** The Workers free plan allows about 10 ms of CPU per request or cron run. Heavy work (PDF parsing, imports, backups) runs in the browser or in local scripts, not in the Worker.
- **R20.** Prefer the simplest thing that meets the spec. Add a dependency only when it clearly saves work, and list new dependencies in the completion record.

**UI conventions**
- **R21.** Mobile-first and one-handed: main actions within thumb reach, tap targets of at least 44 px, the fewest fields possible, and smart defaults (today, last-used account, recent categories).
- **R22.** Consistent meaning: income green, expenses in the default text colour, transfers muted; amounts always show their currency. Follow the system light/dark mode. Ask for confirmation before destructive actions.

**Finishing a phase**
- **R23.** Before handing over, meet the Definition of Done (§4). If you can drive a browser, click through the owner's 🧪 steps yourself first. Then fill in the completion record, tick the checklist, set the status to 🔍 in the phase and in the dashboard, and give the owner the 🧪 steps.
- **R24.** Mark a phase ✅ only after the owner confirms verification, and record the date.

---

## 4. Definition of Done (every phase)

- [ ] Every checklist item is ticked, or deferred with a reason and a destination (a later phase, or the backlog in Phase 14).
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:e2e` and `pnpm build` pass.
- [ ] New logic has tests. Money, tally, FX and parsing logic has thorough unit tests.
- [ ] DESIGN.md describes the tables, endpoints, screens and jobs added or changed.
- [ ] README.md is updated if commands or setup changed.
- [ ] SPEC.md is updated if behaviour differs from it (changelog + decision log).
- [ ] No secrets or personal data are in tracked files.
- [ ] From Phase 2 on: the owner approved the production deploy, migrations were applied to production before deploying, and the deployed app works.
- [ ] The completion record is filled in.
- [ ] The owner ran **🧪 How you verify** and confirmed it (then ✅).

---

## 5. Your actions at a glance

Everything you'll need to do or provide, by phase, so you can prepare ahead.

| Phase | 🙋 What you do or provide |
|---|---|
| 1 | Install Node.js if the agent says it's missing. Optionally run `git init` yourself. Review the starter category list. |
| 2 | Choose your live start date and have that day's balances ready. Log in to Cloudflare from the terminal. Create a Google OAuth client and set up Cloudflare Access (the agent gives steps). Approve deploys. Install the app on your iPhone. Set up the weekly Mac backup. Enter your real accounts. |
| 3 | Confirm the base currency (INR) and the currencies you use. |
| 4 | Close your first real month. |
| 5 | ✅ Exported the cash sheet and the expense app into `data/import/` and answered the sheet questions (2026-12-18, SPEC v0.7). Review the category mapping and corrections in the dry run. Approve the production import. |
| 6 | ✅ Decided the savings rate, the Unaccounted chart and the extra scope (2026-12-18, SPEC v0.8). Review the charts and say which ones are useful. Approve the production migration and deploy. Try Download backup and a CSV export on the iPhone. |
| 7 | Export the portfolio sheet as .xlsx into `data/import/`. Confirm the mutual-fund code mapping. |
| 8 | Put your Kite Connect app's API key and secret into `.dev.vars` for a local test, and later into `wrangler secret put` (the agent gives steps). Log in to Kite once for the test. ✅ `other` accounts count in net worth at a value you provide (2026-12-19). Approve the deploys. |
| 9 | ✅ Message history exported into `data/sms/` (2026-12-20). Approve the 9a deploy. Then add your credit cards as accounts (SPEC Q1), your debit cards on their bank accounts, and each account's last 4 digits and the names on it. |
| 10 | Create a service token. Build the iPhone Shortcut (the agent gives steps). Turn on SMS forwarding to the Mac, grant Full Disk Access to the terminal app you run the sweep from, and enter the token in the sweep's menu. |
| 11–12 | ✅ Statements for HDFC bank, HDFC card, Mashreq (personal, business) and SBI put into `data/Statements/` (2026-12-23), and Axis bank (2026-12-24). Later: PNB and the Axis Flipkart card, as the Excel file the bank gives. Approve the migration and deploy, then import the real files yourself. |
| 13–14 | Pick which extras you want. |
| 15 | Review SPEC §6.2 *Owed*. Approve the migration and deploy. Approve the figures for the money already owed at go-live before they are written to production. Say who owes the amount in today's Lent account. |

---

# Milestone A: Use it every day

## Phase 1: Local MVP (accounts and expenses on your Mac)

**Status:** ✅ · **Milestone:** A · **Size:** L · **Depends on:** nothing

### In plain words
The first, basic version of the app, running only on your Mac, in your browser at `http://localhost:5173`. You can:
- add your bank accounts, credit cards, wallets and a "Lent" account, with their balances
- record expenses, income, transfers (including paying a card bill or lending money) and refunds, with categories
- see this month's spending by category and every account's balance
- close an account without losing its history

Nothing is online yet, and there's no login. The data lives in a local copy of the same kind of database the cloud version will use, so what works here works the same way online in Phase 2. Treat what you enter now as test data.

### 🙋 Your actions
- **Before:** nothing required. The agent checks whether Node.js is installed and tells you if you need to install it.
- **Optional:** run `git init` in the project folder yourself, so you can commit after each phase. The agent won't run git commands.
- **During:** review the starter category list the agent shows you, and reply with changes or "OK". You can edit categories in the app later.
- **After:** run 🧪 How you verify.

### Scope
**In:**
- Project skeleton (pnpm monorepo), local database, API and web app
- Accounts of every type (`bank`, `credit_card`, `wallet`, `cash`, `lent`, `other`), each with a currency; close and reopen
- Categories: starter set, add, rename, archive
- Transactions: `expense`, `income`, `transfer` (same currency only), `refund`. Card payments, lending and repayments are transfers between own accounts, offered as shortcuts in the UI.
- Home screen: this month's income and spending by category, account balances, recent transactions. Totals are shown **per currency** (no conversion yet).
- Usable on a phone-sized screen (tested in the browser for now)
- AGENTS.md, CLAUDE.md, DESIGN.md, README.md

**Out (later phases):** login and deployment (2) · PWA install and caching (2) · exchange rates and cross-currency transfers (3) · month-end close (4) · imports (5, 7) · charts (6) · investments (7) · SMS and statements (9–12) · offline entry (13).

### 🤖 Agent checklist

**A. Foundation**
- [x] 1.1 Check the toolchain: Node.js current LTS (22 or newer) and pnpm (via `corepack enable`). If either is missing, stop and give the owner install steps.
- [x] 1.2 Create the pnpm workspace following SPEC §7.3: `apps/web`, `apps/api`, `packages/core`, `scripts/`. Root scripts: `dev`, `build`, `test`, `typecheck`, `lint`, `format`, `db:migrate:local`, `db:seed:local`, `db:reset:local`.
- [x] 1.3 Shared config: strict `tsconfig` base, ESLint, Prettier, `.editorconfig`, `.nvmrc`.
- [x] 1.4 `.gitignore` covering at least `node_modules/`, `dist/`, `.wrangler/`, `.dev.vars`, `.env*`, `backups/` and `data/*` (but keep `data/README.md`, which explains what goes in `data/` and that it's never committed).
- [x] 1.5 `AGENTS.md`: a short guide for any AI agent. It points to SPEC.md, IMPLEMENTATION_PLAN.md and DESIGN.md, summarises §3's rules (especially R9–R22), and lists the commands. `CLAUDE.md` contains `@AGENTS.md`, so Claude Code loads the same rules.

**B. Core logic (`packages/core`)**
- [x] 1.6 Money utilities: minor-unit precision per currency (2 decimals for INR, AED, USD and most others; 0 for JPY and the like); parse user input ("1,234.50" → 123450); format with currency symbol and digit grouping (international `123,456` by default, matching the sheet; Indian `1,23,456` as a setting). Tests.
- [x] 1.7 Zod schemas and types: Account, Category, Transaction (types; `status` pending/confirmed/ignored, default confirmed; `source` manual/sms/email/statement/import, default manual), API inputs.
- [x] 1.8 Balance function: account balance = opening balance + the effect of each confirmed transaction (expense −, refund +, income +, transfer − on the source and + on the destination). Credit-card balances are negative when money is owed. Tests, including card payments and lending.
- [x] 1.9 Month summary function, per currency: income, spending (expenses − refunds), spending by category. Transfers are excluded. Tests proving transfers never count as spending.

**C. API and database (`apps/api`)**
- [x] 1.10 Hono app on Workers with a local D1 binding `DB` (wrangler config). `GET /api/health`.
- [x] 1.11 Drizzle schema and first migration: `accounts`, `categories`, `transactions`, `settings`, following R13–R15. Transactions also carry the SPEC §6.2 fields needed later, nullable until used: `original_amount`, `original_currency`, `base_amount`, `fx_rate`, `counter_account_id`, `counter_amount`, `merchant`, `ref_no`, `location`, `is_adjustment`, plus `status` and `source`. Migrations go in `apps/api/migrations` and are applied with wrangler.
- [x] 1.12 Seed script: starter categories (the SPEC §6.2 list, plus sub-categories where useful) and the system categories "Uncategorized" and "Unaccounted". 🙋 Show the list to the owner before finalising it.
- [x] 1.13 Endpoints:
  - Accounts: `GET /api/accounts`, `POST /api/accounts`, `PATCH /api/accounts/:id`, `POST /api/accounts/:id/close`, `POST /api/accounts/:id/reopen` (no delete)
  - Categories: `GET /api/categories`, `POST /api/categories`, `PATCH /api/categories/:id` (rename, archive)
  - Transactions: `GET /api/transactions?month=YYYY-MM&accountId=&categoryId=&type=&q=`, `POST /api/transactions`, `PATCH /api/transactions/:id`, `DELETE /api/transactions/:id` (soft delete)
  - Summary: `GET /api/summary?month=YYYY-MM` (month totals per currency, by category; account balances)
  - Settings: `GET /api/settings`, `PATCH /api/settings`
- [x] 1.14 Validation rules: amount > 0 (the direction comes from the type); expense, income and refund need a category; a transfer needs two different accounts in the same currency (cross-currency arrives in Phase 3, so return a clear error); no new transactions on closed accounts (existing ones stay editable); no transaction dated before its account's opening date (SPEC §6.1).
- [x] 1.15 API tests (e.g. with `@cloudflare/vitest-pool-workers`): CRUD, validation errors, closing an account keeps its transactions, summary figures.

**D. Web app (`apps/web`)**
- [x] 1.16 Vite + React + TypeScript + Tailwind CSS + shadcn/ui + React Router + TanStack Query. In dev, Vite proxies `/api` to the local Worker, and `pnpm dev` starts both.
- [x] 1.17 All data access goes through hooks in `src/data/` (R18).
- [x] 1.18 Layout: mobile-first. On narrow screens, a bottom tab bar (Home · Transactions · ➕ Add · Accounts · More); on wide screens, a sidebar.
- [x] 1.19 Home: month picker (default: current month); income and spending per currency; spending by category (sorted list with simple bars); account balances; last 10 transactions.
- [x] 1.20 Add / edit transaction: type switch (Expense · Income · Transfer · Refund), plus shortcuts "Pay card bill" and "Lend / Get repaid" that prefill a transfer. Numeric amount input (`inputmode="decimal"`), category grid (recently used first), account picker (last used preselected), date (default today), optional merchant and note. A typical expense should take a few seconds.
- [x] 1.21 Transactions: list grouped by day for the chosen month; filter by account, category and type; search merchant and note; tap to edit; delete with confirmation.
- [x] 1.22 Accounts: active accounts with balances; closed accounts in a collapsed section; add/edit form (name, type, institution, currency, last 4 digits, opening balance and date); close and reopen.
- [x] 1.23 More → Categories (add, rename, archive) and Settings (base currency, shown but not yet used; digit grouping).
- [x] 1.24 Empty, loading and error states everywhere; clear form validation messages.

**E. Docs and wrap-up**
- [x] 1.25 README.md: prerequisites, setup, commands.
- [x] 1.26 DESIGN.md (new): folder structure, tables and columns, endpoints, screens, how balances and summaries are calculated, key implementation decisions.
- [x] 1.27 Definition of Done (§4), completion record, status 🔍.

### 🧪 How you verify
1. In the project folder, run `pnpm install`, then `pnpm dev`. Open `http://localhost:5173`.
2. Add four accounts: **HDFC** (bank, INR, opening 100,000) · **HDFC Card** (credit card, INR, opening −5,000) · **Mashreq** (bank, AED, opening 2,000) · **Lent** (lent, INR, opening 0).
3. Add an expense of ₹450, category Food, paid with HDFC Card → the card shows **−5,450**, and Home shows **₹450** under Food.
4. Add income of ₹90,000 (Salary) into HDFC → HDFC shows **190,000**.
5. Use **Pay card bill**: ₹5,450 from HDFC to HDFC Card → the card shows **0**, HDFC shows **184,550**, and Home spending is **still ₹450**. *(This is the key check: paying the card bill isn't counted as spending a second time.)*
6. Use **Lend**: ₹1,000 from HDFC to Lent → Lent shows **1,000**; spending doesn't change.
7. Add an expense of AED 50 on Mashreq → Home shows spending as **₹450** and **AED 50** separately.
8. Close Mashreq → it disappears from the account picker on Add, but the AED 50 expense is still in Transactions. Reopen it → it's back.
9. Stop `pnpm dev` (Ctrl+C) and start it again → all your data is still there.
10. Make the browser window narrow (or use Chrome's device toolbar) → every screen is usable at phone size.

### Completion record
*(Filled in by the agent at the end of the phase.)*
- **Completed on:** 2026-12-17 (ready for owner verification)
- **What was built (key files):**
  - Workspace: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `eslint.config.js`, `.gitignore`, `AGENTS.md`, `CLAUDE.md`, `README.md`, `DESIGN.md`, `data/README.md`
  - `packages/core/src/`: `money.ts`, `dates.ts`, `schemas.ts`, `balance.ts`, `summary.ts`, `validate.ts`, `categories.ts`, `errors.ts`, `ids.ts` (+ 89 unit tests)
  - `apps/api/`: `wrangler.jsonc`, `src/db/schema.ts`, `migrations/0000_init.sql`, `src/db/seed.ts`, `scripts/{seed,reset-local}.ts`, `src/routes/*.ts`, `src/lib/*.ts` (+ 29 API tests in the Workers runtime)
  - `apps/web/src/`: `data/*` (API hooks), `routes/*` (Home, Transactions, Add/Edit, Accounts, More, Categories, Settings), `components/*`, `lib/*` (+ 10 helper tests)
  - `e2e/`: 27 Playwright end-to-end tests (owner's 🧪 steps, transactions, categories and settings, phone layout), `playwright.config.ts`, `apps/api/scripts/e2e-server.ts`
  - Checks at hand-over: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` (128 tests), `pnpm test:e2e` (27 tests, run twice), `pnpm build`: all pass
- **New dependencies:** runtime: hono, @hono/zod-validator, drizzle-orm, zod, uuid, react, react-dom, react-router, @tanstack/react-query, radix-ui, lucide-react, sonner, class-variance-authority, clsx, tailwind-merge. Dev: wrangler, drizzle-kit, @cloudflare/vitest-plugin, vitest, @playwright/test (uses the installed Chrome; no browser download), tsx, vite, @vitejs/plugin-react, tailwindcss, @tailwindcss/vite, tw-animate-css, typescript, eslint (+ typescript-eslint, react-hooks, react-refresh), prettier, globals, @types/*. Full list and reasons in DESIGN.md §9.
- **Deviations from this plan (and SPEC updates):**
  - SPEC v0.3: transactions dated before an account's opening date are rejected (owner's decision); Q10 resolved (two-level starter categories).
  - API tests use `@cloudflare/vitest-plugin`, the renamed successor of `@cloudflare/vitest-pool-workers`; the workspace uses Vitest 5.
  - pnpm 10.34 is pinned (the Corepack in Node 24.1 can't launch pnpm 12); TypeScript 6.0 (typescript-eslint doesn't support 7 yet).
  - shadcn/ui-style components were written by hand on `radix-ui` (the shadcn CLI init stopped at an interactive prompt).
  - "Lend / Get repaid" is two shortcut buttons, "Lend" and "Get repaid".
  - Small API additions: `GET /api/transactions/:id`, a `limit` query parameter, and `balance` on each account in `GET /api/accounts`.
  - Added an end-to-end suite (owner's request) that runs 🧪 steps 2–9 through the real UI in Chrome, plus the phone layout's functions (step 10, functional only: no visual review). The Definition of Done (§4) now includes `pnpm test:e2e`.
  - The E2E suite found a bug, now fixed: two quick filter or month changes could overwrite each other in the URL (for example, "Clear filters" followed at once by picking an account). All URL updates now go through `apps/web/src/lib/use-url-params.ts`.
- **Known issues / follow-ups:**
  - The web bundle is one ~600 kB chunk (Vite warns). Consider route-level code splitting with the PWA work in Phase 2.
  - Balances sum all confirmed transactions in the Worker; if Phase 5's history import makes this slow, move the sums into SQL (DESIGN.md §4).
  - `PATCH /api/accounts/:id`, `/close` and `/reopen` return the account without `balance` (the UI refetches the list).
- **Notes for the next phase:**
  - `wrangler.jsonc` has a placeholder `database_id`; replace it when the production D1 database is created. Re-run `pnpm --filter @mm/api cf-typegen` after changing `wrangler.jsonc`.
  - `scripts/seed.ts` refuses anything but `--local`; add a guarded `--remote` mode for production seeding.
  - The web app is a separate Vite build (`apps/web/dist`); Phase 2 must serve it as Worker static assets with a single-page-app fallback.
  - All data access goes through `apps/web/src/data/` (ESLint blocks `fetch` elsewhere): add the persisted query cache and session-expiry handling there.
- **Owner verified on:** 2026-12-17. The owner accepted the phase on the automated suites (unit, API, E2E) and will do the manual 🧪 walkthrough later, once all phases are built.

---

## Phase 2: Go live (Cloudflare, Google login, iPhone app, backups)

**Status:** ✅ · **Milestone:** A · **Size:** M · **Depends on:** Phase 1

### In plain words
The app goes online at a private address like `https://money-manager.<your-name>.workers.dev`, protected by Google login so that only your Google account can open it. You install it on your iPhone home screen like an app. When you open it, your data shows instantly from a copy kept on the device, then refreshes. Every week your Mac saves a backup of the database to iCloud Drive. From the end of this phase, you record real expenses.

### 🙋 Your actions
**Before:**
- Choose your **live start date**, ideally the 1st of a month (e.g. 1 January 2027), and have each account's balance on that date ready. Starting on the 1st makes the month-end close (Phase 4) and the history import (Phase 5) line up cleanly. (SPEC Q11)
- *Deferred (SPEC v0.4): daily use starts only after all phases are built, so the start date and real balances wait until then. Phase 2 uses test data.*

**During** (the agent gives exact steps for each and waits):
1. Run `pnpm wrangler login` in the project folder and approve in the browser. ✅ 2026-12-17
   - *Order note: Google's OAuth client needs the Zero Trust team domain, so pick the team name (start of step 3) before step 2.*
2. In Google Cloud (your free project; no billing needed): create an OAuth consent screen and a **Web** OAuth client. Paste its client ID and secret directly into Cloudflare; don't send them to the agent. ✅ 2026-12-17 (separate project, so the existing YouTube project is untouched)
3. In Cloudflare Zero Trust: pick a team name, add Google as a login method, protect the app with an Access policy that allows only your email, and set the session length (suggested: 1 month, so the iPhone rarely asks you to log in). Give the agent the **team domain** and the **Application Audience (AUD) tag**; neither is secret.
   - ✅ 2026-12-17: team `techsergy` (shared by any app the owner protects later), Google as the only login method for this app, policy "Owner only" (owner's email). The Worker-level Access dialog caps the session at 7 days.
   - ⚠️ Cloudflare may ask for a payment method to activate the Zero Trust **Free** plan. The free plan isn't charged. If you'd rather not add a card, tell the agent. The only no-card alternative is app-level Google sign-in (more work for the agent); Access's one-time PIN is also part of Zero Trust, so it gets the same prompt.
4. Run `pnpm wrangler secret put OWNER_EMAIL` and type your Google email, so the app knows who is allowed in. ✅ 2026-12-17
5. Approve the agent's cloud actions: creating the production database, applying migrations, deploying. ✅ 2026-12-17
6. Install the app on your iPhone (steps in 🧪 below). ✅ 2026-12-17: login inside the installed app works (no login loop)
7. Install the weekly backup job on your Mac (the agent gives one command) and choose the backup folder (suggested: iCloud Drive › MoneyManager Backups). *(Deferred to go-live, SPEC v0.4: the job is built and tested; production holds only test data until then.)*

**After:** run 🧪, then enter your real accounts with their opening balances as of your start date. *(Deferred until daily use; see SPEC v0.4.)*

### Scope
**In:** production D1 database; the Worker serving the web app and the API; Access login plus a JWT check in the Worker; PWA install (icon, full screen); persisted data cache; session-expiry handling; deploy, log and backup commands; weekly Mac backup; setup guides in `docs/setup/`.

**Out:** offline entry (13) · push notifications (10c) · scheduled jobs (3) · custom domain (14).

### 🤖 Agent checklist

**A. Check before building**
- [x] 2.1 Re-check Cloudflare's current free limits (Workers, D1, Access, Workers AI, R2) and the current steps for protecting a `workers.dev` URL with Access. Update SPEC §7.7 if anything changed. Tell the owner up front about any payment-method prompt.

**B. Production setup** (🙋 ask before each cloud action)
- [x] 2.2 Wrangler configuration for local and production: `ENVIRONMENT`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, and `OWNER_EMAIL` as a secret.
- [x] 2.3 Create the production D1 database, apply the migrations, seed the categories.
- [x] 2.4 The Worker serves the built web app as static assets with a single-page-app fallback; `/api/*` goes to Hono.

**C. Login and security**
- [x] 2.5 Middleware that verifies `Cf-Access-Jwt-Assertion` on every `/api` request: signature against the team's public keys (cached), `aud`, `iss`, expiry, and email equal to `OWNER_EMAIL`. Otherwise, respond 401 with JSON.
- [x] 2.6 Local development skips the check only when `ENVIRONMENT=development` (set in `.dev.vars`). Production can never skip it.
- [x] 2.7 Tests: valid token, wrong audience, expired token, wrong email, missing header in production, bypass only in development.
- [x] 2.8 Step-by-step guides with the current UI steps: `docs/setup/google-oauth.md`, `docs/setup/cloudflare-access.md`, `docs/setup/iphone-install.md`. Walk the owner through them.

**D. The app on the phone**
- [x] 2.9 PWA via vite-plugin-pwa: manifest (name "MoneyManager", short name "Money", 192 and 512 px icons plus a 180 px Apple touch icon, standalone display, theme colour), iOS meta tags, and safe-area padding for the notch and home bar.
- [x] 2.10 The service worker caches the app shell only, never `/api` responses. When a new version is deployed, show "New version available — Reload".
- [x] 2.11 Persist the TanStack Query cache to IndexedDB: data shows instantly on open and refreshes in the background, with an "Updated N min ago" indicator and pull-to-refresh or a refresh button.
- [x] 2.12 Offline: reading cached data works; saving shows a clear "You're offline — try again when connected" message (offline entry comes in Phase 13).
- [x] 2.13 Session expiry: if an API call gets a redirect, HTML or 401 instead of JSON, show "Session expired — Log in again", which reloads the app to trigger the Google login.

**E. Operations**
- [x] 2.14 Commands: `pnpm deploy` (build and deploy; warns if production migrations are pending), `pnpm db:migrate:remote`, `pnpm db:backup` (exports the production database with `wrangler d1 export` to `backups/YYYY-MM-DD.sql`), `pnpm logs` (`wrangler tail`).
- [x] 2.15 Weekly Mac backup: in `scripts/mac/`, a launchd job and an install/uninstall script that run the backup weekly into the owner's chosen folder and keep the last 12 files. Document it in README.
- [x] 2.16 🙋 Deploy with the owner's go-ahead; confirm `/api/health` works through the login.
- [x] 2.17 Check the iPhone login with the owner **early**, by logging in inside the installed app. ⚠️ Installed iOS web apps sometimes don't keep the login cookie after the Google redirect. If the owner gets a login loop, record what happens and propose fixes in this order: a longer Access session; using the app from a Safari tab; app-level Google sign-in. Agree on one with the owner, and update SPEC if the approach changes.
- [x] 2.18 DESIGN.md (environments, deployment, auth, caching, backups), README, Definition of Done, completion record.

### 🧪 How you verify
1. Open the app address in a **private** browser window → a Google login appears → log in with your account → the app opens.
2. Try a **different** Google account → access is denied.
3. In Terminal, run `curl -i https://<app address>/api/accounts` → you **don't** get account data (you get a redirect to the login page, or 401/403).
4. On the iPhone, in **Safari**: open the address → log in → Share → **Add to Home Screen**. Open it from the icon → it opens full screen, without Safari's address bar.
5. Add an expense on the iPhone → refresh on the Mac → it's there.
6. Close and reopen the iPhone app → your data appears immediately, then refreshes.
7. Turn on Airplane Mode → the app still opens and shows your data; saving shows the offline message.
8. Run `pnpm db:backup` → a new file appears in `backups/`. Run `launchctl list | grep -i money` → the weekly job is listed. *(The `launchctl` part is deferred to go-live with the job's install.)*
9. Enter your real accounts with opening balances as of your start date. 🎉 **Milestone A:** start using it daily. *(Deferred until all phases are built; see SPEC v0.4.)*

### Completion record
- **Completed on:** 2026-12-17 (ready for owner verification)
- **What was built (key files):**
  - Production: D1 `money-manager` (WEUR), migrated and seeded; Worker `money-manager` serving the web app (static assets, SPA fallback) and `/api/*`, at `money-manager.<subdomain>.workers.dev`, preview URLs off. Cloudflare Access (team `techsergy`, policy "Owner only", Google only, 7-day session); Google OAuth client in a separate Google Cloud project; `OWNER_EMAIL` secret.
  - API: `apps/api/src/lib/access.ts`, `auth.ts` (JWT check on `/api/*`, dev bypass only for localhost), `src/env.ts`, `wrangler.jsonc` (assets, vars), `.dev.vars.example`; `UNAUTHORIZED` error code in `packages/core/src/errors.ts`; tests `apps/api/test/auth.test.ts` (15).
  - Operations: `apps/api/scripts/{deploy,migrate-remote,backup,seed,wrangler}.ts`; root commands `deploy`, `db:migrate:remote`, `db:seed:remote`, `db:backup`, `logs`, `wrangler`; weekly backup `scripts/mac/{install-backup,uninstall-backup,backup}.sh` (tested, install deferred).
  - Web: PWA (`vite.config.ts`, icons from `apps/web/scripts/generate-icons.mjs`, iOS meta in `index.html`); `src/data/{api,persist,session,sync-status,query-client}.ts`; `src/components/app-status.tsx` (sync indicator, session-expired and update banners); `main.tsx` (persisted cache, refresh after restore); screens show errors only on `isLoadingError`; unit tests `src/data/{api,sync-status}.test.ts` (8).
  - E2E: `e2e/05-cache-offline-session.spec.ts` (4).
  - Docs: `docs/setup/{google-oauth,cloudflare-access,iphone-install}.md`; DESIGN.md §2, §6–§13; README.
  - Checks at hand-over: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` (154: 89 core, 21 web, 44 API), `pnpm test:e2e` (31), `pnpm build`: all pass. Deployed version `009e55b3`.
- **New dependencies:** runtime: `jose`, `@tanstack/react-query-persist-client`, `@tanstack/query-async-storage-persister`, `idb-keyval`, `workbox-window`; dev: `vite-plugin-pwa`. `@tanstack/react-query` 5.108.7 → 5.108.8 (peer of the persist packages).
- **Deviations from this plan (and SPEC updates):**
  - SPEC v0.4: daily use starts only after all phases are built (the start date Q11, entering real accounts, 🧪 step 9 and installing the weekly backup move to go-live); free-tier figures re-verified (§7.7); the no-card fallback corrected (Access one-time PIN also needs Zero Trust; only app-level Google sign-in avoids the card).
  - Owner step order: the Zero Trust team name comes before the Google client (the client needs the team domain).
  - Access was set up with the Worker's own **Access** tab (2026 dashboard). Its session maximum is 7 days, not the suggested 1 month.
  - `pnpm deploy` is a built-in pnpm command, so the deploy command is **`pnpm run deploy`**. It **refuses** (rather than warns) while production migrations are pending.
  - `pnpm wrangler …` added at the root (the plan's `pnpm wrangler login` didn't work before it).
  - `OWNER_EMAIL` isn't in `secrets.required`: that blocked the first deploy. The Worker fails closed without it (tested).
  - Screens now keep cached data on screen when a background refresh fails (`isLoadingError` instead of `isError`); previously a failed refetch replaced data with an error state.
  - The owner ran 🧪 1–7 during the phase; 🧪 8's `launchctl` part is deferred with the backup install.
- **Known issues / follow-ups:**
  - One stale `index.html` from the first deploy (cached by the browser before the service worker existed) referenced replaced files and showed a blank page; a hard reload fixed it. If it ever recurs, add a `_headers` rule so `index.html` is never cached.
  - The web bundle is one ~620 kB chunk (Vite warns). Route-level code splitting is still open.
  - The weekly backup uses the `wrangler login` session, which can expire; a D1-only API token in the Keychain is documented as the sturdier option (README).
  - Production holds test data; clear it (backup + owner approval) at go-live.
  - Idea from the owner: an in-app "Download backup" button (works on the iPhone too). *(Scheduled in Phase 6, item 6.8; SPEC v0.8 §6.10.)*
  - Cached data on devices (IndexedDB) and backup dumps are unencrypted, as SPEC §7.4 and §6.10 accept.
- **Notes for the next phase:**
  - Production migrations: `pnpm db:migrate:remote` (backs up first), then `pnpm run deploy`. Re-run `pnpm --filter @mm/api cf-typegen` after changing `wrangler.jsonc` (e.g. cron triggers in Phase 3).
  - If API response shapes change (Phase 3 adds currencies and FX), bump `CACHE_VERSION` in `apps/web/src/data/persist.ts` so old device caches are discarded.
  - Local dev needs `apps/api/.dev.vars` (`ENVIRONMENT=development`); the E2E server and API tests set it themselves.
  - New endpoints are protected automatically (middleware on `/api/*`). Cron handlers (Phase 3) don't pass through it; they don't need to.
- **Owner verified on:** 2026-12-17. The owner ran 🧪 1–7; 🧪 8's `launchctl` part and 🧪 9 are deferred to go-live (SPEC v0.4).

---

# Milestone B: Replace the monthly cash sheet

## Phase 3: Multi-currency and automatic exchange rates

**Status:** ✅ · **Milestone:** B · **Size:** M · **Depends on:** Phase 2

### In plain words
The app fetches exchange rates every morning by itself. Your Mashreq AED balance and any foreign-currency card spends are converted to INR, so totals become one number, with the breakdown by currency one tap away. For a foreign spend you can record both "USD 20" and "₹1,712 actually charged". This phase also adds the first **scheduled job**, and a "System status" screen showing when each job last ran.

### 🙋 Your actions
- **Before:** confirm the base currency (**INR** assumed) and list the currencies you use (e.g. INR, AED, USD). (SPEC Q2) ✅ 2026-12-18: INR; INR, AED, USD
- **After:** run 🧪. The next day, check that the rate job ran by itself.

### Scope
**In:** current exchange rates (one per currency) and daily job; the rate stored on each transaction; foreign-currency spends; cross-currency transfers; base-currency totals; job log, System status screen and "Run now".

**Out:** month-end FX effect (4) · price jobs (8).

### 🤖 Agent checklist
- [x] 3.1 Schema: `fx_rates` (**one row per currency**: rate against USD stored precisely as a scaled integer, the rate's date, source; updated in place, no daily history; SPEC v0.5), `job_runs` (job, started_at, finished_at, status, message), and the `base_currency` setting. Transactions store the rate they used (`base_rate`).
- [x] 3.2 Rate fetcher (parsing in `packages/core`, fetching in the Worker). Primary: the free currency API on jsDelivr (USD base, includes AED and INR). Fallback: Frankfurter (ECB), with AED derived from USD at the fixed peg of 3.6725. Store only the currencies in use plus the base.
- [x] 3.3 Daily Cron Trigger (~01:00 UTC); a job dispatcher keyed by cron expression; every run logged in `job_runs`.
- [x] 3.4 Which rate (SPEC v0.5): the latest rate if at most 7 days old, shown on the form and editable; if there is none, fetch the latest once (e.g. a currency used for the first time); otherwise the owner enters the rate. Edits keep the transaction's stored rate unless the owner changes it. *(Replaces "historical rates on demand" and `pnpm fx:backfill`: built first, then removed as over-engineered. Phase 5 fetches month-end rates for history months itself. SPEC v0.7: history months use the owner's own rates from the sheet instead.)*
- [x] 3.5 One shared `convert(amountMinor, from, to, rates)` with explicit rounding (half away from zero), crossing via USD. Tests with known rates.
- [x] 3.6 On save, store each transaction's `base_amount` and the rate used; on edit, recompute from the stored (or newly entered) rate. *(No "Recalculate base amounts" action: rates are never re-derived.)*
- [x] 3.7 Add/edit form: a "Paid in another currency" toggle for the original amount and currency. The account amount is estimated from the rate and stays editable ("actual charged"), with a flag for estimated vs actual.
- [x] 3.8 Cross-currency transfers: enter the amount sent and the amount received; show the implied rate.
- [x] 3.9 Home and summaries in the base currency, with a per-currency breakdown. Account balances shown in their own currency plus the base equivalent at today's rate.
- [x] 3.10 More → System status: each job's last run, result and message, with a "Run now" button (protected endpoint). Document how to test scheduled jobs locally (`wrangler dev --test-scheduled`).
- [x] 3.11 Tests: conversion and rounding, fallback when the primary source fails (mocked), the latest/stale/owner-entered rate rule, rates kept on edit, summaries in the base currency.
- [x] 3.12 🙋 Deploy with approval. DESIGN.md, Definition of Done, completion record. *(Docs and record done; the production migration and deploy are deferred by the owner, see the completion record.)*

### 🧪 How you verify
1. More → System status → the exchange-rate job shows a successful run today. If it hasn't run yet, tap "Run now".
2. Your Mashreq balance shows an INR equivalent. Compare it with a Google search for "AED to INR"; it should be close (sources differ slightly).
3. *(Local test)* Add a USD 20 expense on an INR card, with ₹1,712 actually charged → spending shows ₹1,712, and the transaction details show USD 20.00.
4. *(Local test)* Transfer AED 1,000 from Mashreq to HDFC, with a realistic INR amount received → both balances change correctly, the implied rate is shown, and spending doesn't change.
5. The next day, System status shows the job ran again by itself.

### Completion record
- Completed on: 2026-12-18 (built and tested locally; commit `dca9910`).
- What was built (key files):
  - Core: `packages/core/src/fx.ts` (scaled rates, `convert`, `applyRate`, `impliedRate`, `isRateFresh`, `foreignSide`, `baseAmounts`, jsDelivr/Frankfurter parsers, AED peg); `summary.ts` `baseMonthSummary`; `validate.ts` (cross-currency transfers, original amounts); `schemas.ts` (`baseRate`, FX and jobs types).
  - API: migration `0001_phase3_fx.sql` (`fx_rates` one row per currency, `job_runs`, `transactions.base_rate`/`counter_base_amount`/`amount_is_estimate`); `src/lib/fx-sources.ts` (latest rates, fallback chain, fixture); `src/lib/fx.ts` (current rates, the rate rule `resolveBase`, `baseBalance`); `src/jobs/` (registry, `fx-rates` job, run log); `src/routes/fx.ts`, `jobs.ts`; base amounts in `transactions.ts`, `summary.ts`, `accounts.ts`; Worker entry split into `src/index.ts` (fetch + scheduled) and `src/app.ts`; Cron Trigger `0 1 * * *` in `wrangler.jsonc`.
  - Web: transaction form (Paid in another currency with estimate/actual, Received for cross-currency transfers, the rate line with Change rate and the required rate input), transaction row secondary line, Home totals in INR with By currency, "≈ ₹" balances, More → System status (`routes/system-status.tsx`), hooks `data/fx.ts`, `data/jobs.ts`.
  - Tests: core `fx.test.ts` (+ summary, validate), API `test/fx.test.ts`, E2E `e2e/06-multi-currency.spec.ts` (+ 01, 02, 04 updated). Totals: 120 core + 21 web + 60 API unit/API tests, 36 E2E.
- New dependencies: none.
- Deviations from this plan (and SPEC updates):
  - The rate design changed during the phase at the owner's request (SPEC v0.5): no daily rate history; one current rate per currency, updated in place; each transaction stores the rate it was valued at; the owner enters the rate when none is at most 7 days old. A daily history, historical lookups on demand, `pnpm fx:backfill` and "Recalculate base amounts" were built first and removed. Migration `0001` was regenerated before reaching production; local databases that had the first version need `pnpm db:reset:local`.
  - Month-end rates for the Phase 4 tally are stored with each month's close (added to 4.1); Phase 5 fetches them per imported month (added to 5.6). *(SPEC v0.7: imported months take the owner's rates from the sheet instead.)*
  - The local cron URL is `/cdn-cgi/handler/scheduled` (the `/__scheduled` path is answered by the static-assets SPA fallback).
  - `transactions.fx_rate` (REAL, from `0000`) is unused; `base_rate` (integer) replaces it.
- Known issues / follow-ups:
  - Foreign transactions saved before Phase 3 have no base amount until opened and saved (Home shows the count). Production holds only test data.
  - A transfer between two foreign currencies (e.g. AED → USD) values its second side at the current rate on each save; rare, revisit if it happens.
  - The web bundle's existing ~620 kB chunk warning is unchanged.
- Notes for the next phase: Phase 4's FX effect = balances revalued at month-end rates − flows at their stored `base_rate`, plus the conversion difference of transfers (`counter_base_amount − base_amount`). Store the month-end rate per foreign currency with the close.
- Owner verified on: 2026-12-18. The owner reviewed the phase and accepted it, to revisit any issues later. Not yet in production: migration `0001` (`pnpm db:migrate:remote`, which backs up first), `pnpm run deploy` and a first Run now need the owner's approval. 🧪 1, 2 and 5 can be checked after that deploy.

---

## Phase 4: Month-end close and tally

**Status:** ✅ · **Milestone:** B · **Size:** M · **Depends on:** Phase 3

### In plain words
This is the heart of the app. Once a month, the **Close Month** wizard:
1. shows each account's balance as the app expects it from your recorded transactions
2. asks for the real balance from your bank app or statement
3. shows the gap per account ("HDFC: ₹2,300 unaccounted") and the overall tally: income, counted expense, invested, FX effect and unaccounted, plus your old sheet's figures (Total Cash, Total Reduction, Deficit, CashAsset Eq)
4. lets you fix gaps by adding forgotten transactions, or record whatever is left as "Unaccounted" so it shows in your reports
5. locks the month so it can't change by accident

### 🙋 Your actions
- **After:** run 🧪 with local test data. When your first real month ends, close it in production.

### Scope
**In:** actual-balance snapshots; the tally calculations; the wizard; the month summary page; locking.

**Out:** balances filled from statements (11) · history months (5) · investment market values (8).

### 🤖 Agent checklist
- [x] 4.1 Schema: `month_close` (month `YYYY-MM`, status open/locked, kind full/snapshot_only, totals, legacy metrics, notes, locked_at, unlock reasons), `account_snapshots` (month, account, actual closing balance, source manual/statement/import), and the **month-end rate per foreign currency** stored with the close (prefilled from the latest rate, or fetched for the month's last day, and editable; SPEC v0.5: there is no daily rate history).
- [x] 4.2 `packages/core/tally`: pure functions implementing **SPEC §6.4 exactly**, including its "Precise definitions" (opening balance rule, expected closing, per-account unaccounted, FX revaluation, conversion differences, FX effect, Total Cash, implied outflow, implied spend, counted expense, unaccounted spend) and the legacy metrics table.
- [x] 4.3 Tests: golden cases, including an old-sheet-style row with synthetic figures (400,000 + 85,000 − 465,000 = **20,000** Total Reduction; Deficit **−10,000**); credit cards; lending; FX gain and loss; a cross-currency transfer; and the identity "Σ per-account unaccounted (base) = overall unaccounted spend".
- [x] 4.4 API: `GET /api/months` (list with status and headline numbers), `GET /api/months/:month` (a live draft tally for an open month, stored figures for a locked one), `PUT /api/months/:month/snapshots`, `POST /api/months/:month/lock`, `POST /api/months/:month/unlock` (requires a reason, which is stored). Also (SPEC v0.6): `PUT /api/months/:month/rates` (edit the month-end and opening rates) and `POST /api/months/:month/adjustments` (record an account's gap as Unaccounted; the server computes the gap).
- [x] 4.5 Lock enforcement: creating, editing or deleting a transaction dated in a locked month returns 409 with a clear message. The UI shows a lock icon and offers "Unlock month".
- [x] 4.6 Wizard (works on the phone, best on the Mac): pick a month (default: last month) → enter actual balances (the expected balance shown beside each, with a "Matches" button that copies it) → review the tally → resolve gaps (jump to add a transaction for that account, or "Record gap as Unaccounted", which creates an adjustment as described in SPEC §6.2) → lock, with optional notes (like the sheet's Comments column).
- [x] 4.7 Months list and month summary page: tally, legacy metrics, category breakdown, notes.
- [x] 4.8 API tests for the lock rules. 🙋 Deploy with approval. DESIGN.md, Definition of Done, completion record. *(Tests, docs and record done; the deploy waits for the owner's approval, see the completion record.)*

### 🧪 How you verify
*(Local test data.)*
1. Make sure last month has a few transactions on HDFC. Start closing it, and enter HDFC's actual balance as **₹500 lower** than expected.
2. The wizard shows **HDFC: ₹500 unaccounted** and an overall unaccounted spend of **₹500**.
3. Choose "Record gap as Unaccounted" → unaccounted becomes **₹0**, and "Unaccounted ₹500" appears as a category in that month's spending.
4. Check one legacy number by hand: Total Reduction = last month's Total Cash + income − this month's Total Cash.
5. Lock the month → try to edit a transaction in it → you're blocked with a message. Unlock it (with a reason) → editing works again.
6. When your first real month ends, close it in production.

### Completion record
- Completed on: 2026-12-18 (built and tested locally; not committed).
- What was built (key files):
  - SPEC v0.6 (§6.4 precise definitions: accounts in a month, Total Cash vs `other` accounts, Net invested, month-end and opening rates, gaps and locking, the legacy metrics as the app reads them; decision log, changelog).
  - Core: `packages/core/src/tally.ts` (`computeTally`, `isTotalCashType`, `foreignCurrencies`, `gapAdjustment`, `lockBlockers`, the `MonthDetail`/`MonthListItem` response types); `dates.ts` `lastDayOfMonth`, `monthLabel`; `categories.ts` `SALARY_ID`, `INTEREST_ID`, `DIVIDEND_ID`; `schemas.ts` month inputs.
  - API: migration `0002_phase4_close.sql` (`month_closes`, `account_snapshots`, `month_rates`); `src/lib/months.ts` (tally loading, `ensureMonthRates`, `assertMonthsOpen`, `assertNoLockedFrom`, `monthDetail`); `src/lib/fx-sources.ts` `fetchRatesOn` (dated files); `src/routes/months.ts` (list, detail, snapshots, rates, adjustments, lock, unlock); lock checks in `routes/transactions.ts` and `routes/accounts.ts`.
  - Web: `routes/months.tsx` (months list, month summary), `routes/month-close.tsx` (wizard), `components/tally.tsx`, `components/month-lock.tsx`, `lib/gap-label.ts`, `data/months.ts`; More → Month close; Home "isn't closed yet" prompt; lock icon on transaction rows; read-only form with Unlock month in locked months; `?accountId=`, `?date=`, `?returnTo=` on Add.
  - Tests: core `tally.test.ts` (18) + schema and date tests; API `test/months.test.ts` (16); E2E `e2e/07-month-close.spec.ts` (3). Totals: 140 core + 21 web + 76 API unit/API tests, 39 E2E, all passing; typecheck and lint clean.
- New dependencies: none.
- Deviations from this plan (and SPEC updates):
  - Owner's decision (SPEC v0.6): until Phase 7, Net invested = transfers from Total Cash accounts into `other` accounts − transfers back. SIPs go to an "Investments" account of type Other; the sheet's "Wallets/Other" is a Wallet account.
  - Two endpoints beyond 4.4's list (added to 4.4): `PUT /api/months/:month/rates` and `POST /api/months/:month/adjustments` (the server computes the gap).
  - Month-end rates are prefilled from a dated source for the month's last day (latest rate as fallback); the first closed month also stores an opening rate per currency.
  - The wizard has three steps (Balances → Review and resolve → Lock); the month is picked from More → Month close or the Home prompt, which default to last month (`/months/close` redirects there).
  - A locked month also blocks changes to an account's opening balance or date that would alter it.
  - Fixed a Phase 1 bug found here: `PATCH /api/accounts/:id` without `openingBalance` reset it to 0 (`AccountUpdateSchema` kept the create schema's default). The web form always sent it, so it hadn't shown.
- Known issues / follow-ups:
  - "Ended" uses the Worker's UTC clock: from 00:00 to 05:30 IST on the 1st, last month still counts as current.
  - Frankfurter v1 (fallback source) is deprecated in favour of v2 but still served; move both fetchers to v2 when convenient.
  - Unlocking a month doesn't recompute later locked months; their stored figures stay as locked (by design: they never change silently).
  - The legacy metrics' formulas stay provisional until the full sheet is read in Phase 5 (Q4). *(Read on 2026-12-18: SPEC v0.7 corrects legacy Total Cash, Deficit and Passive Income; the code changes are Phase 5's items 5.1.1–5.1.5.)*
  - The web bundle's ~620 kB chunk warning is unchanged.
- Notes for the next phase: Phase 5 imports history months as `month_closes.kind = 'snapshot_only'` with `account_snapshots.source = 'import'`. The next month's legacy Total Cash and Asset Value are read from the previous locked close's columns, so imported months should be stored locked with those columns filled. *(SPEC v0.7: imported months use the owner's rates from the sheet, not `month_rates` fetched per month.)*
- Owner verified on: 2026-12-18. The owner accepted the phase; 🧪 1–5 are to be walked through later, and 🧪 6 waits for go-live. Not yet in production: migrations `0001` and `0002` (`pnpm db:migrate:remote`, which backs up first) and `pnpm run deploy` need the owner's approval.

---

## Phase 5: Import history from the cash sheet and the expense app

**Status:** ✅ · **Milestone:** B · **Size:** L · **Depends on:** Phase 4

### In plain words
Your monthly cash sheet since June 2020 and your phone expense app's history since October 2023 come into the app. Every month before go-live appears as an "Imported" month with the sheet's balances, figures and comments. From October 2023 the month also has every expense, by category, with trips as labels.

The import checks every month against the sheet's own numbers and won't finish if anything doesn't match. The only exceptions are the corrections you approved, which it lists separately. Until go-live you can re-run it whenever the sheets grow.

This phase also fixes the old-sheet figures (Deficit, Total Cash, Passive Income) that Phase 4 had worked out from the first two rows only, and adds labels.

> **Private data in this phase (R10).** Real amounts, months tied to them, trip names and category totals from your files never go into a tracked file. That covers code, tests, fixtures, docs, the completion record, commit messages and agent memory. They exist only in `data/import/`: the exported sheets, `import-config.json` (mapping and corrections), and the generated SQL and reports. Tests use synthetic data. The local-only check on your real files prints pass/fail counts, not amounts.

### 🙋 Your actions
- **Before:** ✅ Done on 2026-12-18. The three exports are in `data/import/`, and the sheet questions are answered (SPEC v0.7, §6.4 and §6.5).
- **During:**
  - Decide two small points; the agent asks when it reaches them, and SPEC is updated first.
    - (a) Can you change labels on transactions in a locked month? Labels never change totals. ✅ 2026-12-18: yes.
    - (b) Are imported months read-only, with no Unlock, so they change only when the import is re-run? ✅ 2026-12-18: no, they can be unlocked like live months; locking one again keeps the sheet's figures, and the import refuses to re-run while one is unlocked (SPEC v0.9).
  - Review the dry-run report: the category mapping (how many expenses land in each category), the corrections, and any month it flags.
- Approve the production deploy and the production import. The import runs after `pnpm db:backup`. At go-live it runs again on a cleared database.
- **After:** run 🧪.

### Scope
**In:** the corrected legacy metrics (SPEC v0.7); labels; the Property and Other categories; the cash-sheet and expense-app import (local first, then production); the verification report; imported months, imported expenses and the label filter in the UI.

**Out:** the portfolio sheet and investments (7) · charts and reports by label (6) · the go-live cut-over itself, when the last month's balances are entered split by real account (before daily use, SPEC §6.5).

### 🤖 Agent checklist

**5.0 Owner input**
- [x] 5.0.1 🙋 Owner's answers to questions (a)–(e) of the findings report: done in planning on 2026-12-18 and recorded in SPEC v0.7 (§6.4 legacy table, §6.5).
- [x] 5.0.2 🙋 Owner's decisions on labels in locked months and read-only imported months (Your actions, During). SPEC updated first. *(2026-12-18, SPEC v0.9: labels editable in locked months; imported months unlockable; re-runs use stable ids and upserts, soft-deleting rows that disappeared; balance history deferred to Phase 6, see 5.7.3.)*

**5.1 Legacy metrics fix** (`packages/core/tally`, SPEC §6.4 v0.7)
- [x] 5.1.1 Legacy Total Cash = Total Cash, including credit-card accounts. This applies to the current month and to the previous-month fallback.
- [x] 5.1.2 Deficit = Net invested + Counted expense − Implied outflow.
- [x] 5.1.3 Replace the single Passive income figure with two: **Realized** (Interest + Dividend income) and **Market gain** (Asset Value − previous Asset Value − Net invested). Update the `MonthDetail` response type and the readers of stored figures. Months already locked keep their stored figures until they're unlocked and locked again (Phase 4 rule). *(`normalizeStoredTally` reads a stored `passiveIncome` as the realized part; the new figures get their own columns in 5.2.1.)*
- [x] 5.1.4 Synthetic tests:
  - a plain month;
  - a month with card debt;
  - a month with interest and dividend income;
  - a month with an FX effect, checking Deficit = FX effect − Unaccounted spend;
  - updates to the Phase 4 tests whose expectations change (e.g. "card debt left out").
- [x] 5.1.5 The tally screen's legacy section shows the new Deficit, Realized passive income and Market gain. Update `e2e/07-month-close.spec.ts`.

**5.2 Schema and seed** (migration `0003`; never edit `0002`, R17)
- [x] 5.2.1 `month_closes`:
  - legacy columns: fixed income, other income, invested, extracted, the sheet's counted expense, realized passive income, market gain;
  - `combined_into` (the month a skipped month is combined into, or null);
  - `import_batch_id`.
- [x] 5.2.2 `import_batches`: kind, source file hashes, started/finished, counts, status.
- [x] 5.2.3 Nullable `import_batch_id` on `accounts`, `account_snapshots`, `month_rates`, `transactions` and `labels`.
- [x] 5.2.4 `labels` (name, unique case-insensitively among non-deleted labels) and `transaction_labels`. Standard columns (R15).
- [x] 5.2.5 An account flag that hides the balance, used by "Imported expenses".
- [x] 5.2.6 Seed the **Property** and **Other** expense categories with fixed ids (idempotent).
- [x] 5.2.7 Drizzle schema; DESIGN.md tables.

**5.3 Labels**
- [x] 5.3.1 Zod schemas in `packages/core`: label create; `labels` on transaction create/update and in transaction responses.
- [x] 5.3.2 API: `GET /api/labels`, `POST /api/labels`, labels on transaction create/update, and `GET /api/transactions?label=<id>`. Locked-month behaviour as decided in 5.0.2.
- [x] 5.3.3 Data hooks in `apps/web/src/data/labels.ts` (R18).
- [x] 5.3.4 The Add/Edit form has a label picker: choose an existing label or type a new one, with tap targets of at least 44 px (R21).
- [x] 5.3.5 Labels show on transaction rows, and the transactions list filters by label.
- [x] 5.3.6 API tests (create, attach, filter, soft delete) and an E2E test (add an expense with a label, filter by it).

**5.4 Import rules** (pure functions in `packages/core`, R16; they take plain rows and don't depend on any .xlsx library)
- [x] 5.4.1 Input types: a cash-sheet row (date, plus each cell's value and formula); an expense row (date-time, export account, category, note, INR amount, type, amount, currency).
- [x] 5.4.2 Row → month: a row dated early in M+1 is M's close; the first row is the starting point; a two-month row goes on the later month, and the skipped month is marked combined; placeholder rows come from the configuration.
- [x] 5.4.3 Columns → accounts, from the configuration. Each account starts at its first non-zero month. Mashreq: parse `=<AED amount>*<rate>` into the AED balance and that month's AED rate (an exact scaled integer, R13). Any other formula shape is an error.
- [x] 5.4.4 Month figures in minor units: take the sheet's values, recompute Total Cash, Total Reduction, Deficit, CashAsset Eq and Passive Income, and compare them (±₹1).
- [x] 5.4.5 Expense rows → `expense` or `refund`:
  - the original amount and currency;
  - the base amount from the INR column, with the rate = INR ÷ amount;
  - the local date;
  - balance corrections are skipped;
  - an unknown type is an error.
- [x] 5.4.6 Category mapping: an exact map plus keyword rules on the note. Anything unmapped goes to Other, and the counts are reported.
- [x] 5.4.7 Export accounts other than the main one (trip ledgers) become labels.
- [x] 5.4.8 Per-month adjustments, flagged as import adjustments and dated the month's last day:
  - Extracted Money → Gifts & donations;
  - Counted Expense − the export's total → Other, or a refund if negative;
  - months before the export: the whole Counted Expense → Other.
- [x] 5.4.9 Corrections from the configuration: add a Property expense (which changes that month's Counted Expense and Deficit), or move the non-itemised part to Property (totals unchanged).
- [x] 5.4.10 Output: one batch (accounts, snapshots, month closes, month rates, transactions, labels, adjustments) plus the verification results.

**5.5 Reader and command** (`scripts/import/`)
- [x] 5.5.1 Add an .xlsx reader that exposes formulas and cached values (e.g. `exceljs`), for scripts only. List it in the completion record (R20).
- [x] 5.5.2 Reader: the cash sheet's "Net Asset" tab → cash rows; the expense export → expense rows. It checks the headers and fails clearly if the layout changes.
- [x] 5.5.3 Configuration in `data/import/import-config.json` (git-ignored), validated with Zod: file paths, column → account, the category map and keyword rules, placeholder months, corrections. `scripts/import/import-config.example.json` is committed with synthetic values.
- [x] 5.5.4 `pnpm import:history --dry-run`: read → map → verify → write the report and the SQL into `data/import/out/`. Only a short summary goes to the terminal.
- [x] 5.5.5 Apply to the local database with `wrangler d1 execute --file` (no Worker CPU, R19). Imported rows have stable ids from their natural key; a run upserts them (clearing `deleted_at`) and soft-deletes the previous batch's rows that didn't come back (SPEC v0.9, R15). Recorded in DESIGN.md. It refuses any month that has a close not created by an import, and refuses to run while an imported month is unlocked; manual rows in imported months are kept and listed.
- [x] 5.5.6 `--remote`: a typed confirmation, then `pnpm db:backup` (R7), then apply to production.
- [x] 5.5.7 After applying, read counts and totals back from D1 and compare them with the batch.
- [x] 5.5.8 README.md: the command, the configuration file, and where outputs go.

**5.6 Verification report** (written by 5.5.4; it stays in `data/import/out/`)
- [x] 5.6.1 Per month: the sheet's figures against the recomputed ones (Total Cash, Total Reduction, Deficit, CashAsset Eq, Passive Income), ±₹1. Corrections listed separately, with their before and after.
- [x] 5.6.2 Per month: the category breakdown = Counted Expense + Extracted Money (+ corrections).
- [x] 5.6.3 Summary: months imported, combined months, accounts, expenses by category, currency and label, and the number of adjustments.
- [x] 5.6.4 Non-zero exit on any mismatch.

**5.7 Screens**
- [x] 5.7.1 Months list: an "Imported" badge; combined months shown as "Combined with ‹next month›".
- [x] 5.7.2 An imported month's page: the sheet's figures, comments, the category breakdown and Unaccounted (−Deficit). Unlock and Lock as for live months (5.0.2); locking an imported month keeps the sheet's figures.
- [x] 5.7.3 "Imported expenses" shows no balance and isn't offered in account pickers. *(An account's balance history moves to Phase 6's "account balance over time" chart, 5.0.2.)*
- [x] 5.7.4 The transactions list shows imported expenses with a source marker and filters by label.
- [x] 5.7.5 Data hooks only (R18); usable at phone size (R21).

**5.8 Tests**
- [x] 5.8.1 Synthetic `.xlsx` fixtures in `scripts/import/fixtures/` (committed):
  - a cash sheet with a two-month row, a placeholder row, an AED formula column and a card-netted column;
  - an expense export with AED and IDR rows, a refund, a balance correction and a trip ledger.
- [x] 5.8.2 Unit tests for every rule in 5.4, and for the reader.
- [x] 5.8.3 API tests: imported months are locked and served with the sheet's figures, unlocking and locking again keeps them, and labels change in locked months. The import's refusal of live and unlocked months is tested in `scripts/import`.
- [x] 5.8.4 E2E tests against a synthetic import in the E2E database: the Imported badge, a combined month, an imported month's page, the label filter.
- [x] 5.8.5 A local-only test that runs the full verification on the real files in `data/import/`, skipped when they're absent (R10). It prints counts only.

**5.9 Finish**
- [x] 5.9.1 `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:e2e` and `pnpm build` pass.
- [x] 5.9.2 Dry run, then the local import of the real files. The owner runs 🧪 1–6. *(2026-12-18: dry run 0 mismatches, 0 errors; imported into the local database twice, read-back matches; every imported month's live breakdown equals its stored spending (API check, counts only). The owner accepted the phase; 🧪 1–6 are to be walked through later.)*
- [x] 5.9.3 🙋 With approval: production migrations `0001`–`0003` (`pnpm db:migrate:remote`, which backs up first), `pnpm run deploy`, seeding the new categories, then `pnpm import:history --remote`. The owner runs 🧪 7. *(2026-12-18, run by the owner: backups taken, migrations through `0003` applied, deployed, seeded, one import batch applied; the agent checked production against the local import with read-only queries: 632 month, snapshot, rate and label keys identical.)*
- [x] 5.9.4 DESIGN.md, README.md, Definition of Done, the completion record (with no real figures), status 🔍. *(DESIGN.md §16 and README done; completion record filled in.)*

### 🧪 How you verify
1. The dry run shows **0 mismatches**, its corrections are exactly the ones you approved, and the category mapping looks right to you. Send the agent any month that doesn't match.
2. After the local import, open the first imported month, any month in 2023, every month with a correction, and the last imported month. Compare each with the sheet: balances, income, Total Reduction, Deficit, CashAsset Eq and comments.
3. The months list runs from June 2020 to the last sheet month with no gaps. The months you skipped in the sheet show as combined with the next month.
4. Open a month from 2025: its expenses are listed by category, and the categories add up to the sheet's Counted Expense + Extracted Money.
5. Filter transactions by one of your trip labels: the trip's expenses appear, and the foreign-currency ones show their INR amounts.
6. *(Local test data)* In a live month with a credit-card balance, the legacy Total Cash includes the card's debt, and Deficit = FX effect − Unaccounted.
7. After the production import, repeat step 2 for one month on the iPhone.

### Completion record
- Completed on: 2026-12-18 locally (built and tested; production steps 5.9.3 not done).
- What was built (key files):
  - SPEC v0.9 (labels in locked months, imported months unlockable, re-run rules; decision log, changelog).
  - Core: `tally.ts` (SPEC v0.7 legacy metrics, `normalizeStoredTally`, `MonthDetail.imported`, `LiveMonthDetail`); `categories.ts` (Property, Other with fixed ids); `schemas.ts` (labels, `hideBalance`); `imported-month.ts`; `import/` (config, cash-sheet, expenses, batch, ids, numbers).
  - API: migration `0003_phase5_import_labels.sql`; `routes/labels.ts`, `lib/labels.ts`, labels on transactions and `PUT /api/transactions/:id/labels`; imported months in `lib/months.ts` and `routes/months.ts`.
  - Web: label picker, chips and filter; Imported marker; imported-month page, badge and combined months (`routes/months.tsx`, `components/tally.tsx`); hidden-balance ledger on Accounts, Home and the form.
  - Script: `scripts/import` (`pnpm import:history`: reader, SQL, prechecks, apply, read-back, report), synthetic fixtures and `import-config.example.json`.
  - Tests: core 172, web 21, import 10 (one runs only with `data/import/`), API 87, E2E 46 (`08-labels`, `09-history-import`), all passing; typecheck, lint, format and build clean.
- New dependencies: `exceljs` (scripts only, reads formulas and cached values); `tsx`, `@types/node`, `vitest` in `scripts/import`.
- Deviations from this plan (and SPEC updates):
  - Hand-edited Passive Income cells are stored as the sheet has them (as market gain) and listed in the report, not replaced by the recomputed value. The owner confirms this at review.
  - The expense export's balance corrections have the type "Income Balance" (the config also accepts "Modified Bal."); both are skipped.
  - The trip-ledger label and the export's main account come from the data; the account and category names live only in the git-ignored config.
  - Imported closes store `figures_json = NULL`, with their figures in columns; `GET /api/months/:month` returns `tally: null` and `imported` for them.
- Known issues / follow-ups:
  - `wrangler d1 execute --file` isn't atomic: a failed apply leaves part of a batch, and running again fixes it (every statement is idempotent).
  - The real-data click-through (🧪 1–6) is the owner's; the agent checked it through the API with counts only.
  - Balance history for accounts moves to Phase 6 (5.7.3).
- Notes for the next phase: imported months have no `figures_json`; reports should read their columns (or `imported`) and treat combined months as part of the next month. Spending over all accounts includes the "Imported expenses" ledger.
- Owner verified on: 2026-12-18. The owner accepted the phase and ran the production steps (5.9.3) the same day; 🧪 1–6 on the real data and 🧪 7 on the iPhone are to be walked through later.

---

## Phase 6: Reports and trends

**Status:** ✅ · **Milestone:** B · **Size:** L · **Depends on:** Phase 5

### In plain words
Charts that answer "where is my money going?": income vs. spending each month with your savings rate, spending by category over time, your total cash (and cash plus investments) since 2020, how much went unaccounted each month, your top merchants and what each trip cost. Pick an account to see its balance month by month since 2020. Tap any bar to see the transactions behind it. Everything can be shown in AED as well as INR. You can export transactions and monthly summaries to CSV, and save a full backup from the app, on the Mac or the iPhone.

The exact rules (which figures, savings rate, drill-down, currency view, CSV format, backup) are in SPEC §6.9 and §6.10 (v0.8, updated in v0.10 for combined and edited imported months).

### 🙋 Your actions
- **Before:** ✅ Done on 2026-12-18 in planning: the savings rate, the Unaccounted chart's months and the extra scope (labels, account balance, currency view, Download backup) are decided (SPEC v0.8). ✅ After Phase 5 was built: combined months fold into the next month, and an edited imported month keeps the sheet's Savings (SPEC v0.10).
- **During:** approve the production migration (`pnpm db:migrate:remote`, which backs up first) and the deploy.
- **After:** run 🧪, and tell the agent which charts are useful and which aren't. Try Download backup and a CSV export on the iPhone.

### Scope
**In:** the Reports page with its controls, month figures and charts (SPEC §6.9); spending by label; an account's balance over time; the currency view and its rate cache; drill-down into the transactions list (date ranges); CSV export of transactions and monthly summaries; Download backup.

**Out:** budgets and recurring-payment detection (14) · net worth at market value and portfolio charts (7–8) · restoring a backup from inside the app (restore stays a wrangler command).

### 🤖 Agent checklist

**6.0 Start**
- [x] 6.0.1 🙋 Owner's decisions on the savings rate, the Unaccounted chart and the extra scope: done in planning on 2026-12-18 and recorded in SPEC v0.8 (§6.9, §6.10).
- [x] 6.0.2 Phase 5 is ✅ (in production). Read its completion record *(2026-12-18, when this checklist was updated; SPEC v0.10)*. What Phase 6 builds on:
  - Imported closes: `kind = snapshot_only`, `figures_json = NULL`, figures in columns (`income`, `counted_expense` = Counted + Extracted + corrections, `unaccounted_spend` = −Deficit, `total_cash`, `asset_value`, `invested`); `GET /api/months/:month` returns `tally: null` and `imported` (`importedMonthView` in `packages/core/src/imported-month.ts`).
  - Combined months: `combined_into` on the skipped month's close, no figures; the month page counts their transactions in the next month (`combinedFrom`).
  - Imported months can be unlocked (`status = open`) and keep their figures; the months list shows them either way.
  - Labels: `labels`, `transaction_labels` (both with `id`), `GET /api/transactions?label=`, labels in transaction responses.
  - "Imported expenses": type `other`, `hide_balance`, closed after the last imported month; its rows have `source = import`, adjustments flagged.
  - E2E: `09-history-import.spec.ts` imports the synthetic fixtures (months in **2019**) with `pnpm import:history --persist-to …`; re-runs are idempotent.
- [x] 6.0.3 Before writing chart code, load the `dataviz` skill, and check the current Recharts and shadcn/ui chart docs (the Recharts version and shadcn's support for it) (R8, R20). *Done: Recharts 3.11.3 (needs `react-is` as a peer with React 19); palette validated light and dark.*

**6.1 Report rules** (pure functions in `packages/core/src/reports.ts`, R16)
- [x] 6.1.1 `ReportQuerySchema` (Zod): `from` and `to` months with `from ≤ to`; optional `accountId`, `categoryId`, `labelId`, `currency`. Types `ReportResponse` and `ReportMonth`.
- [x] 6.1.2 `reportMonths()`: the SPEC §6.9 month figures from the close rows and the grouped transaction rows:
  - income, spending, Unaccounted recorded and unexplained, savings, net invested, Total Cash, CashAsset Eq;
  - kind (imported/live), status, combined-into, notes;
  - the savings rate in **basis points** (an integer), or null.
  - Imported months (v0.10): income, Total Cash and CashAsset Eq from the columns; spending live; savings = `income − counted_expense − unaccounted_spend` (the sheet's, fixed); unexplained = income − spending − savings. Figures and savings rate whether locked or unlocked.
  - Live months: unexplained = the stored `unaccounted_spend`; none, and no savings rate, while open.
- [x] 6.1.2a `reportMonthOf()`: maps a transaction's month to its report month, folding a combined month into the month it's combined into (v0.10). Used by every transaction total and by the drill-down ranges.
- [x] 6.1.3 Period totals by top-level category (by sub-category when a category filter is set), by merchant (trimmed, case-insensitive) and by label, plus the count of rows without a merchant.
- [x] 6.1.4 `fromBase(amount, rate, base, target)` in `fx.ts`: a base amount in another currency at a "1 target = x base" rate, in BigInt, rounded half away from zero (R13). The per-month conversion of every figure; period totals = Σ converted months.
- [x] 6.1.5 Synthetic tests:
  - imported (locked and unlocked), live locked, live open and combined months;
  - a combined month's transactions counted in the next month (charts, totals and the drill-down range);
  - an edited imported month: an added expense raises spending, lowers unexplained by the same amount, savings unchanged;
  - the recorded/unexplained split;
  - both savings identities: imported = ΔTotal Cash + Invested; live = ΔTotal Cash + Net invested − FX effect;
  - no savings rate when income ≤ 0 or a live month is open (an unlocked imported month keeps it);
  - live income and spending = `baseMonthSummary` for every month of a mixed fixture; imported spending = `importedMonthView().spending`;
  - conversion rounding, and period total = Σ converted months.
- [x] 6.1.6 The month page uses the same rule (SPEC §6.5, v0.10): `importedMonthView` returns unaccounted = income − spending − the sheet's savings, so the page and Reports agree after an edit. Update `imported-month.test.ts`, the API test and `e2e/09-history-import.spec.ts` if they change.

**6.2 Schema** (migration `0004`; never edit an applied one, R17)
- [x] 6.2.1 `report_rates`: `id`, `month`, `currency`, `rate` ("1 currency = x base" × 10¹⁰, the `month_rates` convention), `rate_date`, `source`, timestamps. System data like `fx_rates` (no `deleted_at`); unique `(month, currency)`.
- [x] 6.2.2 Drizzle schema; DESIGN.md tables.

**6.3 API**
- [x] 6.3.1 `GET /api/reports?from&to&accountId&categoryId&labelId&currency` → `ReportResponse`:
  - grouped queries in one `db.batch`: transactions by month × top-level category (`COALESCE(parent_id, id)`) × type, with the base-amount fallback and an unconverted count; merchants; labels; the month closes; snapshots when filtered by account;
  - it reads the closes' columns (including `combined_into`) and never parses `figures_json` (imported closes have none);
  - no balance series for accounts with `hide_balance` ("Imported expenses");
  - the payload stays small (R19).
- [x] 6.3.2 Currency view rates, in this order:
  1. the month's `month_rates` row;
  2. its `report_rates` row;
  3. for the ended months still missing, **one** Frankfurter time-series request (AED through the USD peg), stored in `report_rates` (check the current v1/v2 docs, R8);
  4. the latest rate for the current month (not stored).

  A month with no rate at all is listed in the response (`missingRates`); its figures are null rather than unconverted.
- [x] 6.3.3 `GET /api/transactions` gains `from` and `to` (dates), `kind=spending|income` (spending = expenses and refunds) and `merchant` (exact, case-insensitive), next to Phase 5's `label`.
- [x] 6.3.4 `GET /api/export/:table?after=&limit=` for the backup:
  - allowlisted tables only, ordered by `id` (every table has one): `settings`, `accounts`, `categories`, `labels`, `import_batches`, `transactions`, `transaction_labels`, `account_snapshots`, `month_closes`, `month_rates`, `fx_rates`, `report_rates`. Not `job_runs` (a log) or `d1_migrations` (the restore runs the migrations);
  - soft-deleted rows included;
  - at most 1000 rows per page;
  - 404 for any other table.
- [x] 6.3.5 *(The owner ran the production check after the deploy, 2026-12-18. Local part: an all-time report on the real import (every month since the sheet started) takes 9–14 ms wall time with 58 kB returned; the AED view's first load makes one rate request, about 6 s, then about 12 ms. The production CPU check remains.)* After the deploy, check the CPU time of an all-time report on production data in the Workers dashboard (R19); production already holds the full import. Time it locally on the real import first. If it's near the limit, split the endpoint.
- [x] 6.3.6 API tests (see 6.9.2).

**6.4 Web data layer** (R18)
- [x] 6.4.1 `data/reports.ts` (`useReport`) and a `reports` query key. Every transaction, month, account, category and label change invalidates `reports`.
- [x] 6.4.2 `data/export.ts`:
  - transactions for CSV, fetched month by month with at most 4 requests at a time (small responses);
  - the backup's table pages.
- [x] 6.4.3 Bump `CACHE_VERSION` if cached shapes change.

**6.5 Reports screen** (`/reports`)
- [x] 6.5.1 A lazy-loaded route chunk, so Recharts stays out of the main bundle (already ~670 kB after Phase 5). Chart primitives are written by hand in `components/charts.tsx` (`ChartCard`, legend, tooltip, table view; no shadcn chart wrapper). Reports chunk 471 kB; main bundle 683 kB (+9 kB for range mode, CSV and export code; no Recharts).
- [x] 6.5.2 Controls: period (Last 12 months · This year · All time · Custom from–to), filters (account, category, label), currency. All are kept in the URL through `lib/use-url-params.ts`. The account filter lists closed accounts too, "Imported expenses" included (it filters spending but has no balance chart).
- [x] 6.5.3 The SPEC §6.9 charts, each in a `ChartCard` with a **Table** toggle showing its exact figures (accessibility; the E2E tests read it):
  - income vs spending, and the savings rate as its own line chart (no dual axis);
  - spending by category over time (stacked, top 8 + "Everything else", since Other is a real category);
  - the period's category breakdown;
  - Total Cash and CashAsset Eq;
  - Unaccounted per month (recorded + unexplained);
  - top merchants;
  - spending by label;
  - the account's balance over time (with an account filter).
- [x] 6.5.4 Bars group by quarter when the period is longer than 24 months; lines stay monthly. While a filter is set, the month-figure charts are hidden.
- [x] 6.5.5 Drill-down: tapping a bar or point selects its month or quarter. A panel under the chart shows its figures and links at least 44 px tall (R21), which open the transactions or the month page as SPEC §6.9 says.
- [x] 6.5.6 Colours:
  - the period's top 8 categories coloured in category order (not by rank), so a filter doesn't repaint them; see the completion record;
  - `--chart-1…n` CSS variables with light and dark values;
  - Other in grey, income in green, Unaccounted in its own colour (R22).
- [x] 6.5.7 Imported months are marked in tooltips and tables. Combined months show as gaps with "Combined with ‹next month›"; their spending is in the next month. The current month is labelled "so far". The Home notice about unconverted transactions appears here too.
- [x] 6.5.8 Navigation: "Reports" in the sidebar, More → Reports, and a "Trends" link under Home's spending by category.

**6.6 Drill-down on the transactions list**
- [x] 6.6.1 Range mode: with `from`/`to` in the URL, a range chip (with a button that clears it) replaces the month picker. A drill-down into a month that has a combined month starts the range at the combined month's first day.
- [x] 6.6.2 The list honours `kind`, `merchant` and `label` from the URL.
- [x] 6.6.3 An **Export CSV** button exports what the list shows (the month or range, and the filters).

**6.7 CSV export** (`apps/web/src/lib/csv.ts`, pure, tested)
- [x] 6.7.1 The writer follows SPEC §6.10: BOM, CRLF, RFC 4180 quoting, `toDecimalString` amounts, `YYYY-MM-DD` dates, and the `'` prefix on text cells starting with `=`, `+`, `-` or `@`.
- [x] 6.7.2 Transactions columns: Date, Type, Account, To account, Amount, Currency, Received amount, Received currency, Original amount, Original currency, Amount in base, Rate, Category, Sub-category, Merchant, Note, Labels (separated by `;`), Source, Status, Adjustment, Id.
- [x] 6.7.3 Monthly summary columns, in the currency being viewed: Month, Kind, Status, Combined into, Income, Spending, Unaccounted recorded, Unaccounted unexplained, Savings, Savings rate %, Net invested, Total Cash, CashAsset Eq, Notes.
- [x] 6.7.4 File names: `moneymanager-transactions-<from>_<to>.csv` and `moneymanager-months-<from>_<to>.csv`. Downloaded as a Blob; check the iPhone's behaviour, with `navigator.share({ files })` as the fallback.

**6.8 Download backup**
- [x] 6.8.1 More → **Backup & export**: Download backup, Export all transactions (CSV), Monthly summaries (CSV).
- [x] 6.8.2 A pure SQL builder: `INSERT` statements per table in foreign-key order, with exact quoting, `NULL` and integers. It produces `moneymanager-backup-<date>.sql`.
- [x] 6.8.3 README.md: the restore steps (migrate an empty database, then `wrangler d1 execute --file`).

**6.9 Tests**
- [x] 6.9.1 Unit tests:
  - core: 6.1.5, `fromBase`, the SQL builder;
  - web `lib`: period parsing, top 8 + Other, quarter grouping, category colours, the CSV writer (quotes, commas, line breaks, formula prefix, BOM, negative amounts).
- [x] 6.9.2 API `test/reports.test.ts`:
  - every live month's figures = `GET /api/summary`;
  - a locked live month = its `GET /api/months/:month` tally;
  - synthetic imported months = their `GET /api/months/:month` `imported` view: income from the sheet, Unaccounted = −Deficit, a combined month folded into the next; an unlocked one keeps its figures; an added expense moves Unaccounted, not Savings;
  - the account, category and label filters; merchants; account balances;
  - the currency view: a stored rate; missing rates fetched with **one** stubbed request and stored; the current month at the latest rate;
  - 400s for bad periods and currencies;
  - the new transaction filters;
  - export paging with soft-deleted rows, and the table allowlist;
  - a **backup round trip**: export → SQL → a fresh migrated database → identical rows.
- [x] 6.9.3 E2E `e2e/10-reports.spec.ts` (`09` is Phase 5's import spec). Its `beforeAll` runs the same synthetic import as `09` (idempotent), and the tests pick a custom period or All time, because the fixture months are in 2019:
  - the period selector;
  - an imported month's figures and a combined month in the chart table = the months pages;
  - a live month's figures in the chart table = its month page;
  - the biggest category → exactly its transactions;
  - a label → its transactions; an account filter → its balance chart;
  - the AED view with the fixture rates;
  - both CSV downloads parsed (headers, rows, amounts, dates);
  - the backup download, with every table;
  - a pass at phone size (390×844).

**6.10 Finish**
- [x] 6.10.1 `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:e2e` and `pnpm build` pass. The main bundle doesn't grow; Recharts is only in the Reports chunk.
- [x] 6.10.2 🙋 *(Done by the owner on 2026-12-18; production confirmed to have no pending migrations.)* With approval: production migration `0004` (`pnpm db:migrate:remote`, which backs up first, R7) and `pnpm run deploy`. Then 6.3.5.
- [x] 6.10.3 DESIGN.md, README.md, Definition of Done, the completion record, status 🔍.

### 🧪 How you verify
*(The agent automates the functional checks first; these compare with your sheet and try the phone.)*
1. The Total Cash chart starts in June 2020 and has the same shape as the sheet's numbers.
2. Pick one live month: its income and spending in the charts equal its month summary page.
3. Tap the biggest category bar → you see exactly the transactions behind it.
4. The Unaccounted bars of imported months equal the sheet's Deficit with the sign flipped. A month after a skipped one: its spending = the sheet's Counted Expense + Extracted Money, and the skipped month shows as combined.
5. Tap one of your trip labels → its total, and its transactions.
6. Filter by HDFC → its balance line matches the sheet's HDFC column.
7. Switch to AED → for a month when you had Mashreq, Total Cash in AED = the INR figure ÷ that month's rate in the sheet.
8. Export both CSVs → they open in Numbers or Excel with correct amounts and dates.
9. Download a backup on the Mac and on the iPhone → the file is saved. (The agent's tests restore one into a fresh database and compare it.)
10. 🎉 **Milestone B:** you can stop updating the monthly cash sheet.

### Completion record
- Completed on: 2026-12-18. The owner applied migration `0004` to production and deployed (6.10.2).
- What was built (key files):
  - Core: `packages/core/src/reports.ts` (query schema, `reportMonthOf`, `buildReport`, conversion, period totals), `backup.ts` (`EXPORT_TABLES`, `backupSql`), `fx.ts` (`fromBase`, `parseFrankfurterSeries`, `monthEndQuotes`), `imported-month.ts` (v0.10 Unaccounted), `schemas.ts` (transaction drill-down filters).
  - API: migration `0004_phase6_report_rates.sql`; `src/lib/reports.ts`, `src/routes/reports.ts` (`GET /api/reports`), `src/routes/export.ts` (`GET /api/export/:table`), `src/lib/fx-sources.ts` (`fetchRateSeries`), `src/routes/transactions.ts` (from, to, kind, merchant).
  - Web: `routes/reports.tsx`, `routes/backup.tsx`, `components/charts.tsx`, `lib/report-view.ts`, `lib/csv.ts`, `lib/download.ts`, `lib/chart-format.ts`, `data/reports.ts`, `data/export.ts`; range mode and Export CSV in `routes/transactions.tsx`; navigation in `more.tsx`, `app-shell.tsx`, `home.tsx`; chart colours in `index.css`.
  - Tests: `packages/core/src/reports.test.ts`, more in `fx.test.ts` and `imported-month.test.ts`; `apps/web/src/lib/report-view.test.ts`, `csv.test.ts`; `apps/api/test/reports.test.ts`; `e2e/10-reports.spec.ts`. Totals: core 189, web 31, import scripts 10, API 99, E2E 55, all passing.
- New dependencies: `recharts` 3.11.3 and its peer `react-is` 19 (web; only in the lazy Reports chunk).
- Deviations from this plan (and SPEC updates):
  - The savings rate is its own chart, not a line on the income/spending bars: one axis per chart (dataviz rule).
  - Category colours: the period's top 8 categories get `--chart-1…8` in category order, and the rest fold into "Everything else" in grey. A fixed colour for every category would need more than 8 distinguishable hues. Within a period, filters don't repaint a category. The fold is called "Everything else" because "Other" is a real category (Phase 5).
  - A month with no rate in the viewed currency has null figures (and a notice) instead of unconverted ones, so totals never mix currencies.
  - Report rates use Frankfurter **v2** `/v2/rates` (one request for the whole range), with v1 `FROM..TO` as the fallback (docs checked 2026-12-18).
  - Chart primitives live in `components/charts.tsx` rather than a shadcn `ui/chart.tsx`.
  - The Backup page is lazy-loaded too. The main bundle grew 9 kB (range mode, CSV, export), not from Recharts.
  - No SPEC change was needed beyond v0.10.
- Known issues / follow-ups:
  - The months list headline for an *edited* imported month still shows the stored Unaccounted (−Deficit), while its month page and Reports use the v0.10 rule (income − live spending − the sheet's savings).
  - Bar-chart x-axes on a phone skip some month labels (Recharts' automatic interval); the Table view has every month.
- Notes for the next phase: `buildReport` takes per-month figures from the close columns. Phase 7–8 portfolio and net-worth charts can add series to `ReportMonth` and new cards to `routes/reports.tsx` (`ChartCard` with a Table view, `--chart-*` colours). `EXPORT_TABLES` must list every new table (in foreign-key order), or the in-app backup misses it.
- Owner verified on: 2026-12-18

---

# Milestone C: Replace the portfolio sheet

## Phase 7: Investments (holdings, trades, portfolio import)

**Status:** ✅ 2026-12-18, in production · **Milestone:** C · **Size:** L · **Depends on:** Phase 6

### In plain words
Your stocks and mutual funds come into the app from the portfolio sheet. The app keeps every buy and sell, and works out quantity, average price, invested amount, profit or loss, and each holding's share of the portfolio. These are the same columns as your sheet, without its errors (wrong share percentages, #DIV/0! cells). Buying through the app moves money from a bank into the investment without counting as spending, and dividends count as passive income. In this phase, prices come from the sheet or are entered by hand; Phase 8 automates them.

### 🙋 Your actions
- **Before:** export the portfolio sheet as **.xlsx**, with all tabs (including the per-stock tabs like `Eq_Infoedge`), into `data/import/`.
- **During:**
  - Confirm the agent's mapping of each mutual fund to its official AMFI scheme code, including the plan (Direct or Regular) and option (Growth or IDCW).
  - ✅ 2026-12-18: the findings report's questions were answered (SPEC v0.11): a trade ledger, with Kite as a check; sector corrections approved; Axis Small Cap is two folios (the older one inactive); Direct plans; closed positions, Paytm and the HDFC Sensex fund not imported; ITC Hotels' cost from the demerger split; totals matched with every MF row counted. Every fund is Direct plan, Growth option, both Axis Small Cap folios included; the Kite check moves to Phase 8.
- **After:** run 🧪.

### Scope
**In:** instruments, trades, prices (manual or from the sheet), holdings calculations, portfolio import, investment transactions, dividends, the portfolio screen.

**Out:** automatic prices and net-worth history (8) · XIRR and CAS import (14).

### 🤖 Agent checklist
- [x] 7.1 Read the .xlsx locally and write a findings report: the summary table's structure, what the per-stock tabs contain (buy history or not), the MF rows, and the totals to match. *(2026-12-18: report in `data/import/out/portfolio-findings.md` (private). Every held stock's tab has dated buy lots that reproduce Summary's quantity and average exactly; MF rows have units and average NAV only; the sheet's MF totals leave out two rows. 9 owner questions, (a)–(i), including trades vs snapshots, which SPEC §6.6 v0.7 must settle before 7.3.)*
- [x] 7.2 Propose the MF → AMFI scheme code mapping, from AMFI's scheme list. Every fund is Direct plan, Growth option (owner, 2026-12-18), including both Axis Small Cap folios. Cross-check each code by matching the sheet's cached NAV to AMFI's. 🙋 The owner confirms it. *(2026-12-18: proposed in `data/import/out/portfolio-findings.md` §11; 4 schemes, each NAV within 1% of Direct-Growth and far from Regular and IDCW. Confirmed by the owner on 2026-12-18. Folios: "Groww", plus "Earlier app" for the older, inactive Axis Small Cap folio.)*
- [x] 7.3 Schema: `instruments`, `folios` (platform or folio name, active flag), `trades` (folio; buy, sell, opening position, split/bonus and demerger adjustments; MF quantity may be pending), `prices` (date, price, source manual/sheet/api), and an instrument link on income transactions (dividends). Add the new tables to `EXPORT_TABLES` in foreign-key order. *(2026-12-18: migration `0005_phase7_investments.sql`, which rebuilds `transactions` and `import_batches` for their new CHECKs under `PRAGMA defer_foreign_keys`; checked on a copy of the local database and applied locally. Drizzle schema, `packages/core/src/investments.ts` (scales and enums), `EXPORT_TABLES`, DESIGN.md §3. The TypeScript transaction-type enum is widened in 7.6. Tests: `apps/api/test/investments-schema.test.ts`, covering the constraints and a backup list checked against the live schema.)*
- [x] 7.4 Holdings logic in `packages/core`, per folio and combined per instrument: quantity, weighted average cost, invested amount, realized P&L (average-cost method), unrealized P&L, growth %, and current and invested share (within the asset type and of the whole portfolio). A demerger moves cost at a given ratio for lots held on the record date; an MF buy with pending units counts at cost. Tests, including sells, splits/bonus, a demerger, pending units and zero-quantity holdings (no division by zero). *(2026-12-18: `packages/core/src/investments.ts`, 21 tests in `investments.test.ts`, synthetic data. Charges are kept apart from cost and P&L, as in the sheet. Bad data is clamped and reported as `issues` rather than thrown. DESIGN.md §4.)*
- [x] 7.5 `pnpm import:portfolio <file> [--dry-run] [--remote]`: instruments; the held stocks' buy lots from their `Eq_*` tabs (a lot reset after a split, bonus or demerger becomes an opening position); the ITC → ITC Hotels demerger at 86.49 / 13.51; each MF row as an opening position in its folio, with active or inactive from the configuration; sectors from the approved list; the last price from the sheet. It skips closed positions, Paytm and the HDFC Sensex fund. Verification against the sheet's totals with every MF row counted (the sheet's MF total misses two rows: listed as a correction). Configuration in `data/import/`; same safety rules as Phase 5. *(2026-12-18: `scripts/import/src/portfolio/` (read, sql, checks, report, run, cli) and `buildPortfolioBatch` in `packages/core/src/import/portfolio.ts`; DESIGN.md §18, README. The workbook is named in the config (`file`), as in Phase 5, not as an argument. On the real workbook: every holding matches its Summary row and both totals match, with three corrections listed (a Buy at price 0 read as a bonus, the demerger, the MF total's missing rows) and two warnings (typed-over Date headers). Applied to the local database and re-run without duplicates. Tests: `portfolio.test.ts` on a synthetic workbook, including a fresh local D1; `real-files.test.ts` (local only). 🙋 The owner reviews `data/import/out/portfolio-report.md`: the corrections, names, sectors, folios and their status.)*
- [x] 7.6 Transactions: `investment` (bank → instrument and folio; creates a buy trade; for an MF the units can be left pending and entered later), `redemption` (sell trade → bank), and dividends as income linked to the instrument (category "Passive income"). The tally's "net invested" now uses these. *(2026-12-18: SPEC v0.12 records how a buy, sell and dividend are entered. Core: `investment-transactions.ts` (the trade for a transaction, the oversell guard, booked profit, quantities), the new types in validation, balances, summaries and the tally (net invested; booked profit in realized passive income). API: the trade written in the same batch as its transaction (`lib/trades.ts`), counted only while the transaction is confirmed; `GET /api/instruments`; reports leave both types out. Web: Invest and Redeem on the form (holding, quantity, charges; pending fund units entered by editing), Paid by on a dividend, rows. Tests: `investment-transactions.test.ts`, `apps/api/test/investments.test.ts`, `e2e/11-investments.spec.ts`. Adding instruments and folios moves to 7.7.)*
- [x] 7.7 Portfolio screen: a holdings table with the sheet's columns; totals for equity, MF and combined; allocation by asset type and by sector; inactive holdings marked; an instrument page (folios, trades, dividends, P&L); add trade; enter pending MF units; edit price manually. Also from 7.6: add an instrument and a folio (none can be added in the app yet), and instrument and quantity columns in the transactions CSV. *(2026-12-18: SPEC v0.13. Core `portfolio-edit.ts`; API `GET /api/portfolio`, `GET/POST/PATCH /api/instruments/:id` (archive, unarchive, price), `/api/folios`, `/api/trades`, `PUT /api/transactions/:id/units`, and the locked-month booked-profit check in every trade change (`lib/trades.ts`); web `/portfolio` and `/portfolio/:id` (lazy), `components/portfolio-dialogs.tsx`, `data/portfolio.ts`, the Home card, sidebar and More links, form prefill; CSV columns. No migration. Tests: `portfolio-edit.test.ts`, `apps/api/test/portfolio.test.ts`, `e2e/12-portfolio.spec.ts`, `csv.test.ts`. On the real local data, all 28 holdings (quantity, invested, current value) and the equity, fund and whole totals of `GET /api/portfolio` equal the import report's.)*
  - [x] 7.7.1 SPEC v0.13 (owner's choices, 2026-12-18): navigation (sidebar, More, Home card); trades without a transaction are opening, split or bonus, correction; imported trades read-only; pending units in a locked month unless a locked month's booked profit would change; manual prices; archive only when nothing is held; CSV columns.
  - [x] 7.7.2 Core: price parsing and formatting, split or bonus quantities, the locked-month booked-profit check, schemas and rules for instruments, folios, trades without a transaction, prices and units.
  - [x] 7.7.3 API: `GET /api/portfolio` (holdings, totals, allocation at the latest prices).
  - [x] 7.7.4 API: an instrument's page data; add and edit instruments and folios; archive; trades without a transaction; manual prices; entering pending units; the locked-month check on every trade change.
  - [x] 7.7.5 Web: the portfolio page (totals, holdings, allocation, add instrument).
  - [x] 7.7.6 Web: the instrument page (folios, trades, dividends, P&L, actions).
  - [x] 7.7.7 Web: navigation, the Home card, the transaction form prefilled from the instrument page.
  - [x] 7.7.8 Transactions CSV columns (Instrument, Platform, Quantity, Charges); DESIGN.md; tests (core, API, E2E).
- [x] 7.8 🙋 Production import and deploy with approval. DESIGN.md, Definition of Done, completion record. *(2026-12-18, with the owner's approval: production backed up (`backups/2026-12-18-2028.sql`); `0005` tried on a local copy of that backup (every transaction and import batch kept, sums equal, no foreign-key violations), then applied to production with the same result. The owner ran `pnpm import:portfolio --remote`; production now matches the local import (28 instruments, 29 folios, 140 imported trades, 28 prices). Every check passes: typecheck, lint, build, tests (core 246, web 32, API 138, import 24) and E2E (63). The owner deployed with `pnpm run deploy` (version `e2bfca6a`, 19:31 UTC). 🧪 3–4 are covered locally by `e2e/11-investments.spec.ts`.)*

### 🧪 How you verify
1. The portfolio totals (equity and mutual funds: invested, current value and P&L) match your exported sheet at the sheet's prices. The agent reads the expected totals from the file in `data/import/`; they're never written into a tracked file.
2. Open three holdings → quantity and average price equal the sheet's.
3. *(Local test)* Record a buy of 10 shares → quantity and average price update, the bank balance drops, and this month's spending doesn't change.
4. *(Local test)* Record a dividend → it shows as passive income, not as spending.

### Completion record
- Completed on: 2026-12-18. Migration `0005` applied to production (after a trial on a copy of the production backup); the owner ran the production portfolio import and the deploy.
- What was built (key files):
  - Schema: migration `0005_phase7_investments.sql` (`instruments`, `folios`, `trades`, `prices`; `transactions` and `import_batches` rebuilt for their new CHECKs), `apps/api/src/db/schema.ts`, `EXPORT_TABLES`.
  - Core: `investments.ts` (holdings per folio and instrument, average cost, realized and unrealized P&L, shares), `investment-transactions.ts` (the trade for a transaction, the oversell guard, booked profit), `portfolio-edit.ts` (prices, split or bonus, the locked-month booked-profit check, schemas), `import/portfolio.ts`; the new transaction types in validation, balances, summaries and the tally.
  - Import: `scripts/import/src/portfolio/` (`pnpm import:portfolio [--dry-run] [--remote]`).
  - API: `lib/trades.ts`, `lib/portfolio.ts`; routes `portfolio.ts`, `instruments.ts`, `folios.ts`, `trades.ts`; `PUT /api/transactions/:id/units`.
  - Web: `routes/portfolio.tsx`, `routes/instrument.tsx`, `components/portfolio-dialogs.tsx`, `data/portfolio.ts`; Invest and Redeem on the transaction form; the Home card; the transactions CSV's instrument, platform, quantity and charges columns.
  - Tests: `investments.test.ts`, `investment-transactions.test.ts`, `portfolio-edit.test.ts`, `scripts/import/src/portfolio/portfolio.test.ts`, `apps/api/test/{investments-schema,investments,portfolio}.test.ts`, `e2e/11-investments.spec.ts`, `e2e/12-portfolio.spec.ts`. Totals: core 246, web 32, import scripts 24, API 138, E2E 63, all passing.
- New dependencies: none.
- Deviations from this plan (and SPEC updates):
  - Investments are a trade ledger with Kite as a check (SPEC v0.11), replacing v0.7's holdings snapshots; the Kite check moved to Phase 8.
  - How a buy, sell and dividend are recorded (v0.12) and the portfolio screen's rules (v0.13) were settled during the phase.
  - Adding instruments and folios moved from 7.6 to 7.7. The import names its workbook in the configuration (as in Phase 5), not as an argument.
  - Production: `0005` was first tried on a local copy of the production backup, because it rebuilds two tables (R17).
- Known issues / follow-ups:
  - Two typed-over Date headers in the workbook are reported as warnings by the import.
  - Re-running the import before go-live overwrites edits made in the app to imported instruments and folios (by design, SPEC §6.6).
  - Prices are manual or from the sheet until Phase 8.
- Notes for the next phase:
  - Phase 8 is planned in SPEC v0.14: Yahoo Finance for stocks with manual prices as the fallback (no Google Sheet), mfapi.in and AMFI for funds, a minimal Kite check, setting a holding to a quantity and average price.
  - `prices` has one row per instrument per day (unique index) and the sources `manual`, `sheet`, `api`; a fetched price must not replace a manual one.
  - The month close still sets Asset Value to the previous value + Net invested (`packages/core/src/tally.ts`); Phase 8 replaces it with the market value.
  - Portfolio totals assume one currency (`buildPortfolio(…, currency)`).
  - New jobs go into `JOB_NAMES` (`packages/core/src/schemas.ts`), `JOBS`/`CRON_JOBS` and `triggers.crons`.
  - Production migrations are applied up to `0005`.
- Owner verified on: 2026-12-18. The owner marked the phase complete after the production deploy.

---

## Phase 8: Automatic prices, Kite holdings check and net worth

**Status:** 🔍 built and deployed 2026-12-19; waiting for your 🧪 verification · **Milestone:** C · **Size:** M · **Depends on:** Phase 7

### In plain words
Prices are fetched for you, with no sheet to maintain: press **Update prices** on the Portfolio page, and stock prices come from Yahoo Finance and fund NAVs from AMFI data. If a price can't be fetched, you enter it by hand, and the portfolio warns you when prices are old. When something isn't recorded the way the app expects (a split, a bonus, a missed trade), you can set a holding to the quantity and average price you look up, as you did in the sheet. When you choose, you log in to Zerodha Kite and the app compares each stock's quantity with the trades you've recorded, listing any difference for you to fix. Home shows your net worth (cash plus investments), and each month-end close fetches the prices for the month's last day and records the portfolio's market value, so net worth gets a history. *(Decided 2026-12-18, SPEC v0.14: no Google Sheet; the Kite check is kept minimal. 2026-12-19, v0.16: a button instead of scheduled price jobs.)*

### 🙋 Your actions
- **Before:** nothing. You already have a Kite developer account.
- **During:**
  - ✅ 2026-12-19 **Kite test (8.3):** create a Personal app on the Kite developer console (or reuse one) with the local redirect URL the agent gives you. Put its API key and secret into `apps/api/.dev.vars` yourself (R11; never paste them into the chat). Then log in once through the app. The agent builds the comparison against that real response, which stays on your Mac (R10). The agent gives the current steps from Zerodha's docs (R8).
  - ✅ 2026-12-19 **Kite in production (8.8):** set the production redirect URL the agent gives you (or use a second app, if the console allows only one redirect URL per app), and run `wrangler secret put` for the key and the secret.
  - ✅ 2026-12-19 Approve the deploy that checks the price updates from Cloudflare's servers, then press **Update prices** in the live app (8.4).
  - ✅ 2026-12-19: `other` accounts count in net worth, at a value you provide (SPEC v0.15). ✅ Between month closes you set it with **Update value**, available on every account (SPEC v0.21).
- **After:** run 🧪.

### Scope
**In:** stock price and MF NAV updates on demand (Update prices); price freshness; setting a holding to a quantity and average price; the Kite holdings check (SPEC §6.6, minimal); net worth on Home; portfolio value at the month's last-day prices stored at month close; net worth over time in Reports.

**Out:** a Google price sheet (dropped, SPEC v0.14) · scheduled price jobs (dropped, SPEC v0.16) · fetching prices and rates automatically when a page opens, and foreign (e.g. US) stocks (14) · XIRR, CAS import, dividend projections (14).

### 🤖 Agent checklist
- [x] 8.1 Stock price job (on demand, SPEC v0.16; first planned for weekdays ~11:30 UTC): Yahoo Finance `v7/finance/spark`, at most 20 symbols per request, `range=5d&interval=1d`, with the header `User-Agent: Mozilla/5.0` (a full browser User-Agent gets 429). An NSE symbol becomes `SYMBOL.NS`, URL-encoded (`M%26M.NS`). Store each trading day's close under its own date in `prices` (source `api`), never replacing a manual price for the same date. *(v0.17: only the latest close is kept, as the current price; see 8.2.2.)* List the symbols Yahoo doesn't know in the run's message. Log in `job_runs`. *(Checked 2026-12-18 from a Mac: the response has a timestamp and a close per day; the previous close equals NSE's official close; `ZOMATO.NS` is gone and `ETERNAL.NS` works; US symbols such as `AAPL` work too.)* *(2026-12-19: `stock-prices`, run from Update prices and System status (no Cron Trigger, v0.16). Parsing in core `prices.ts`, fetching in `lib/price-sources.ts`, storing in `lib/prices.ts`, the job in `jobs/stock-prices.ts`. Covers every equity that isn't archived (SPEC v0.15 §7.6). A bar of a session still open isn't stored; closes are rounded to Yahoo's `priceHint`. Unknown symbols, symbols without recent closes and failed requests are listed apart; the run fails only when no close comes back. Re-checked the format on 2026-12-19 (an unknown symbol is left out of `result`; Yahoo left the latest close `null` for 5 of 24 stocks, so an ended session without a close takes `meta.regularMarketPrice`). Run locally on the real holdings through `wrangler dev`: all 24 stocks and 4 funds priced. DESIGN.md §19.)*
- [x] 8.2 MF NAV job (on demand, SPEC v0.16; first planned for daily ~18:30 UTC): mfapi.in `/mf/<code>/latest`, about 300 bytes per scheme (not `/mf/<code>`, which is the full history). Fallback: AMFI's `portal.amfiindia.com/spages/NAVAll.txt`, scanned for the tracked codes only. *(Checked 2026-12-18: the old URL redirects there; 8 columns `Scheme Code;…;Scheme Name;Plan;Option;Net Asset Value;Date`; dates like `17-Dec-2026`; CRLF line ends.)* Store each NAV under its own date; a run that finds no newer NAV still succeeds. Give the AMFI download its own timeout of at least 30 s: it took 5 s from a Mac, and the FX fetcher gives up at 5 s. *(2026-12-19: `mf-navs`, `jobs/mf-navs.ts`, run like `stock-prices`. mfapi.in for every fund that isn't archived, in parallel (10 s timeout); AMFI's file (45 s) only for schemes mfapi.in didn't answer (it answers `data: []` for an unknown code), searched per code with `indexOf` (1.4 ms for 6 codes on a Mac). NAVs rounded half up to 4 decimals: AMFI has some with up to 8, mfapi.in pads to 5.)*
  - [x] Both jobs: `JOB_NAMES` and `JOBS`, logged in `job_runs`, with no Cron Trigger (owner, 2026-12-19, SPEC v0.16: the free plan allows 5 per account). *(First built with a trigger each, `30 11 * * MON-FRI` and `30 18 * * *`; removed before any deploy.)*
  - [x] 8.2.2 **One current price per instrument** (SPEC v0.17, owner 2026-12-19): migration `0006` soft-deletes all but each instrument's latest live price and replaces the `(instrument_id, date)` unique index with one on `instrument_id` for live rows. The jobs keep only the latest close or NAV; a fetched price replaces the current one when it is for a later date, or the same date when the current one isn't manual (a pure core function). Entering a price and the import replace it. The instrument page's "Recent prices" list goes. Tests. *(Month-end prices get their own table in 8.7, with the close logic that writes them.)* *(2026-12-19: migration `0006_phase8_current_price.sql` (partial unique index `prices_instrument_idx`); `fetchedPriceReplaces` in core `prices.ts`; `lib/prices.ts` reads the current prices once and writes only changes; the jobs pass the latest close or NAV; `PUT /instruments/:id/price` and the import upsert the live row; `InstrumentDetail.prices` and "Recent prices" removed. Applied locally: 124 live rows → 28, the latest prices' sum unchanged, 96 soft-deleted. Tests: core (21 price tests), `prices.test.ts`, `portfolio.test.ts`, `investments-schema.test.ts`, the import SQL; E2E 64 passing. DESIGN.md §3, §6, §7, §8, §18, §19.)*
  - [x] 8.2.1 **Update prices** on the Portfolio page (SPEC v0.16): runs the stock and fund jobs as two requests (each with its own 10 ms of CPU), refreshes the portfolio and reports each result. A fixture source (`PRICE_SOURCE=fixture`, development only, like `FX_SOURCE`) lets the E2E suite press it offline. *(2026-12-19: `useUpdatePrices` in `data/portfolio.ts`, the button under the totals in `routes/portfolio.tsx` (8.5 adds "Prices as of" beside it); System status lists both jobs as on demand. Tests: `apps/api/test/prices.test.ts` (no Cron Trigger), `e2e/13-prices.spec.ts` (press, toast, a fixture price, both runs). DESIGN.md §19.)*
- [x] 8.3 🙋 Kite login test, local. Check the current Kite Connect docs first (R8). The owner puts the API key and secret into `apps/api/.dev.vars`. Build the login in the Worker, with every step after the redirect inside the callback request:
  1. `kite.zerodha.com/connect/login?v=3&api_key=…&redirect_params=<state>`; the state value guards against forged callbacks;
  2. the callback receives `request_token`;
  3. `POST /session/token`, checksum = SHA-256 of api_key + request_token + api_secret;
  4. `GET /portfolio/holdings`;
  5. `DELETE /session/token`. The token is never stored.

  The owner logs in once. From that real response, settle which quantity fields make up a holding (`quantity`, `t1_quantity`; collateral or MTF if present). Nothing from it goes into tracked files (R10); test fixtures are synthetic. *(2026-12-19: `lib/kite.ts`, `routes/kite.ts` (`/api/kite/login`, `/api/kite/callback`; state in an HttpOnly cookie, 10 min), `test/kite.test.ts` (5 tests, synthetic). Redirect URL `http://localhost:5173/api/kite/callback` accepted by the Personal app. The owner logged in from Safari: the callback receives `request_token`, `state` (from `redirect_params`), `action`, `type`, `status`; holdings were read on the free Personal plan; the session was ended. 25 holdings, all `CNC`, NSE and BSE. `quantity` = `realised_quantity` = `opening_quantity` everywhere; `t1_quantity`, `used_quantity`, `collateral_quantity`, `short_quantity`, `authorised_quantity` and `mtf.quantity` all 0; an undocumented `las_quantity` field exists. Decided (owner, 2026-12-19): a stock's Kite quantity = `quantity` + `t1_quantity`, matched on the symbol. 20 of 24 app stocks match Kite exactly; 4 differ, all explained by the sheet: a buy entered under the wrong stock, a missing buy, and a stock from a demerger that the sheet didn't have. The owner then retired the portfolio sheet (SPEC v0.18): the fixes are entered in the app (corrections, and the demerged stock added). Applied locally first: 25 of 25 quantities match Kite. Safari opened the callback twice; both reads succeeded, which is harmless.)*
- [x] 8.4 🙋 Check the price jobs from Cloudflare's servers (with approval; after Phase 7's production deploy). Done before 8.3 (owner, 2026-12-19), so a refusal from Yahoo is known before the rest is built. Back up production and apply `0006` (R7; tried first on a copy of the backup, as in Phase 7), deploy, press Update prices on the Portfolio page, and measure CPU with `pnpm logs` (R19; the AMFI scan took about 2 ms of CPU on a Mac). If Yahoo refuses Cloudflare's servers, stock prices stay manual (SPEC §6.6) and the owner chooses the next step. *(2026-12-19: the owner backed up production, applied `0006` and deployed. Production now has 28 live prices, one per instrument, all `api`, latest 2026-12-18. Update prices from Cloudflare (07:34 UTC): "24 of 24 stocks priced, latest close 2026-12-18: 0 updated." and "4 of 4 funds priced, latest NAV 2026-12-18: 0 updated." (0, because the 06:01 run had already fetched them). Yahoo doesn't refuse Cloudflare. CPU from `wrangler tail`: `stock-prices` 11 ms (262 ms wall), `mf-navs` 9 ms (534 ms wall), `GET /portfolio` 7–10 ms; at about the 10 ms limit, watch it.)*
- [x] 8.5 "Prices as of <date>" on the portfolio, with a warning when a held instrument's latest price is more than 3 working days (Mon–Fri) old. Held instruments with no fetched price are listed. *(2026-12-19: `priceFreshness` in core `prices.ts` (working days Mon–Fri, India's date), computed in the browser from the portfolio query: "Prices as of" beside Update prices and a warning card linking each stale or missing instrument to its page. Tests: core, E2E `13-prices.spec.ts`.)*
- [x] 8.6 Set a holding (SPEC §6.6, v0.14): on the instrument page, enter a folio's quantity and average price on a date. The app records the correction trade that gets there (a change of quantity and of cost), under the locked-month rule for trades. Core function and tests. *(2026-12-19: `ManualTradeSchema` kind `set` (quantity and cost; the dialog takes an average price) → `holdingChange` in core counts the trades up to the date; stored as a correction noted "Set to <qty>, cost <amount>". A correction can be marked as part of a demerger (SPEC v0.18: stored as a `demerger` adjustment). Tests: core, API (`kite.test.ts`), E2E `14-kite.spec.ts`.)*
- [x] 8.7 Net worth (SPEC v0.21):
  - [x] 8.7a **Update value** on every account (owner, 2026-12-19): the right balance on a date, with a required reason; the difference is one adjustment that day, in "Unaccounted" on Total Cash accounts and in the new system category "Value change" on `other` accounts (neither income nor spending: Home, reports and drill-downs leave it out). An `other` account's month-end gap is recorded as a value change too; *(2026-12-19: core `account-value.ts` (`valueUpdate`, `adjustmentCategoryId`), `UpdateValueSchema`, `VALUE_CHANGE_ID` seeded; `POST /api/accounts/:id/value`; Value change left out of the summary, reports' `TXNS`, imported months and the drill-down; the month-close gap picks the category by type ("Record as value change"); web: **Update value** in the account sheet with a preview. Tests: core, `apps/api/test/account-value.test.ts`, E2E `15-net-worth.spec.ts`.)*
  - [x] 8.7b a Home **Net worth** card: the Total Cash accounts at current rates plus the open `other` accounts' values plus the portfolio's current value, in the base currency, with the three parts; *(2026-12-19: core `net-worth.ts`; `NetWorthCard` on Home from the queries Home already loads, with notes for missing prices and unconverted accounts. Tests: core, E2E 15.)*
  - [x] 8.7c month-end prices (SPEC v0.16–v0.17, v0.21): a `month_prices` table (migration `0007`), one row per instrument held at the month's end, stored with the close like `month_rates`: fetched for the month's last day in its own requests when the close opens (Yahoo and mfapi.in date windows; else the current price; else the owner's), editable until the month is locked, needed to lock. The tally's Asset Value = the holdings at those prices (pending units at cost) + the `other` accounts' closing balances, instead of previous Asset Value + Net invested (`packages/core/src/tally.ts`), so market gain becomes real; *(2026-12-19: migration `0007_phase8_month_prices.sql`; core `month-prices.ts` and the window, pick and range parsers in `prices.ts`; `apps/api/src/lib/month-prices.ts` (holdings at month end in one SQL aggregate, `fetchMonthPrices`, `saveMonthPrices`); `POST /api/months/:month/prices/fetch?type=&skip=` (Yahoo `v8/finance/chart` per stock, mfapi.in range, 20 per call) and `PUT /api/months/:month/prices`; the month detail's `holdings`; the tally's `portfolio` and `previous.otherIncluded`; web: **Month-end prices** in the Balances step, Asset Value's parts on the sheet figures card. A month not ended is valued at current prices. Tests: core, `apps/api/test/month-prices.test.ts`, E2E `16-month-prices.spec.ts`.)*
  - [x] 8.7d Reports: the existing Total Cash and CashAsset Eq chart already shows net worth (CashAsset Eq = Total Cash + Asset Value); relabel it rather than add a chart; *(2026-12-19: "Total Cash and net worth", series "Net worth"; the CSV and the Sheet figures card keep the sheet's names. E2E 16.)*
  - ✅ `other` accounts count, at a value the owner provides (owner, 2026-12-19, SPEC v0.15); ✅ between closes it is set with Update value (owner, 2026-12-19, SPEC v0.21).
- [x] 8.8 Kite holdings check (SPEC §6.6, v0.19: Kite is the source of truth), owner-started and minimal. Built next, with 8.6, before 8.5 and 8.7 (owner, 2026-12-19):
  - Kite quantity = `quantity` + `t1_quantity`; Kite cost = quantity × `average_price`. Compare quantity and cost with the app's, by symbol (ISIN as fallback), and list stocks found on one side only;
  - **Match Kite** for a difference: the 8.6 correction that brings the folio to Kite's quantity and cost, dated the check's day, confirmed by the owner (one by one, or all at once). A stock with a recorded demerger matches the quantity only; a stock with a partial sell is listed, not matched (SPEC v0.19);
  - store Kite's `last_price` as each held stock's current price (a fetched price under the current-price rule), once a login confirms the free Personal plan fills it in;
  - the holdings are held only for the check: the result is shown once, and nothing from Kite is stored except prices and the corrections the owner confirms;
  - production: the owner's redirect URL and secrets (🙋 above). Check that Cloudflare Access's cookie reaches the callback after Kite's redirect.

  No tradebook import (SPEC v0.19), and no background sync (SPEC §2).

  *(2026-12-19, built and tested locally: core `kite.ts` (`parseKiteHoldings`, `kiteCost`, `compareWithKite`, `kitePriceDate`, `indiaToday`); `routes/kite.ts` (login, callback → `/portfolio/kite#k=…`, `POST /api/kite/compare`, `KITE_SOURCE=fixture`); web `routes/kite-check.tsx`, **Check with Kite** on the Portfolio page. Kite's figures travel in the URL fragment; only prices and confirmed corrections are stored. Unmatched and listed: demerger, sell, several or no Zerodha folios. Tests: core, API 9, E2E 14 (65 passing).)* *(2026-12-19, production: the owner set the production redirect URL and the two secrets and deployed; Check with Kite worked through Cloudflare Access (the cookie reaches the callback). Kite fills `last_price` on the Personal plan: the 09:28 UTC check updated 12 current prices (Update prices that morning had changed none). 15 Match Kite corrections, then an agent fixed the rest directly in production after a backup (a buy filed under the wrong stock; a demerger at the company's published cost split, the new stock added): all 25 stocks agree with Kite, the demerged ones by the published split. CPU: callback 10 ms, compare 3–9 ms, login 2 ms.)*
- [x] 8.8.1 **Agent-handled corporate actions** (SPEC v0.20): on the check page, **Needs an agent session** lists every condition the app can't resolve (in Kite only, in the app only, quantity changed with the cost unchanged, a demerged stock's quantity, a cost difference after a sell, no or several Zerodha folios), each with its exact figures; **Copy for the agent** copies them as text. The `/kite-fix` project skill (`.claude/skills/kite-fix/SKILL.md`) holds the procedure: read production, look up the action, show the changes, back up, try on a copy, write rows shaped like the app's, check against Kite, clean up. Tests.
  - _Note (2026-12-19):_ built and tested locally: core `compareWithKite` gives `agent` rows a condition (split/bonus = quantities differ with costs within max(₹1, 0.1%)), `kiteConditionText`, `kiteAgentReport`; the page's Needs an agent session and Copy for the agent; the skill is invoked by the owner only (`disable-model-invocation`). The 2026-12-19 production fixes (a misfiled buy, a demerger) followed the same procedure. Deployed 2026-12-19 with the owner's approval (no migration).
- [x] 8.9 Tests: Yahoo and NAV parsing, the AMFI fallback, price dates and the current-price rule, the month-end price fetch, setting a holding, the month-close market value, the Kite comparison (synthetic mocked responses). 🙋 Deploy with approval. DESIGN.md, Definition of Done, completion record.
  - _Note (2026-12-19):_ tests, DESIGN.md (§3, §4, §6, §7, §8, §9, §19, new §21), README and the completion record done; all checks green (format, typecheck, lint; core 297, web 32, API 168, import 24; build; E2E 68). Production (2026-12-19, by the owner, with approval): backup `2026-12-19-2111.sql`, `0007` applied (17:12 UTC), Value change seeded, deployed; checked read-only afterwards (`month_prices` exists, Value change present). CPU from `wrangler tail` (44 requests, all succeeded): Update value 7 ms, `/portfolio` 4–9 ms, `stock-prices` 11 ms, `mf-navs` 8 ms; over 10 ms: `/accounts` up to 27, `/summary` up to 19, imported months up to 58 (Phase 14 "Worker CPU"). Not measured: the month-end price fetch (no ended, open live month in production until December ends) and December's draft month page.

### 🧪 How you verify
1. Press **Update prices** on the Portfolio page: both updates succeed, and System status shows the runs.
2. Compare three stocks with Google Finance, and two funds with the AMFI website or your fund app: the prices match (as of the last close).
3. Home's net worth equals total cash plus portfolio value plus the open `other` accounts' values.
4. Run the Kite check: every stock's quantity matches, or each difference listed is a real one (e.g. a trade not yet recorded).
5. *(Local test)* Set a holding to a new quantity and average price → its page shows exactly those figures.
6. 🎉 **Milestone C:** you can stop updating the portfolio sheet.

### Completion record
- Completed on: 2026-12-19
- What was built (key files):
  - Prices (8.1–8.4): `packages/core/src/prices.ts`; `apps/api/src/lib/price-sources.ts`, `lib/prices.ts`, `src/jobs/` (`stock-prices`, `mf-navs`); **Update prices** in `apps/web/src/routes/portfolio.tsx`; migration `0006` (one current price).
  - Set to and the Kite check (8.6, 8.8, 8.8.1): `packages/core/src/kite.ts`, `portfolio-edit.ts` (`holdingChange`); `apps/api/src/routes/kite.ts`, `lib/kite.ts`; `apps/web/src/routes/kite-check.tsx`; `.claude/skills/kite-fix/SKILL.md`.
  - Freshness (8.5): `priceFreshness` in core `prices.ts`; the Portfolio page.
  - Update value and net worth (8.7a–b): core `account-value.ts`, `net-worth.ts`, `UpdateValueSchema`, `VALUE_CHANGE_ID`; `POST /api/accounts/:id/value`; Value change left out in `routes/summary.ts`, `lib/reports.ts`, `lib/months.ts`, `routes/transactions.ts`; `apps/web/src/routes/accounts.tsx`, `home.tsx`.
  - Month-end prices (8.7c–d): migration `0007`; core `month-prices.ts`, `tally.ts` (`portfolio`, `otherIncluded`, the missing-price blocker); `apps/api/src/lib/month-prices.ts`, the two month routes; `apps/web/src/routes/month-close.tsx` (Month-end prices), `components/tally.tsx`, `routes/reports.tsx`.
- New dependencies: none.
- Deviations from this plan (and SPEC updates):
  - SPEC v0.15–v0.21. Prices on demand, not scheduled (v0.16); one current price per instrument (v0.17); Kite is the source of truth, and corporate actions are fixed in agent sessions (v0.19–v0.20); **Update value** on every account, with a required reason and the Value change category (v0.21, which also settles how `other` accounts are valued).
  - Order: 8.4 before 8.3; 8.6 and 8.8 before 8.5 and 8.7.
  - Month-end stock prices use Yahoo's `v8/finance/chart` with a date window, one request per stock, because spark ignores `period1/period2` (checked 2026-12-19).
- Known issues / follow-ups:
  - CPU: some requests run over the free plan's 10 ms (production, 2026-12-19): `/accounts` up to 27 ms, `/summary` up to 19, imported months up to 58, `stock-prices` 11. All succeeded; the fix is the Phase 14 item "Worker CPU", done last (owner, 2026-12-19). The month-end price fetch and a live month's page with holdings are measured at the first real close (December, from 1 January).
  - The first month closed with month-end prices compares its Asset Value with the previous close's. If that close is an imported month whose Asset Value wasn't at market value, the first month's market gain absorbs the difference; check it at the first real close.
  - Holdings at month end come from a SQL sum that doesn't clamp oversold or negative quantities as `positionFromTrades` does; such folios are already flagged as issues on the Portfolio page.
- Notes for the next phase: investments are real in the app from 2026-12-19 (the portfolio sheet is retired). Value change is a system category: the SMS and statement parsers (Phases 9–10) must never assign it.
- Owner verified on:

---

# Milestone D: Automatic capture

## Phase 9: Inbox and SMS parsing

**Status:** ⬜ · **Milestone:** D · **Size:** M (two sub-phases, each verified separately) · **Depends on:** Phase 8 (it only needs Phase 4, so it can move earlier if you want automation sooner)

## Phase 9a: Accounts ready for SMS (cards, names, grouping)

**Status:** 🔍 deployed by the owner (migration 0008, then closing a card on 2026-12-21); waiting for your 🧪 verification · **Size:** S · **Planned in:** SPEC v0.24, v0.26

### In plain words
Before the app reads your SMS, each account needs the digits and names the banks print.
- A bank account lists its **debit cards** (last 4 digits and an optional name). A debit card isn't an account: it has no balance, and paying with it is money leaving the bank account. Mashreq's card SMS name only the card, so this is how they find their account.
- A credit card is its own account, as now. Its add-on or replaced cards go in the same list.
- A card that is blocked or replaced is **closed**, not removed, so older records still find its account (SPEC v0.26).
- Each account keeps the **names on it**, as the bank prints them, for spotting transfers between your own accounts (SPEC §6.7).
- Accounts are **grouped by type** (Bank accounts, Credit cards, Wallets, Cash, Lent, Other assets) on Accounts, Home and every account picker, each group with its total.

### 🙋 Your actions
- **Before:** nothing.
- **After:** approve the production migration and deploy. Then add your credit cards as accounts (SPEC Q1), your debit cards on their bank accounts (Mashreq 3164 and 2136 on the right Mashreq account, PNB 7018 on PNB), each account's last 4 digits and the names on it. Run 🧪.

### Scope
**In:** `accounts.cards` and `accounts.holder_names`; their rules; the account dialog; grouping on Accounts, Home and the pickers.
**Out:** matching SMS against them (9.4); searching accounts by text.

### 🤖 Agent checklist
- [x] 9a.1 Migration `0008_phase9a_account_cards.sql` (additive): `accounts.cards` (JSON `[{ last4, name }]`) and `accounts.holder_names` (JSON `[name]`), both `NOT NULL DEFAULT '[]'`.
- [x] 9a.2 Core: `AccountCardSchema`; `cards` (≤ 10) and `holderNames` (≤ 5) on account create, update and response.
- [x] 9a.3 Rules (`validate.ts`): cards only on bank and credit card accounts; no repeated digits within an account; within one institution, no two active accounts share digits ("·· 3164 is already on …").
- [x] 9a.4 API: accounts POST and PATCH accept and check them; GET returns them.
- [x] 9a.5 Account dialog: **Debit cards** (bank) or **Other card numbers** (credit card) with Add card and remove; **Names on the account** with Add name.
- [x] 9a.6 Grouping by type (`lib/accounts.ts`): Accounts page sections with count and total; Home's balances; `<optgroup>`s in the pickers on Add, Transactions and Reports. Rows show "2 cards".
- [x] 9a.7 Tests: core (schema, rules, grouping), API, E2E `17-account-groups-cards.spec.ts`.
- [x] 9a.8 DESIGN.md, completion record, status 🔍. 🙋 Backup, production migration and deploy with approval. *(The owner ran the migration and deploy; `wrangler d1 migrations list --remote` shows none pending, 2026-12-21.)*
- [x] 9a.9 Closing a card (SPEC v0.26): `closed` on a card (no migration: cards are JSON); a **Closed** tick per card in the dialog; the row counts only open cards; closed cards still count for shared digits. Tests: core, web helper, API, E2E.
- [x] 9a.10 🙋 Deploy 9a.9 with approval (no migration). *(Deployed by the owner; `wrangler deployments list` shows 2026-12-20 21:57 UTC.)*

### 🧪 How you verify
1. Accounts shows Bank accounts, Credit cards, Wallets, Lent and Other assets, each with a total.
2. Open a Mashreq account, add debit cards 3164 "NEO BIZ" and 2136, save → its row reads "2 cards".
3. Add 3164 to the other Mashreq account → the error names the first one.
4. The account picker on Add is grouped by type.
5. Add your names to an account → they're there when you reopen it.
6. Tick **Closed** on a card and save → the row counts one card fewer; reopen the account → the card is still listed, ticked.

### Completion record
- Completed on: 2026-12-20 (built and tested locally; not yet deployed)
- What was built (key files):
  - `apps/api/migrations/0008_phase9a_account_cards.sql`; `accounts.cards` and `accounts.holderNames` in `apps/api/src/db/schema.ts` (JSON columns `cards_json`, `holder_names_json`).
  - `packages/core/src/schemas.ts` (`AccountCardSchema`, `CARD_ACCOUNT_TYPES`, the fields on account create, update and response); `packages/core/src/validate.ts` (`validateAccountDigits`).
  - `apps/api/src/routes/accounts.ts`: the digit rules on create, update and reopen.
  - `apps/web/src/lib/accounts.ts` (`groupAccounts`, `cardCount`), `apps/web/src/components/account-options.tsx`, `ACCOUNT_GROUP_LABEL`; the Accounts page and dialog, Home, and the pickers in Add, Transactions and Reports.
  - Tests: core schema and rule tests, `apps/web/src/lib/accounts.test.ts`, API tests in `apps/api/test/accounts.test.ts`, `e2e/17-account-groups-cards.spec.ts`. Two older E2E locators (`e2e/04-phone.spec.ts`, `e2e/05-cache-offline-session.spec.ts`) now match the "Accounts" heading exactly, since "Bank accounts (n)" also contains the word.
- New dependencies: none.
- Deviations from this plan (and SPEC updates): SPEC v0.24. The names on the account moved here from 9.2. Reopening an account also runs the digit rules.
- Known issues / follow-ups: institutions are compared as typed (trimmed, any case), so "HDFC" and "HDFC Bank" aren't compared; use one spelling per bank.
- Notes for the next phase: 9.4 matches a message's digits against `last4` and `cards[].last4` of accounts of its institution (closed cards too, flagged "Card ·· 3164 is closed"; digits matching no account are flagged "Not your account", SPEC v0.26); `holderNames` feed own-account transfer suggestions (9.5).
- 9a.9 (2026-12-21, SPEC v0.26), closing a card:
  - `closed` (optional boolean) on `AccountCardSchema`, so no migration;
  - a **Closed (blocked or replaced)** tick per card in the account dialog;
  - `cardCount` counts open cards only; `validateAccountDigits` still counts closed cards;
  - tests: core schema and rule tests, `apps/web/src/lib/accounts.test.ts`, an API test, and the last test in `e2e/17-account-groups-cards.spec.ts`.
- Owner verified on:

## Phase 9b: Inbox and SMS parsing

**Status:** ✅ done (2026-12-21) · **Depends on:** Phase 9a · **Planned in:** SPEC v0.23, v0.26, v0.27

### In plain words
The app learns to read your bank SMS. In this phase you paste messages in, one or many at a time.
- The app reads the bank, account, amount, merchant, type and the time printed in each message.
- It groups messages that describe one money movement: a bank's two messages for one event, a transfer between your own accounts, a SIP's debit and its units.
- It suggests a category, and puts each movement in a new **Inbox** (a bottom tab, in place of Accounts), where you confirm, edit, merge or ignore it.
- Messages it can't read are listed under **Other messages**, for you to add as a transaction or ignore.

Nothing reaches your ledger without you, and no AI reads your messages (SPEC v0.23). The server only stores the messages and your decisions; your phone or computer does the reading (SPEC v0.27). Phase 9c adds Make template; Phase 10 makes messages arrive by themselves.

### 🙋 Your actions
- **Before:**
  - ✅ Message history exported from the Mac into `data/sms/` and reviewed; Mashreq samples pasted into `data/samples/sms/` (2026-12-20).
  - ✅ Phase 9a: your accounts have their last 4 digits, cards and names (2026-12-21).
- **After:** approve the production migration and deploy; run 🧪 with real messages.

### Scope
**In:**
- `packages/parsers`: templates, parsing, account matching, grouping, suggestions, inbox items.
- `raw_messages`; a transaction's time, UTC offset and latitude/longitude.
- `POST /api/inbox` (paste), the inbox list, confirm, merge, ignore and restore.
- The Inbox tab and screen with Other messages; the Paste screen; confirming through the transaction form.

**Out:** Make template and Settings › Templates (9c) · automatic channels (10) · notifications (10c) · statements (11) · showing locations (SPEC Q13).

### 🤖 Agent checklist
- [x] 9.1 `packages/parsers`, ported from `scripts/sms/parser/` to TypeScript: `templates.ts` (57 templates, twins), `parse.ts`, `group.ts`, `suggest.ts`; new `match.ts` (digits first against last 4 and cards, trailing digits; bank aliases for ties and messages without digits; flags Not your account and Card is closed) and `items.ts` (`buildInbox`: groups → items with a draft transaction). The prototype is removed; `scripts/sms/parse-report.ts` measures the package.
- [x] 9.2 Migration `0009_phase9b_inbox.sql` (additive): `raw_messages` (channel, sender, body, body hash, received_at, UTC offset, latitude, longitude, status, transaction link, decided_at); `transactions.occurred_at`, `utc_offset`, `latitude`, `longitude`. `raw_messages` joins the backup.
- [x] 9.3 Core schemas: inbox messages in (≤ 100 per request), confirm, merge, ids; the time and coordinates on transactions.
- [x] 9.4 API: `POST /api/inbox` (same text within 24 hours is skipped), `GET /api/inbox` (pending messages, those decided in the last 3 days, payee → last category), `POST /api/inbox/confirm` (the transaction and the messages in one batch, through the same code as Add: `lib/transactions.ts`), `/merge` (fills the time and coordinates when empty), `/ignore`, `/restore`.
- [x] 9.5 Web: `data/inbox.ts`; the Inbox tab with a badge (Accounts moves to More and the desktop sidebar); `/inbox` (items with Confirm, Edit, Merge, Ignore with Undo, inline pickers for what's missing; flags; Other messages with Add as transaction and Ignore all); `/inbox/paste`; the transaction form opened from an item; the time on transactions.
- [x] 9.6 Tests: masked fixtures, one per template (`packages/parsers/test/fixtures.json`, made by `scripts/sms/make-fixtures.ts` and checked by hand for private data); matching, grouping and items; API; E2E `18-inbox.spec.ts`. `scripts/sms/parse-report.ts` on the real history (local only) still parses 1,576 of 1,576 with no false matches.
- [x] 9.7 DESIGN.md (§3 tables, migration 0009, §6 API, §7 tab bar, §8 decisions, §9 tests, §22 the Inbox), README (The Inbox, `pnpm sms:report`), completion record, status 🔍.
- [x] 9.8 🙋 Production migration (`pnpm db:migrate:remote`, which backs up first) and deploy (`pnpm run deploy`), with your approval.

### 🧪 How you verify
1. Paste 10 real bank SMS → each becomes an item with the right account, amount, type, merchant and time.
2. Paste a promotional message → it's under Other messages, not an item; Ignore all clears it.
3. Paste the same SMS again → no duplicate appears. Paste both of HDFC's messages for one NEFT → one item.
4. Paste the debit and the credit of a transfer between two of your accounts → one transfer.
5. Confirm one → it appears in Transactions and balances update. Ignore one → it leaves the Inbox, and Undo brings it back.
6. Paste a message in a format the app doesn't know → it's under Other messages; Add as transaction opens the form with the text above it.
7. Paste a bank SMS for an account that isn't in the app (e.g. India Post ·· 4533) → it's flagged **Not your account**, Ignore is suggested, and Confirm stays off until you pick an account.

### Completion record
- Completed on: 2026-12-21. Committed by the owner (16ee6db); migration 0009 applied to production and deployed by the owner on 2026-12-21 (04:29 UTC).
- What was built (key files):
  - `packages/parsers/` (new workspace package `@mm/parsers`): `templates.ts`, `parse.ts`, `group.ts`, `suggest.ts` (typed ports of the prototype), `match.ts` (`matchAccount`, `BANK_ALIASES`), `items.ts` (`buildInbox`, `missingFields`, `mergeCandidates`, `localDate`); `test/fixtures.json` (57 masked fixtures), `test/fixtures.test.ts`, `test/items.test.ts`.
  - `scripts/sms/parse-report.ts` (`pnpm sms:report`, adds `--accounts`) and `scripts/sms/make-fixtures.ts`; the `.mjs` prototype under `scripts/sms/parser/` and `parse-report.mjs` are removed.
  - `apps/api/migrations/0009_phase9b_inbox.sql`; `src/db/schema.ts` (`rawMessages`, four transaction columns); `src/lib/transactions.ts` (`createTransaction`, `checkRules`, `derivedAmounts`, moved out of the route); `src/routes/inbox.ts`; `src/routes/transactions.ts` (POST uses `createTransaction`; PATCH sets the new columns); `test/inbox.test.ts`.
  - `packages/core`: `schemas.ts` (`OccurredAtSchema`, `UtcOffsetSchema`, latitude/longitude, the inbox schemas and types; the four fields on transactions), `backup.ts` (`raw_messages` in `EXPORT_TABLES`).
  - `apps/web`: `data/inbox.ts` (`useInbox`, `useInboxItems`, `useInboxCount`, paste/confirm/merge/ignore/restore mutations), `routes/inbox.tsx`, `routes/inbox-paste.tsx`, `lib/inbox.ts` (`splitMessages`), `lib/dates.ts` (`eventTime`), `components/app-shell.tsx` (Inbox tab with badge; Accounts to the sidebar), `routes/more.tsx` (Accounts), `routes/transaction-form.tsx` (Inbox mode: draft, SMS text, Confirm; the event time), `components/transaction-row.tsx` (time).
  - E2E: `e2e/18-inbox.spec.ts` (new); `04-phone.spec.ts` (Inbox tab, Accounts through More) and `05-cache-offline-session.spec.ts` (offline navigation uses Transactions) updated.
- Checks: `pnpm typecheck`, `pnpm lint`, Prettier and `pnpm build` clean; `pnpm test`: core 302, parsers 74, api 183, import 24, web 38; `pnpm test:e2e`: 79 passed. `pnpm sms:report` on the real history (local only): 1,576 of 1,576 parsed, 0 matched by two templates, 1,429 items; with the production account list 1,400 of 1,576 messages matched an account. Local migration: 8 accounts and 1,559 transactions before and after, same amount total.
- New dependencies: none from npm. `@mm/parsers` is a workspace package; it uses `vitest`, `tsx` and `@types/node` already in the repo.
- Deviations from this plan (and SPEC updates):
  - SPEC v0.27 (this phase): where the work runs, account matching, 24-hour raw dedupe, the Inbox tab, Make template moved to 9c.
  - `buildItems` is called `buildInbox` and also returns Other messages.
  - A group's account comes from whichever of its messages identifies one (found by the E2E test: HDFC's NEFT confirmation has no digits, its debit alert does).
  - `POST /api/inbox/merge` also takes the item's time and place, to fill the transaction's empty ones.
  - Confirm into a locked month is refused by the same month check as Add (`createTransaction`); it isn't tested separately in `inbox.test.ts`.
- Known issues / follow-ups:
  - The main web chunk is 763 kB (the existing Vite warning): the tab badge needs `@mm/parsers` on every screen. Route-level splitting is still open.
  - A pasted message takes the browser's offset at paste time, not the phone's when the SMS arrived; old messages pasted while travelling get today's offset (Phase 10's channels send the real one).
  - The badge counts items plus Other messages, rebuilding the Inbox on each change of its queries.
- Notes for the next phase: 9c adds owner templates to the same engine (`matchAll(message, templates)` already takes a template list). Phase 10a's channels post to `POST /api/inbox` with `channel`, `sender`, `receivedAt`, `utcOffset` and coordinates; only the service-token access is new.
- Owner verified on: 2026-12-21 (🧪 1–7; Mashreq card 3164 marked closed).

---

## Phase 9c: Make template and the Templates screen

**Status:** ⬜ · **Depends on:** Phase 9b · **Planned in:** SPEC v0.27

### In plain words
When a bank starts sending a new message format, you teach the app once: in Other messages, **Make template** lets you mark the amount, merchant and account in the text; the app builds a template, tests it on the message and saves it. Similar messages are read from then on.

### 🙋 Your actions
- **After:** approve the deploy; make a template from a real message.

### 🤖 Agent checklist
- [ ] 9c.1 `sms_templates` table for the owner's own templates (institution, pattern, field mapping, the bank's time zone, active, example); they feed the same engine as the built-in ones.
- [ ] 9c.2 "Make template from this": mark fields in the text; the app builds the regex, tests it on the message and saves it.
- [ ] 9c.3 Settings › Templates: list (built-in and own), turn one off, test one against pasted text.
- [ ] 9c.4 Tests, DESIGN.md, completion record. 🙋 Deploy with approval.

### 🧪 How you verify
1. Make a template from a message under Other messages → it becomes an item; a similar pasted message is read.
2. Turn a template off → its messages go back to Other messages.

### Completion record
- Completed on:
- What was built (key files):
- New dependencies:
- Deviations from this plan (and SPEC updates):
- Known issues / follow-ups:
- Notes for the next phase:
- Owner verified on:

---

## Phase 10: Automatic capture channels

**Status:** 🟨 10a ✅, 10b ✅, 10c ⬜ · **Milestone:** D · **Size:** L (three sub-phases, each verified separately) · **Depends on:** Phase 9

### In plain words
Bank messages reach the Inbox by themselves, by several routes that back each other up:
- **10a, iPhone Shortcut:** seconds after an SMS arrives, your iPhone sends it to the app with the time and your location, if it has a money word (paid, debit, credit, sent, card…) and isn't a one-time code, a future debit or a mandate message (SPEC v0.25).
- **10b, Mac Messages sweep:** when you choose (daily, weekly or monthly), you run `pnpm sms:sweep` in the terminal on your Mac and type how many days back to look. It shows how many bank SMS it found (and lists them if you ask), and after you confirm, sends them to the Inbox. Messages already there are skipped by the server; the ones the Shortcut missed wait in the Inbox for your review as usual. Nothing runs by itself (SPEC v0.29).
- **10c, notifications (optional):** your iPhone gets a notification when something is waiting in the Inbox.

### 🙋 Your actions
- **10a:** create a Cloudflare Access **service token** (the agent gives steps; keep the secret only in the Shortcut and the Mac helper). Build the Shortcut and its "Message" automations by following `docs/setup/iphone-shortcut.md`, and set them to **Run Immediately**.
- **10b:** turn on Text Message Forwarding (iPhone Settings › Messages › Text Message Forwarding › your Mac), or Messages in iCloud (SPEC Q5). Grant Full Disk Access to the terminal app you run the sweep from (Terminal, iTerm or Cursor). At the first run, enter the server address and the service token's Client ID and Secret; they're kept in your Keychain. Follow `docs/setup/mac-sms-sweep.md`.
- **10c:** allow notifications when the app asks (open it from the home-screen icon).

### Scope
**In:** machine access for `/api/inbox`; the iPhone Shortcut guide; the Mac sweep (run by hand, SPEC v0.29); optional web push. (No email channel: SPEC v0.22, Q6. No AI parsing: SPEC v0.23.)

**Out:** statements (11) · auto-confirm rules (14).

### 🤖 Agent checklist

**10a. iPhone Shortcut**
- [x] 10a.1 Machine access (SPEC v0.28): 🙋 the owner creates a service token and adds a **Service Auth** policy for it to the existing Access application, following the agent's steps. The Worker accepts a JWT whose `common_name` is that token's Client ID (a new secret, `INBOX_CLIENT_ID`) **only** on `POST /api/inbox`; every other route still needs the owner's email. Tests.
- [x] 10a.2 `POST /api/inbox` also takes one message as a flat object (`body`, `sender`, `receivedAt`, `latitude`, `longitude`, `channel`), and reads `utcOffset` from the offset in `receivedAt` when none is given (SPEC v0.28). Tests. *(Done 2026-12-21: a flat message defaults to `shortcut`; `Z` leaves the offset empty; empty strings and numeric-text coordinates are accepted. `isoUtcOffset` in `packages/core/src/dates.ts`, `InboxPostSchema` in `schemas.ts`; tests in `dates.test.ts`, `schemas.test.ts`, `apps/api/test/inbox.test.ts`.)*
- [x] 10a.3 `docs/setup/iphone-shortcut.md`, with exact steps checked against the current iOS:
  - The automation: "When I receive a message containing" a single space, Run Immediately.
  - The actions: Shortcut Input → Match Text with `scripts/sms/shortcut-filter.regex` → If it has any value → Get Current Location → Current Date as ISO 8601 → Get Contents of URL (POST, JSON body with the six fields, the two token headers).
  - How to test it, and what to check when nothing arrives.
  - *Done 2026-12-21, checked on the owner's iPhone (iOS 27), whose labels the guide now uses. On iOS 27 the trigger is part of the shortcut ("When I receive a message where Message contains" a space; output token **Message** with **Content** and **Sender**), and Info › Privacy › Allow Running When Locked replaces Run Immediately. The time uses Format Date › Custom `yyyy-MM-dd'T'HH:mm:ssxxx` (always an offset, never `Z`). The guide adds a `curl` check of the token, and a temporary Show notification of the server's answer.*
- [x] 10a.4 DESIGN.md, completion line. 🙋 Deploy with approval; build the Shortcut; 🧪 10a. *(Deployed and Shortcut built 2026-12-21; the first message arrived with its time (+04:00) and location. Owner verified 2026-12-21, including with the phone locked.)*

**10b. Mac Messages sweep, run by hand** (SPEC v0.29: no launchd job, no saved position; no server change, so no migration or deploy)
- [x] 10b.1 Workspace package `scripts/mac/sms-sweep` (`@mm/sms-sweep`):
  - reads the received SMS and RCS of the last N days from `~/Library/Messages/chat.db` (read-only; not sent, not group chats, no reactions), decoding `attributedBody` when `text` is empty (ported from `scripts/sms/export-messages.mjs`);
  - applies `scripts/sms/shortcut-filter.regex`; checks each message with `InboxMessageInSchema` and skips, with a reason, any the server would refuse;
  - sends batches of 100 to `POST /api/inbox` with `channel: 'mac'`, `receivedAt` with the Mac's UTC offset at that moment (never `Z`) and the service token headers; reports added and duplicates, and stops at the first failure (a re-run is safe).
- [x] 10b.2 The interactive console, `pnpm sms:sweep`: a status header and menu (scan, set or replace the token, forget it, server address); how many days back (default: days since the last scan, or 1); counts, an optional list and a confirm before sending; the token in the login Keychain (`money-manager-inbox`), the secret typed at `security`'s hidden prompt; server address and last scan in `~/Library/Application Support/MoneyManager/sms-sweep.json`; hints for Full Disk Access, forwarding and a refused token.
- [x] 10b.3 Tests: unit (decoding, time and offset, filter and checks, batching, sending with a fake `fetch`), `readMessages` on a synthetic `chat.db`, and an API test that a re-sent batch with the same `receivedAt` is all duplicates. No E2E: the web app doesn't change.
- [x] 10b.4 `docs/setup/mac-sms-sweep.md`; DESIGN.md, README, AGENTS.md command, the Shortcut guide's wording; completion line.
- [x] 10b.5 🙋 Text Message Forwarding or Messages in iCloud, Full Disk Access, the token in the menu, the first run against production; 🧪 10b.

**10c. Notifications (optional)**
- [ ] 10c.1 Web Push: VAPID keys (as secrets), subscription storage, a permission prompt in the installed app, a push when new pending items arrive (bundled, not one per message, saying how many are flagged, e.g. "3 to confirm, 1 not your account"; SPEC v0.26), and tapping the notification opens the Inbox.

- [ ] 10.x For each sub-phase: DESIGN.md, Definition of Done, a completion line below.

### 🧪 How you verify
- **10a:** make a small UPI payment → it's in the Inbox within a minute, with its time and location. An OTP, an AutoPay reminder saying an amount "will be deducted", or a login alert doesn't arrive.
- **10b:** run `pnpm sms:sweep` and store the token from its menu. Turn the Shortcut automation off and make a small payment, then scan 1 day → it's in the Inbox. Scan again → "0 new". Scan 7 days → only what the Shortcut missed is added. Turn the automation back on.
- **All:** a transaction that arrives by two routes shows up once.
- **10c:** a notification arrives on the iPhone after a payment; tapping it opens the Inbox.

### Completion record
- 10a completed on: 2026-12-21 · verified on: 2026-12-21 (owner: bank SMS arrive in the Inbox, also with the phone locked; marked done on the owner's word. The drop cases (OTP, "will be deducted", login alerts) weren't reported separately: the filter is checked against the history by `check-filter.mjs`). Service token accepted only on `POST /api/inbox` (`apps/api/src/lib/access.ts`, `auth.ts`; tests in `apps/api/test/auth.test.ts`); flat message and offset from `receivedAt` (`packages/core`); guide `docs/setup/iphone-shortcut.md`. No new dependencies. Known issue: if Shortcuts can't get a location, Get current location may stop the shortcut, and that message waits for the next Mac sweep (10b) or a paste.
- 10b completed on: 2026-12-21 (built and tested locally; no server change, so nothing to migrate or deploy) · verified on: 2026-12-21 (marked done on the owner's word; the 🧪 steps weren't reported one by one)
  - Built: `@mm/sms-sweep` in `scripts/mac/sms-sweep/src/` (`cli.ts`, `messages.ts`, `filter.ts`, `sweep.ts`, `keychain.ts`, `config.ts` and their tests); the root script `pnpm sms:sweep`; `docs/setup/mac-sms-sweep.md`; a re-scan test in `apps/api/test/inbox.test.ts`; DESIGN.md §23.
  - Checks: `pnpm typecheck`, `pnpm lint`, Prettier and `pnpm build` clean; `pnpm test`: core 309, sms-sweep 27, parsers 74, api 199, import 24, web 38; `pnpm test:e2e`: 79 passed.
  - Functional run against local dev with a synthetic `chat.db` (answers piped in): a 2-day scan gave 3 new; the same scan again gave 0 new, 3 already in the app; a 12-day scan gave 1 new, 3 already. Stored with channel `mac` and offset 240. The messages for a non-https address, bad day counts, an unreachable server and an unreadable database were checked.
  - Not run by the agent: the real `chat.db` (the agent's process has no Full Disk Access), the Keychain prompt (it needs a real terminal) and production (your step).
  - No new npm dependencies: the package uses `tsx`, `vitest` and `@types/node`, already in the lockfile. `node:sqlite`'s ExperimentalWarning is silenced in its scripts.
- 10c completed on: · verified on:
- New dependencies:
- Deviations from this plan (and SPEC updates): 10b: SPEC v0.29. The sweep is run by hand with a days-back prompt instead of an hourly launchd job that keeps its position; the token is in the Keychain; the server is unchanged.
- Known issues / follow-ups: 10b: a pasted copy carries the time it was pasted, so a scan over its days stores it again (the Inbox suggests Merge if it was confirmed). The time zone offset is the Mac's, not the phone's.
- Notes for the next phase:

---

## Phase 11: Statement import (framework, review and Reset balance)

**Status:** 🔍 built 2026-12-23, deployed 2026-12-24; the owner's check open · **Milestone:** D · **Size:** L · **Depends on:** Phase 9

### In plain words
You pick a bank or card statement, as the Excel file your bank gives you. The app reads it **in your browser**: the file isn't uploaded or kept. It checks that the statement adds up, then shows what it would add before anything is saved:
- to add: rows the app doesn't have yet, and ones waiting in the Inbox
- to check: an estimated amount the bank charged differently, a possible match, a transfer of which only one side is recorded
- in the app but not on the statement
- already in the app, and closed months (nothing to do)

**Add** records the ticked rows, with Undo. Statements are optional: import one whenever you like, for any period, or never. If the app's balance still differs from the bank's, the review explains why, and **Reset balance** puts it right.

### 🙋 Your actions
- ✅ **Before:** statements put into `data/Statements/`; questions answered (SPEC decision log, 2026-12-23).
- **After:** approve the migration and deploy, import your real statements yourself, run 🧪. Keep SBI's original Excel file: only a Numbers copy of it has been seen so far.

### Scope
**In:** reading `.xls` and `.xlsx`; parser interface and registry; self-check; matching against the ledger and the Inbox; the review screen with Undo; recent imports; Reset balance (replaces Update value); comparing and explaining the balance; filling a month's closing balance. HDFC bank is the first parser; HDFC card, Mashreq and SBI are Phase 12 but built with 11b, since they share its helpers.

**Out:** PDF and CSV · password-protected files · a generic column picker · PNB, Axis bank and the Axis Flipkart card (12d–12f, waiting for statements) · reminders to import · CAS import (14).

### 🤖 Agent checklist
**11a Contract**
- [x] 11a.1 SPEC v0.54 (§6.1, §6.4, §6.7, §6.8, §8, §9, Q7, decision log) and this plan.
- [x] 11a.2 Request schemas and response types for every endpoint in `packages/core/src/statements.ts`, with tests of their limits.
- [x] 11a.3 Parser, matching and balance-explanation types in `packages/parsers/src/statements/types.ts`, exported as `@mm/parsers/statements`.
- [x] 11a.4 SheetJS 0.20.3 vendored in `packages/parsers/vendor/` after comparing its SHA-256; in no eager web chunk.
- [x] 11a.5 Tables `statement_imports` and `statement_lines` (migration `0013`), in the backup's table list.

**11b Reader and HDFC bank** (with 12a–12c)
- [x] 11b.1 `readTables` for `.xls` and `.xlsx`: text kept as text, real dates as `YYYY-MM-DD`, limits of 5 MB and 2,000 rows; `.numbers`, PDF, password-protected and unknown files refused with a helpful sentence.
- [x] 11b.2 Shared cell helpers (money without floats, dates, broken words), registry and detection, fingerprints.
- [x] 11b.3 Self-check that names the row or total that disagrees.
- [x] 11b.4 HDFC bank parser. Tests: a builder of synthetic `.xls` and `.xlsx` statements, one test per known trap, and the owner's files from `data/Statements/` (skipped if absent; counts and booleans only).

**11c Matching**
- [x] 11c.1 `reconcile`: tiers and states of SPEC §6.8, strictly one-to-one, closed months, account matching.
- [x] 11c.2 Drafts for new rows: date, type, other account, category.
- [x] 11c.3 `align`: the lines that explain the balance difference. Property test: they add up to it. Reconciling a statement against the ledger it produced gives no new rows.

**11d Statement API**
- [x] 11d.1 `GET /api/statements`, `GET /api/statements/lines`, `POST /api/statements/import` (at most 25 rows, all or nothing, effect must equal the row's amount, locked and imported months refused), `POST /api/statements/:id/undo`.
- [x] 11d.2 `PUT /api/months/:month/snapshots` accepts `source` per balance.
- [x] 11d.3 Query count for 25 rows logged and under 15 (R19; D1 allows 50).

**11e Reset balance**
- [x] 11e.1 Core `balanceReset`: the split between the starting balance and Unaccounted (SPEC §6.1). Tested: after a reset the balance on that day is the bank's, and no month's figures change through the starting part.
- [x] 11e.2 `GET /api/accounts/:id/balance`, `POST /api/accounts/:id/value` and its undo.
- [x] 11e.3 The sheet (outside the main chunk), its preview in words, Undo; E2E 35, and 15, 28 and 29 adjusted for the label only.

- [x] 11e.4 The first check of an imported account (SPEC v0.59): the cash sheet's month-end balance is not a check; the corrected start is stored beside it (`account_snapshots.corrected_balance`, migration `0014`), the first live month opens from it, Net worth names it "Starting balances corrected", the balance card names the sheet's figure and what moved after a statement's period, and an import re-run keeps it. Rehearsed 2026-12-23 on a private copy of production with the owner's real files (HDFC, both Mashreq accounts, SBI): added, reset, undone; no December income or spending from any reset. It found that the sheet's starting month (no close row) counted as a check, fixed with tests in the import's real shape.

**11f Review screen**
- [x] 11f.1 `/statements`: pick, review, add in groups of 25, done with Undo; every state of SPEC §6.8; separate phone and Mac layouts; keyboard.
- [x] 11f.2 Entry points: account page, Inbox menu, More, sidebar, ⌘K.
- [x] 11f.3 `check-bundle.mjs`: a budget of its own for the SheetJS chunk (135 kB). E2E 36 and screens.

**11g Balance on the review, month close, finish**
- [x] 11g.1 Balance card on the review: compare, explain, what is left after adding, Reset balance opened with date, balance and reason filled in (SPEC v0.58). Leaving with choices open asks first, also from the card and the sheet. Rows no longer repeat the statement's own account.
- [x] 11g.2 **Import statement** in `BalanceRow` (`components/month-close/balance-section.tsx`); "Use ₹X as ‹Month›'s closing balance" saved through `useSaveSnapshots` with source `statement`.
- [x] 11g.2a A month's gap that a later reset or gap entry already covers says so in the month close and moves to its month, with Undo (SPEC v0.58): core `coveredGap`, `POST /api/months/:month/adjustments/move` and its undo.
- [x] 11g.3 DESIGN.md (§25), README.md, Definition of Done, completion records of 11 and 12.
- [x] 11g.4 🙋 Deploy with approval (migrations `0013` and `0014`; backup first, R7). Done 2026-12-24 with 13.9.

### 🧪 How you verify
After the deploy, with the files in `data/Statements/`. Everything up to November is imported and locked, so only December rows can be added:

| File | What to expect |
|---|---|
| HDFC bank | October to 22 December 2026. **Has December rows.** October and November show under Closed months |
| Mashreq personal, Mashreq business | 23 November to 23 December 2026. **Both have December rows** |
| SBI | September to 30 November 2026: **no December rows**, so "nothing to add" is the right answer. Use the Excel file as SBI gave it: the Numbers copy is refused |
| HDFC card (both files) | October to December **2025**: closed months, nothing to add. For December 2026, download the current bill |

1. Open Import statement and pick the HDFC bank file → "The figures add up", and the number of rows equals the statement's.
2. December payments captured by SMS or typed in show under "Already in the app", not "To add".
3. Press Add, then Undo → the list, the balance and the Inbox are as before. Add again.
4. Import the same file again → "All N rows are already in the app" (the ones in closed months are counted apart).
5. Import both Mashreq files → the salary between the two accounts is one transfer. The second file finds it under "Already in the app".
6. Read the **Balance** card. The lines from the app's balance to the bank's add up. If something isn't explained, press Reset balance: date, balance and reason are filled in. Save → the card says "The app matches the bank", or lists only rows you left out and payments the bank hasn't posted.
   - **The first reset of each account** asks what the difference is and names both figures: "The cash sheet had ₹A on 30 Nov. This balance means it was ₹B." **Correct the starting balance** is chosen already. Save → December shows no income or spending from it, and November's own figures haven't changed. If you correct several accounts, Net worth's December gets one line, "Starting balances corrected", with each account in its details; a bank account and a card whose errors offset each other add up to nothing there.
   - **SBI:** the period ends on 30 November, but the bank prints a later day's balance. The card lists "After 30 Nov, not on this file", and a reset leaves that part out: those payments come with the next statement.
7. In January: open December's close, press **Import statement** on an account and pick a statement that includes 31 December → "Use ₹X as December's closing balance" → the row reads Matched.
8. *(Any time after an account is closed for a month)* Reset the balance in January before closing December, then enter December's real balance → the row says "Already covered by the balance reset on …" and offers to move it. Afterwards the money counts once, in December, and today's balance hasn't changed.
9. *(Local test)* Change one amount in a copy of a statement and import it → it is refused and the row is named.

### Completion record
- Completed on: 2026-12-23 (built and tested locally); deployed 2026-12-24
- What was built (key files): `packages/parsers/src/statements/` (reader, self-check, parsers, matching, drafts, `align`); `packages/core/src/{statements,balance-reset,covered-gap}.ts`; migrations `0013` and `0014`; `apps/api/src/routes/{statements,accounts,months}.ts`; web `routes/statements.tsx`, `components/statements/`, `lib/{statements,statement-balance}.ts`, `components/month-close/{balance-section,gaps-section,covered-gap}.tsx`; E2E 31, 35 and 36. DESIGN.md §15, §21, §25.
- New dependencies: SheetJS CE 0.20.3 (`xlsx`, Apache-2.0), vendored as `packages/parsers/vendor/xlsx-0.20.3.tgz` from https://cdn.sheetjs.com, SHA-256 `8dc73fc3b00203e72d176e85b50938627c7b086e607c682e8d3c22c02bb99fe8`. Never the npm registry's `xlsx` 0.18.5 (CVE-2023-30533, CVE-2024-22363).
- Deviations from this plan (and SPEC updates): the first plan's PDF reading, password prompt, CSV and `pnpm import:statement` were dropped, and new rows go to the ledger instead of `pending` (SPEC v0.54).
- Decided by the agent for the owner (2026-12-23, to review): Excel only through a vendored SheetJS; new rows straight to the ledger; Reset balance and its split; neither the file nor its name stored; imported months never offered; removals never suggested. 11e: an open live month with its own gap also keeps the starting balance from changing (as a locked one does); `other` accounts get the same split under Update value, without the question; Reset balance's toast stays 8 seconds; the starting balance is measured at the account's latest actual balance in any earlier month (SPEC v0.56). 11f: Undo also puts back the transactions the import corrected, unless they changed since (SPEC v0.57); everything added from one opened file is one import with one Undo, also after going back to the rows left out; a statement whose digits fit no account asks which one, and suggests saving the digits. 11g (SPEC v0.58): a gap that a later reset or gap entry already holds is moved to its month instead of being recorded again, only when the owner presses it, and what the entry holds beyond the gap stays on its day; an unrecorded gap of an open month keeps the starting balance from being corrected; Reset balance is offered only when no ticked row waits, and sets the bank's balance less rows left out and payments that post later; an earlier unaccounted entry of exactly the unexplained amount is named to delete instead of a reset; a possible match not decided counts as the same payment; no balance card in an imported month, before the account starts, or for a hidden balance; a locked month is explained only; Import statement shows in the month close only for a bank or card whose balance isn't matched yet, with no nudge. 11e.4 (SPEC v0.59): an imported month-end balance isn't a check, so an account's first reset corrects its starting balance unless the owner chooses unaccounted; the corrected figure is stored beside the sheet's; Net worth shows it as a line of its own; Undo is refused once a live month was locked on it; what moved after a statement's period is named and never reset.
- Known issues / follow-ups:
  - If the history import is run again with changed November transactions, an account's present balance moves with them while its corrected start stays. Reset balance then offers the difference.
  - A transfer recorded earlier as an expense on one account and an income on the other isn't offered for joining: each half matches its own statement's row. Delete one half and make the other a transfer.
  - SBI's original Excel file hasn't been tried, only a Numbers copy of it. If its layout differs, it is refused with a reason and nothing is recorded.
  - Investments and redemptions found on a statement are added one at a time through Add.
  - An `other` account's month-end difference that a later value change covers is recognised the same way, but has no E2E test.
- Notes for the next phase: `/statements` is lazy; keep `@mm/parsers/statements` and `lib/{statements,statement-balance}.ts` out of the main chunk. 13e puts "Sync first" in front of importing, Reset balance and Lock.
- Owner verified on:

---

## Phase 12: Statement parsers beyond the first

**Status:** 🟨 12a–12c and 12e 🔍; 12d and 12f ⬜ · **Milestone:** D · **Size:** S per bank or card · **Depends on:** Phase 11 (11a for 12a–12c, which are built with 11b)

### In plain words
One small sub-phase per remaining bank or card. Each adds a parser that uses the machinery from Phase 11: one file, one entry in the registry and one synthetic fixture. PNB and the Axis Flipkart card follow when you have their statements; nothing else waits for them.

### 🙋 Your actions
- ✅ **12a–12c:** statements received (2026-12-23).
- ✅ **12e:** Axis bank statement received (2026-12-24). It has two rows; one with UPI, card, cash or NEFT payments would let the agent check those texts.
- **12d and 12f, whenever you like:** put one or two recent statements, as the Excel file the bank gives, into `data/Statements/` and ask for the parser.

### Sub-phases

| Sub-phase | Bank / card | Format | Status | Verified on |
|---|---|---|---|---|
| 12a | HDFC credit card (billed statement) | `.xls` | 🔍 | |
| 12b | Mashreq personal and business (one parser) | `.xlsx` | 🔍 | |
| 12c | SBI | Excel, no password (seen only as a Numbers copy) | 🔍 | |
| 12d | PNB | | ⬜ waiting for the owner's statements | |
| 12e | Axis bank | `.xls` | 🔍 (the sample has two rows, both credits) | |
| 12f | Axis Flipkart card | | ⬜ waiting for the owner's statements | |

### 🤖 Checklist for each sub-phase
Ticked for 12a–12c and 12e; 12d and 12f start from it again.
- [x] Detect and parse; the self-check passes on every sample, and the parser recognises only its own files.
- [x] Tests: the owner's files from `data/Statements/` (skipped if absent) plus synthetic statements, one test per known trap.
- [x] Credit cards: the balance is the amount owed; payments received match the bank-side card-payment transfers; foreign-currency lines keep their original amount and currency.
- [x] DESIGN.md's parser list updated; a line in the table above.

### 🧪 How you verify (each sub-phase)
1. Import the latest statement → it adds up, and the number of rows matches. Which of the files have December rows: the table in Phase 11's 🧪.
2. Transactions captured by SMS show as already in the app, not duplicated.
3. 🎉 **Milestone D** (after 12a–12c): month-end close is mostly "confirm, import a statement where it helps, lock".

### Completion record (12a–12c)
- Completed on: 2026-12-23 (built and tested locally with 11b); deployed 2026-12-24
- What was built (key files): `packages/parsers/src/statements/{hdfc-card,mashreq,sbi}.ts` and their entries in `registry.ts`; synthetic tests per bank in `packages/parsers/test/statements/`; `samples.test.ts` runs every file of the owner's locally and asserts counts and booleans only.
- New dependencies: none beyond Phase 11's.
- Deviations from this plan: none.
- Decided by the agent for the owner (2026-12-23, to review): one parser for both Mashreq accounts; a Mashreq file without transactions is refused, since it prints no balance; a card's total due may differ from the rows by up to ₹1, as the bank rounds it.
- Known issues / follow-ups: 12c has read only a Numbers copy of SBI's file. The two HDFC card samples are from 2025, so a current bill hasn't been tried. 12d–12f wait for statements.
- Notes for the next phase: a new bank is one file, one id and one registry entry (DESIGN.md §25).
- Owner verified on:

### Completion record (12e)
- Completed on: 2026-12-24 (built and tested locally; not deployed; no migration needed)
- What was built (key files): `packages/parsers/src/statements/axis-bank.ts`, its ids in `types.ts` and its entry in `registry.ts`; `packages/parsers/test/statements/axis-bank.test.ts` and `axisBankGrid` in `build.ts`; the owner's file runs in `samples.test.ts`.
- New dependencies: none.
- Deviations from this plan: none.
- Decided by the agent for the owner (2026-12-24, to review; SPEC v0.61): INR, as the file prints no currency; the row numbers must run from 1 without a gap; a file without transactions is refused; a card's refunded credit balance is a transfer from that card; which unseen texts are read (DESIGN.md §25).
- Known issues / follow-ups: the sample has two rows, both credits, so no debit, UPI, NEFT, IMPS, cash or card text is verified. Rows missing at the end of a file can't be noticed, as the bank prints no totals.
- Notes for the next phase: with an Axis statement that has payments, check DESIGN.md §25's unverified list first.
- Owner verified on:

---

# Milestone E: Polish

## Phase 13: Offline-first (entries made offline, sent by themselves)

**Status:** 🔍 · **Milestone:** E · **Size:** M · **Depends on:** Phase 2

### In plain words
The app opens instantly and works without signal. You can add, edit and delete transactions offline, say in a lift or on a flight, and confirm or ignore Inbox items. They're saved on the phone and sent automatically when the app is open and you're back online. An entry the server refuses stays visible until you fix or discard it. The last three months of transactions can be browsed offline; reports show their last figures.

### 🙋 Your actions
- **After:** run 🧪.

### Scope
**In:** an outbox on the device, waiting entries shown in lists, balances and spending, an offline window of three months, saving an id only once on the server, sync status and Sync now.

**Out:** a delta endpoint and a local copy of every table (SPEC v0.53) · offline reports · sharing data between users (not planned).

### 🤖 Agent checklist
- [x] 13.1 SPEC §7.2, §7.4, decision log, changelog; this scope in the plan.
- [x] 13.2 (13a) A known id answers 200 on create and confirm; labels in the create batch.
- [x] 13.3 (13b) Outbox operations, folding, overlay and filters in core, with filter cases shared with the API's tests.
- [x] 13.4 (13c) Outbox store, one write path, runner, offline window, overlay in the hooks; an HTML 5xx is no longer read as an expired session.
- [x] 13.5 (13d) Banner, sync sheet, row marks, Sync now in More and ⌘K, form and backup messages.
- [x] 13.6 (13e) Inbox Confirm and Ignore offline; "Sync first" on statement import, balance reset and Lock.
- [x] 13.7 Tests: lost answer, duplicate replay, rejection, second device, expired login; size budget; offline cold start on a build; screens looked at.
- [x] 13.8 DESIGN.md, README, Definition of Done, completion record.
- [x] 13.9 Deploy (by the orchestrator). Done 2026-12-24 (commit `b55d5a8`, backup `backups/2026-12-24.sql`).

### 🧪 How you verify
1. Turn on Airplane Mode on the iPhone → add two expenses → they show in the app, with "2 waiting".
2. Turn Airplane Mode off → within a few seconds it shows "Synced", and the Mac shows both expenses after a refresh.
3. Delete a transaction on the Mac → it disappears on the iPhone after the next sync.

### Completion record
- Completed on: 2026-12-24, deployed the same day
- What was built (key files):
  - 13a–13b: a known id answers 200 on create and confirm (`apps/api/src/routes/transactions.ts`, `inbox.ts`); the outbox as pure functions (`packages/core/src/outbox.ts`), with filter cases shared with the API's tests (`outbox-cases.ts`, `apps/api/test/transaction-filters.test.ts`).
  - 13c: the outbox on the device and its runner (`apps/web/src/data/outbox.ts`), the offline copy (`data/offline.ts`), the overlay in the hooks (`data/transactions.ts`, `accounts.ts`, `spending.ts`).
  - 13d: the banner, the sync sheet and the marks on rows (`components/app-status.tsx`, `sync-sheet.tsx`, `lib/sync.ts`, `lib/sync-items.ts`).
  - 13e: Confirm and Ignore offline with their Undo (`data/inbox.ts`, `components/inbox/use-inbox-actions.ts`); a message handled on another device; Sync first (`lib/sync-first.ts`, `components/sync-first.tsx`) on the statement import, Reset balance, Update value and Lock month; rates of the accounts' currencies for offline use; the offline cold start.
  - Tests: `e2e/37-offline.spec.ts`, `38-inbox-offline.spec.ts`, `39-sync-first.spec.ts`, `40-cold-start.spec.ts` (shared steps in `e2e/offline.ts`); DESIGN.md §9 and §12.
- New dependencies: none. No migration.
- Deviations from this plan (and SPEC updates): SPEC v0.60 (§7.4 in detail). The deploy is its own item, 13.9.
- Decided by the agent for the owner (2026-12-23, to review), 13c:
  - The offline copy is refreshed on opening, after a change, and on returning to an app left open for 12 hours.
  - A request cut off by a restart is tried again after 30 seconds, since it may still be running on the server.
  - An entry saved online appears once the server's answer is loaded, as before; it is marked as waiting only when it couldn't be sent.
  - Saving an edit that changes nothing sends nothing; in a locked month it is still refused.
  - Edits send only the changed fields, so another device's edit of other fields stands.
  - The main chunk grew by about 9 kB gzip against the planned 6 kB; it is within the budget (320.3 of 326 kB).
- Decided by the agent for the owner (2026-12-23, to review), 13d:
  - A sync that finishes within a second shows no banner, so a normal online save looks as it did before.
  - More and ⌘K have Sync now instead of Refresh. Offline, or with a refused entry, it opens the sync sheet instead.
  - A refused delete offers "Keep transaction" instead of Discard: the transaction was never removed on the server.
  - Discard always asks first. An entry deleted on another device can be added as new, with the typed text kept.
  - The message about entries that may already be recorded stays until it is closed, since it can come long after the entry was typed.
  - A form left open while a sync lands keeps what was typed, and saves only the fields that were changed.
  - Rarely used panels (currency, category filter, investment fields, Inbox actions) load when needed, to make room in the main chunk.
- Decided by the agent for the owner (2026-12-23, to review), 13e:
  - A message that another device handled first: this device's Confirm shows in no list and counts in no total, not only in no total, and can only be discarded.
  - An ignored message in the sync sheet has Keep in the Inbox instead of Discard, and it isn't asked: nothing typed is lost.
  - Discarding a Confirm whose answer was lost deletes the transaction if the server has it; its message then stays out of the Inbox.
  - Undo of a Confirm or Ignore whose answer was lost first asks the server again, so it needs a connection; without one it offers Try again.
  - Confirm all, Merge and Paste need a connection.
  - Sync first also counts refused entries until they are settled, and also stops choosing a statement file.
  - Rates are kept for the currencies of active accounts only. An entry in another currency still asks for its rate offline.
  - A device that is online but can't reach the server behaves as offline.
- Found by the offline cold start on a real build (13.7) and fixed in 13e:
  - Opening the app where the server can't be reached dropped every cached answer whose refresh failed, so the next start without a connection had no data (since Phase 2). Failed refreshes now leave the device's copy in place.
  - Online but out of the server's reach, a month never opened showed an error instead of the device's transactions and waiting entries.
  - The Add form had no recent categories offline when the last three months held fewer than 50 transactions.
  - "Couldn't refresh" stayed after the entries had been sent; what had failed is now loaded again then.
- Fixed in 13d: after ⌘Enter (save and add another) the saved amount could come back into the empty form, when the amount got the focus before the cleared form had rendered (since U16; E2E 34).
- Known issues / follow-ups:
  - An iPhone sends only while the app is open. The cold start was tested in Chrome, not on an iPhone; step 1 of 🧪 covers it.
  - A request that hangs without an answer keeps a never-opened list on its skeleton until the browser gives up; reads have no time limit of their own.
- Owner verified on:

---

## Phase 14: Extras backlog

**Status:** ⬜ · **Milestone:** E · **Depends on:** varies

Pick any item. The agent first turns it into a mini-phase in this file, using the template in §6, and gets your OK before building it.

| Item | What it does | Notes |
|---|---|---|
| Budgets | Built in [UX_PLAN.md](UX_PLAN.md) U5 (SPEC v0.30 §6.11): the Budgets page, limits carried forward, any currency, Due at once. An alert near a limit waits for notifications (10c) | Moved |
| Auto-confirm rules | Trusted recurring items (e.g. Netflix on the HDFC card) skip the Inbox | Opt-in per rule |
| Month-end reminder | A notification on the 1st: "Close last month" | Needs 10c |
| XIRR | True annual return per holding and overall | |
| CAS import | Read the monthly CDSL/NSDL/CAMS statement to check holdings | Local Python (`casparser`) if pdf.js isn't enough |
| Dividends view | Passive income per holding per year; projected dividends | |
| Split expenses | Planned as Phase 15 (SPEC v0.63): one person per payment. Several people on one bill stays here | Moved |
| Recurring detection | Spot subscriptions and regular bills | |
| Custom domain | Move from workers.dev to your own domain | Configuration only |
| On-demand refresh | Fetch prices and exchange rates when a page opens, showing that the data is updating, to replace or back up the scheduled jobs | Owner's idea (SPEC v0.14). Stock prices still go through the Worker: Yahoo sends no CORS header and refuses a browser's User-Agent; mfapi.in allows any origin |
| Foreign stocks | e.g. US stocks: an exchange and currency per instrument, Yahoo's symbol, portfolio totals converted to the base currency | Yahoo already covers them (checked 2026-12-18 with `AAPL`); today's portfolio totals assume one currency |
| Tax lots (FIFO) | Capital-gains view | SPEC Q9: out of scope for now |
| Worker CPU | Bring every request under the free plan's 10 ms of CPU: compute account balances with one SQL sum per account instead of adding every transaction in the Worker (`GET /accounts`, Home's `GET /summary`), and lighten the imported month page (`GET /months/:month`) | Owner, 2026-12-19: do it last, once everything else is built. Production, 2026-12-19, 1,564 confirmed transactions: `/accounts` 5–27 ms (over 10 on 4 of 8 calls), `/summary` 7–19 ms, an imported month 18–58 ms, `stock-prices` 11 ms; every request succeeded. Cloudflare allows a Worker to run over "infrequently" and terminates it with error 1102 when it does so "consistently" (limits page, 2026-12-17). The SQL must match `transactionEffect`; test it against `balancesFor`. If 1102 errors appear before then, do it at once. _UX_PLAN U6 (2026-12-22): Home no longer calls `/summary` (it reads `/api/spending`, one `GROUP BY`, no balances); `/accounts` remains, and Home still loads it for transaction row labels. UX_PLAN U16 (2026-12-23): `/summary` is removed; to measure with `wrangler tail` after the Milestone F deploys and fold into this item: `GET /accounts` (every Wealth page and Home's row labels, U6, U10), an account page's report (`GET /api/reports?accountId=`, U10), the current month's live tally and `fresh` tallies (`GET /months/:month`, U14), each saved snapshot (`PUT /months/:month/snapshots`, U14), a review's first visit (five requests: the month, the 13-month report, limits, spending, transactions; U14), `GET /api/reports` two to four times per Stats view (U13), `GET /api/portfolio` and `GET /api/instruments/:id` (U12), and Net worth's opening rate, fetched on each request until the previous month's rates are stored (U11)_ |

**Milestone F follow-ups (owner's feedback round).** Moved here from UX_PLAN.md's completion records by U16 (decided by the agent for the owner, 2026-12-23, to review): none blocks daily use; each waits for the owner's call after trying the app. The Worker-CPU ones are in the row above.

| Item | Source | Notes |
|---|---|---|
| Net worth's History and month table leave out months older than 12 without a close | U11 C | The months list carries closes plus the last 12 months; needs an API change. The owner's older months are imported closes, so no gap shows in practice |
| A month locked before v0.41 with an `other` account opened that month counts the opening as market gain | U11 | Owner action if one exists: unlock and lock it again (none in the seed) |
| "Opened this month" shows a foreign account's opening unconverted | U11 B | Needs a rule for which rate converts it |
| The Inbox item form opens with the keypad on touch; a sheet's height follows the keypad | U7, U8 C | Decide on the iPhone |
| Ledger rows end in "…" before "··4321" on phones | U8 B | Decide on the iPhone |
| No `beforeunload` guard for unsaved forms and panes | U7, U9 | iOS standalone apps don't fire it reliably; the in-app guard asks |
| No virtualisation for very long lists | U9 | Fine at today's volumes (R20) |
| Investments' Mac table scrolls inside the page | U12 B | Decide on the Mac |
| Stats: another currency's bridge against the converted line; `cat=none` has no Transactions filter; a merchant outside the top list; thin bars over All on phones; a combined month plain in the Table | U13 | Documented behaviour or small features |
| The server's `currentMonth()` is UTC, the page's is the device's | U13 | A minutes-wide edge at midnight IST |
| A month-end price entered by hand has no date | U12 | Data-model change |
| The months list's solid **Ready to close** chips look loud when several follow each other | U14 D | Only the seed has several; a real close leaves at most one |
| Categories' reorder saves group by group: a 409 on a later group leaves the earlier ones saved | U15 B | Single user; each request is all or nothing |
| Drag to reorder categories tried with a mouse only | U15 B | iPhone check |
| Settings' guide links open GitHub, which asks for a login if the repository is private | U15 C | One constant, `GUIDES_URL` |
| Zod (84 kB raw) stays in the main chunk because core's `schemas.ts` builds its schemas at import | U16 A | Splitting its constants from the schemas would move most of it out of the first load |
| Archive a category is confirmed although Restore exists; deleting a transaction is confirmed without Undo | U16 B | Earlier phases' choices (U7, U15); the owner may prefer Undo |
| A tap area can overlap a neighbour by a few pixels (a filter chip and its ✕: the ✕ wins) | U16 C | iPhone check |
| The tablet rail's Search button shows the browser's outline rather than the app's ring | U16 C | Visible, only not the same style |

---

## Phase 15: Owed (who owes you what, and money paid ahead)

**Status:** 🔍 · **Milestone:** E · **Size:** M · **Depends on:** Phases 11, 13 and U8b (the same form and Inbox files; U8b deployed 2026-12-24)

### In plain words
Some of what you pay isn't your expense, or isn't yet: food on a work trip that the company refunds, something bought for a friend, a deposit, three months' rent paid at once. When you add such a payment you say who owes you how much of it. That part goes to their balance instead of your spending. When they pay you back you clear it, and when a month's rent is due you take it from the balance. When one payment you receive is for two things, say your salary with a travel claim in it, you split it: part pays back the balance, the rest is income. The Lent account becomes **Owed**, with one balance per person or company.

**Example.** You pay an agent AED 9,000 from the bank: 6,000 is rent for January to March, 3,000 is the fee. This month's spending is AED 3,000, and the agent's balance reads "Owes you AED 6,000". Each month you press *Use for an expense* and AED 2,000 of rent counts in that month, without touching the bank.

### 🙋 Your actions
- **Before:** OK this phase and SPEC §6.2 *Owed*. Have U8b committed and deployed.
- **During:** approve the migration and deploy (15e), and the figures for the money already owed at go-live (15f).
- **After:** run 🧪.

### Scope
**In:** an owed part on an expense in Add, Edit and the Inbox; a payment received split between a repayment and income; balances per person and currency, created from the form; Got paid back, Use for an expense, Lend more, Write off; the name Owed everywhere; Month close; offline entry; the one-time correction of money already owed at go-live.

**Out (later if missed):** several people on one bill · one payment over several categories · rent recorded by itself each month · recognising a repayment in an SMS or statement · an owed part in the statement review (set it on the transaction afterwards) · reminders · interest · importing contacts.

### 🤖 Agent checklist
- **Owner, 2026-12-24:** OK to build the whole phase, commit after each part, deploy, run the migration and write 15f, without being asked anything on the way. Choices the agents make are listed in the completion record, to review.
- [x] 15.1 SPEC v0.63 (§6.1, §6.2 *Owed*, §6.4, §6.5, §6.6, §6.8, §6.10, §8, Q8, decision log, changelog) and this phase.
- [x] 15.2 The contract the parts share (SPEC v0.64): a payment **as entered** with its `part` in every API answer, `part` and `newOwed` in requests (`schemas.ts`), and the pure functions between the entered and the stored shape, with the rules (`packages/core/src/owed.ts`, tested).
- **15a Ledger and API**
  - [x] 15a.1 Migration (additive): `transactions.part_of_id`, nullable, referencing the payment a linked entry belongs to; at most one live linked entry per payment. The account type stays `lent` in the database.
  - [x] 15a.2 Core, pure and tested: build the linked refund from an expense (date, category, merchant, labels; the base amount as the payment's base amount × owed ÷ paid, so a fully owed payment nets to exactly 0); the linked income of a split payment received (the payment as a transfer from the balance, its base amount shared the same way); the rules (an expense's owed part: a `lent` account in the currency paid, 0 < owed ≤ paid; a payment received: 0 < paid back < received); the last expense taken from a balance; the balance's words (Owes you, You owe, Settled).
  - [x] 15a.3 API: create, edit, delete and Inbox confirm take an optional owed part (an existing balance, or a new name) or paid-back part and write both entries, the labels and a new balance in one batch. The linked entry can't be edited or deleted alone. A known id still answers 200 (13.2). Undo of an Inbox confirm removes both. Locked months refuse both.
  - [x] 15a.4 A new balance opens at 0 on the first of the payment's month; an earlier entry moves that start back.
  - [x] 15a.5 Linked entries are left out of possible duplicates and of statement matching.
  - [x] 15a.6 Tests with the four cases and a split payment received over two months: spending, budgets, balances and a tally with 0 unaccounted; a foreign spend on a rupee card; an estimate later corrected to the actual charge.
- **15b Forms**
  - [x] 15b.1 "Someone owes me part of this" in the shared transaction form (Add, Edit, Inbox item, phone and Mac): who, how much, note, and "Your expense: …". Without it the form takes no extra tap. On an income, "Part of this pays back what I'm owed" with "Your income: …"; an edit opens as the income it was entered as.
  - [x] 15b.2 Lend asks for the person; another currency prefills the amount received at the latest rate. Get repaid picks among the balances.
  - [x] 15b.3 Offline: the payment and its owed part are one outbox operation, shown in lists, balances and spending while they wait. A new balance made offline is created with it.
- **15c Balances and lists**
  - [x] 15c.1 "Owed" in place of "Lent" on every page, in ⌘K, Net worth and the README; the Owed group in Accounts sorted by name, settled balances collapsed.
  - [x] 15c.2 The balance's page: Got paid back (asking what the rest is when more arrives than is owed), Use for an expense, Lend more, Write off; Pay back when negative; the hint when more is taken than it holds.
  - [x] 15c.3 Transactions: one row per payment with "AED 200 owed by ‹name›"; the linked entry only on the balance's page and in its account filter; totals, drill-downs and paging agree with Stats.
  - [x] 15c.4 CSV column for the payment a linked entry belongs to; Download backup carries the new column.
- **15d Month close**
  - [x] 15d.1 Owed balances are filled with the app's figure, editable, each with its last entry.
- **15e Finish**
  - [x] 15e.1 E2E for the four cases and a split payment received on the phone and the Mac, from Add and from an Inbox item, offline too; screens looked at; bundle budget.
  - [x] 15e.2 DESIGN.md, README.md, Definition of Done, completion record.
  - [x] 15e.3 🙋 Backup, migration, deploy: 2026-12-24, migration `0015`, commit `be07a40`.
- **15f Money already owed at go-live** (production data, with the owner's approval and a backup; the figures live only in `data/owed-setup.md`, git-ignored, R10)
  - [x] 15f.1 🙋 (The owner asked for it to be written without a question first; the before-and-after is in the hand-over and in `data/owed-setup.md`.) Show the owner a before-and-after of every figure that changes: the new balance's opening, the imported month's entries, Counted Expense, Savings and Unaccounted, and net worth. Stats, the month page and the Net worth bridge are checked on a local copy of production first.
  - [x] 15f.2 Write it, read it back, then record the first live month's rent from the balance.
  - [ ] 15f.3 🙋 The amount in today's Lent account: rename the account to the person who owes it, or split it over several.

### 🧪 How you verify
1. Add an expense of AED 300 for food, with 200 owed by "Test Co" → Home's spending rises by AED 100 (in INR), the bank balance falls by 300, and Accounts → Owed shows "Test Co owes you AED 200".
2. Open that expense and change the amount owed to 300 → its spending is 0.
3. On Test Co's page press **Got paid back** → the balance is Settled, the bank is up by 300, and neither income nor spending changed.
4. Confirm a card SMS from the Inbox with the whole amount owed → it doesn't count as spending. Import a statement with that payment later → it reads "Already in the app".
5. Open the agent's balance, **Use for an expense**, one month's rent → this month's Rent rises, the bank doesn't change, and the balance falls.
6. Pay with a rupee card in AED, all of it owed → spending is exactly ₹0.
7. With AED 420 owed by Test Co, add an income of AED 10,000 and set 420 as paid back → income rises by 9,580, the bank by 10,000, and Test Co is Settled. Import a statement with that credit → "Already in the app".
8. With AED 420 owed, press **Got paid back** and enter 500 → it asks what the other 80 is.
9. Delete the test entries → every balance is back where it was.

### Completion record
- Completed on: 2026-12-24 (built, tested and deployed; 15f.1 and 15f.2 written to production, read back, and every figure compared with the rehearsal). Open: 15f.3 and the owner's 🧪
- What was built (key files):
  - 15a: `packages/core/src/owed.ts` (between a payment as entered and as stored, and the rules), migration `0015_phase15_owed.sql` (`transactions.part_of_id`), `apps/api/src/lib/{transactions,labels,queries,reports,statements,months}.ts`, `routes/{transactions,inbox,months,accounts}.ts`.
  - 15b: `apps/web/src/components/transaction-form/owed.tsx`, `use-transaction-form.ts`, `lib/owed-form.ts`, `owed-people.ts`, `owed-entry.ts`, `shortcuts.ts`; offline in `packages/core/src/outbox.ts` and `apps/web/src/data/`.
  - 15c: `lib/owed.ts`, `components/accounts/owed-{actions,rows}.tsx`, `lib/transaction-row.ts`, `transactions-list.ts`, `csv.ts`. 15d: `lib/month-close.ts`, `components/month-close/balance-section.tsx`, core `tally.ts`.
  - Zod left the web app's main chunk (`packages/core/src/constants.ts`, `apps/web/src/lib/kite-fragment.ts`): 297 kB gzip instead of 326 with this phase in it, 322 before it. The budget is 315 now.
  - Tests: `apps/api/test/owed.test.ts`, `packages/core/src/owed.test.ts`, `e2e/42-owed-forms`, `43-owed-balances`, `44-owed-offline` (group `owed` of the parallel runner); 10 new pages in `pnpm screens`. All 361 E2E tests, 401 API and 941 core tests pass.
- New dependencies: none.
- Deviations from this plan (and SPEC updates): SPEC v0.64, §6.2 *Owed* in detail, §6.4, §6.5, §6.6. The correction of 15f uses owed parts on the imported entries instead of an opening balance and shortened entries.
- Two independent reviews of the whole change found no serious bug. Fixed from them: a rupee part on a payment from an AED account left a false Unaccounted at month close; a new note on a saved estimate moved its amount; Transfer could start with a person as its To; a part of a payment on an `other` account made Counted expense negative; and smaller ones.
- Decided by the agent for the owner (2026-12-24, to review), besides the decision-log rows of SPEC v0.64:
  - Lending to someone with no balance in the account's currency starts one in that currency; a link offers another.
  - An income that is all paid back is saved as a transfer from their balance, and the button says so before.
  - Lists title a transfer to a balance "Owed" and one from it "Paid back"; a payment that is all owed is muted; on a balance's page a plus isn't green.
  - The account form hides the bank fields for an Owed balance. A settled balance in another currency shows its currency.
  - Month close lists Owed balances last, marked "From the app"; Net worth's header says "Debt" for card debt.
  - "Use for an expense" starts from the last expense taken from the balance, not from a Reset balance entry.
  - A new name typed offline that matches an open balance in that currency uses that balance.
  - A balance that payments have parts on can't be made another type of account.
- Known issues / follow-ups:
  - Tapping a tab while the form is still closing after a save goes back to the page before (older than this phase).
  - A transfer between two balances that both exist only on this device needs the other one's entry sent first.
  - On a balance's own page, each owed part loads its payment with a request of its own.
  - Running the history import again would undo the correction of 15f.
- Owner verified on:

---

## 6. Template for new phases and mini-phases

```markdown
## Phase N: <name>

**Status:** ⬜ · **Milestone:** <A–E> · **Size:** <S/M/L> · **Depends on:** <phase>

### In plain words
<What the owner gets, in two to five sentences, without jargon.>

### 🙋 Your actions
- **Before:** <inputs, decisions, accounts>
- **During:** <steps the agent will walk the owner through>
- **After:** run 🧪.

### Scope
**In:** <what gets built>
**Out:** <what must not be built yet, and which phase it belongs to>

### 🤖 Agent checklist
- [ ] N.1 <concrete, checkable task>
- [ ] N.x 🙋 Deploy with approval. DESIGN.md, Definition of Done, completion record.

### 🧪 How you verify
1. <owner action> → <expected result>

### Completion record
- Completed on:
- What was built (key files):
- New dependencies:
- Deviations from this plan (and SPEC updates):
- Known issues / follow-ups:
- Notes for the next phase:
- Owner verified on:
```

## 7. Changelog

| Date | Change |
|---|---|
| 2026-12-24 | Phase 15 deployed (migration `0015`, `be07a40`) and the correction of 15f written to production; 15f.3 is open |
| 2026-12-24 | Phase 15 built, status 🔍 (SPEC v0.64): owed parts in the forms and the Inbox, a balance's page, lists, month close, offline. Zod left the web app's main chunk; its budget is 315 kB instead of 326 |
| 2026-12-24 | Phase 15 started (SPEC v0.64): the shared contract. The end-to-end runner has seven groups instead of four, about equally long |
| 2026-12-24 | UX_PLAN's U8b deployed (`67d4fb2`, no migration) after all 313 E2E tests passed |
| 2026-12-24 | Phase 15 planned (SPEC v0.63): Owed, a balance per person or company for money lent, reimbursable spending, deposits and rent paid ahead. Phase 14's "Split expenses" moved to it. Not started: waiting for the owner's OK |
| 2026-12-24 | Phase 12e built, status 🔍 (SPEC v0.61): the Axis bank parser. 12d and 12f still wait for the owner's statements |
| 2026-12-24 | Phases 11, 12a–12c and 13 deployed: backup, migrations `0013` and `0014`, all 302 E2E tests passed on the deployed commit. The first run of that suite failed because the Mac hibernated half-way (empty battery) |
| 2026-12-24 | Phase 13e built (SPEC v0.60): the Inbox offline, Sync first, the offline cold start tested; the deploy is now item 13.9 |
| 2026-12-23 | Phase 11 and 12a–12c built, status 🔍 (SPEC v0.54–v0.58): 11g added the balance on the review, a month's closing balance from a statement, and moving a gap that a later reset already covers (11g.2a, new). Open: deploy with migration `0013`, the owner's check, 12d–12f |
| 2026-12-23 | Phase 11: 11e.4 added (SPEC v0.59): the first check of an imported account corrects its starting balance and records nothing in December. The deploy now needs migrations `0013` and `0014` |
| 2026-12-23 | Phases 11 and 12 replanned (SPEC v0.54): Excel only, a review that adds straight to the ledger, Reset balance; sub-phases 11a–11g, with the parsers 12a–12c built alongside 11b; PNB, Axis bank and the Axis Flipkart card wait for the owner's statements |
| 2026-12-23 | Phase 13 replanned (SPEC v0.53): an outbox over the cached data instead of a full local copy with delta sync; sub-phases 13a–13e |
| 2026-12-23 | Milestone F built: U0–U16 🔍 in UX_PLAN.md (U3 🟨 for the owner's logo files and the Drawer trial), awaiting the owner's review and the deploys. Phase 14's "Worker CPU" gains the requests to measure after U6–U14; a new list, "Milestone F follow-ups (owner's feedback round)", under Phase 14 |
| 2026-12-21 | Milestone F, the UX overhaul (SPEC v0.30): phases U0–U16 planned in UX_PLAN.md, with one row in the status dashboard; the owner accepted D1–D15 as recommended (U0). Phase 14's Budgets item moved to U5 |
| 2026-12-21 | Phase 10b ✅ on the owner's word |
| 2026-12-21 | Phase 10b reworked (SPEC v0.29): the Mac sweep is a terminal console run by hand (`pnpm sms:sweep`) that asks how many days back to scan; no launchd job and no saved position; the token in the Keychain. Checklist 10b.1–10b.5, 🙋 and 🧪 rewritten |
| 2026-12-17 | First version: milestones A–E, phases 1–14, agent rules, Definition of Done, owner actions and verification for every phase |
| 2026-12-18 | Phase 6 expanded (SPEC v0.8): report rules, schema, API, Reports screen, drill-down, CSV, Download backup, tests; spending by label, account balance over time and the currency view added; size M → L |
| 2026-12-18 | Phase 5 started (SPEC v0.9): owner decisions on labels in locked months, unlockable imported months and re-runs recorded; 5.5.5, 5.7.2, 5.7.3 and 5.8.3 reworded; balance history deferred to Phase 6 |
| 2026-12-18 | Phase 6 ✅: the owner ran the production migration, the deploy and the CPU check, and verified the phase; Milestone B reached |
| 2026-12-18 | Phase 6 built and tested locally: checklist ticked except 6.3.5 (production CPU check) and 6.10.2 (production migration and deploy); completion record filled in; status 🔍 |
| 2026-12-18 | Phase 6 checked against what Phase 5 built (SPEC v0.10): 6.0.2 done; combined months fold into the next month (6.1.2a, 6.6.1); edited imported months keep the sheet's Savings (6.1.2, 6.1.6); unlocked imported months keep their figures; backup table list; E2E renamed `10-reports`; bundle size |
| 2026-12-19 | Phase 8 built and deployed (SPEC v0.15–v0.21), status 🔍. Phase 14 gains "Worker CPU" (owner: optimise last) |
