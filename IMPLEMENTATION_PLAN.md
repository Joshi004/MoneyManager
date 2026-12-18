# MoneyManager: Implementation Plan

| | |
|---|---|
| **What this is** | The build plan: phases in order, each with what you get, your action items, an agent checklist and a test to verify it |
| **Read with** | [SPEC.md](SPEC.md) (what and why: the source of truth) · `DESIGN.md` (how it's built; created in Phase 1) |
| **Last updated** | 2026-12-17 |
| **Current phase** | Phase 1: ready for your review |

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
| 4 | Month-end close and tally | B | M | 🔍 | |
| 5 | Import history from the cash sheet | B | M | ⬜ | |
| 6 | Reports and trends | B | M | ⬜ | |
| 7 | Investments: holdings, trades, portfolio import | C | L | ⬜ | |
| 8 | Automatic prices and net worth | C | M | ⬜ | |
| 9 | Inbox and SMS parsing | D | M | ⬜ | |
| 10 | Automatic capture channels (10a–10d) | D | L | ⬜ | |
| 11 | Statement import: framework and first parser | D | L | ⬜ | |
| 12 | Remaining statement parsers (one per bank/card) | D | S each | ⬜ | |
| 13 | Offline-first: local database and offline entries | E | M | ⬜ | |
| 14 | Extras backlog | E | varies | ⬜ | |

**Size:** **S** about one agent session · **M** one or two sessions · **L** several sessions.

**What changes for you after each milestone**

| Milestone | Done after | What changes |
|---|---|---|
| **A. Use it every day** | Phase 2 | You record real expenses on the Mac and iPhone |
| **B. Replace the cash sheet** | Phase 6 | You stop updating the monthly cash sheet; history since 2020 is in the app |
| **C. Replace the portfolio sheet** | Phase 8 | You stop updating the portfolio sheet (a small price sheet stays) |
| **D. Automatic capture** | Phase 12 | Most expenses arrive by themselves; month end takes minutes |
| **E. Polish** | Phase 14 | Offline entry, budgets and extras |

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
| 5 | Export the cash sheet as .xlsx into `data/import/`. Confirm the sheet formulas and column meanings the agent finds. Approve the production import. |
| 6 | Review the charts and say which ones are useful. |
| 7 | Export the portfolio sheet as .xlsx into `data/import/`. Confirm the mutual-fund code mapping. |
| 8 | Create and publish the small Google price sheet (the agent gives a template). |
| 9 | Put 3–5 sample SMS per bank and card into `data/samples/sms/`. Give your credit card list. |
| 10 | Create a service token. Build the iPhone Shortcut (the agent gives steps). Turn on SMS forwarding to the Mac and grant Full Disk Access. Set up the Gmail filter and Apps Script. |
| 11–12 | Put recent statements for each bank and card into `data/samples/statements/`. Type PDF passwords when asked (they're never stored). |
| 13–14 | Pick which extras you want. |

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
- [x] 1.6 Money utilities: minor-unit precision per currency (2 decimals for INR, AED, USD and most others; 0 for JPY and the like); parse user input ("1,234.50" → 123450); format with currency symbol and digit grouping (international `443,106` by default, matching the sheet; Indian `4,43,106` as a setting). Tests.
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
4. Add income of ₹90,800 (Salary) into HDFC → HDFC shows **190,800**.
5. Use **Pay card bill**: ₹5,450 from HDFC to HDFC Card → the card shows **0**, HDFC shows **185,350**, and Home spending is **still ₹450**. *(This is the key check: paying the card bill isn't counted as spending a second time.)*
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

**Out:** offline entry (13) · push notifications (10d) · scheduled jobs (3) · custom domain (14).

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
  - Idea from the owner, not scheduled: an in-app "Download backup" button (works on the iPhone too). Candidate for Phase 6 (export) or Phase 14; needs a SPEC entry first.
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
- [x] 3.4 Which rate (SPEC v0.5): the latest rate if at most 7 days old, shown on the form and editable; if there is none, fetch the latest once (e.g. a currency used for the first time); otherwise the owner enters the rate. Edits keep the transaction's stored rate unless the owner changes it. *(Replaces "historical rates on demand" and `pnpm fx:backfill`: built first, then removed as over-engineered. Phase 5 fetches month-end rates for history months itself.)*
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
  - Month-end rates for the Phase 4 tally are stored with each month's close (added to 4.1); Phase 5 fetches them per imported month (added to 5.6).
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

**Status:** 🔍 · **Milestone:** B · **Size:** M · **Depends on:** Phase 3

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
- [x] 4.3 Tests: golden cases, including the old sheet's July 2020 row (443,106 + 90,800 − 514,948 = **18,958** Total Reduction; Deficit **−8,958**); credit cards; lending; FX gain and loss; a cross-currency transfer; and the identity "Σ per-account unaccounted (base) = overall unaccounted spend".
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
  - The legacy metrics' formulas stay provisional until the full sheet is read in Phase 5 (Q4).
  - The web bundle's ~620 kB chunk warning is unchanged.
- Notes for the next phase: Phase 5 imports history months as `month_closes.kind = 'snapshot_only'` with `account_snapshots.source = 'import'` and `month_rates` fetched per month (`fetchRatesOn` exists). The next month's legacy Total Cash and Asset Value are read from the previous locked close's columns, so imported months should be stored locked with those columns filled.
- Owner verified on:

---

## Phase 5: Import history from the cash sheet

**Status:** ⬜ · **Milestone:** B · **Size:** M · **Depends on:** Phase 4

### In plain words
Your monthly cash sheet since June 2020 comes into the app: every month's account balances, income, investments and comments. Months before your live start date appear as "imported" months with the sheet's figures, so charts and trends cover six years from day one. The import checks every row against your sheet's own numbers and won't finish if anything doesn't match.

### 🙋 Your actions
- **Before:** export the cash sheet from Google Sheets as **.xlsx** (File › Download › Microsoft Excel) into `data/import/`.
- **During:** the agent shows you a findings report. Confirm or correct:
  - (a) what *Extracted Money* and *Counted Expense* mean, and how *Deficit* is calculated (SPEC Q4)
  - (b) whether the Mashreq column is in INR or AED
  - (c) which month each row describes (the row dated 1 July 2020 probably holds balances at the **end of June**)
  - (d) how the sheet's columns map to your accounts in the app
  - (e) which old accounts are now closed
- Approve the production import.
- **After:** run 🧪.

### Scope
**In:** reading the sheet; findings report; import script (local first, then production); verification report; imported months in the UI.

**Out:** the portfolio sheet (7) · charts (6).

### 🤖 Agent checklist
- [ ] 5.1 Read the .xlsx locally with a script (R10: never upload it anywhere). Write a findings report for the owner: columns, date range, row count, whether each legacy formula holds on every row (with a list of exceptions), blank or odd rows, and questions (a)–(e) above.
- [ ] 5.2 🙋 Get the owner's answers. Update the legacy table in SPEC §6.4 with the confirmed formulas (changelog entry).
- [ ] 5.3 Schema additions: legacy fields on `month_close` (fixed income, other income, invested, extracted, counted expense, passive income, comments) and an `import_batches` table.
- [ ] 5.4 `pnpm import:cash-sheet <file> [--dry-run] [--remote]`: parse → validate → generate SQL → apply with `wrangler d1 execute` (no Worker CPU used). It's re-runnable: it replaces the previous batch instead of duplicating it. It stops at the month before the live start date. `--remote` requires an explicit confirmation.
- [ ] 5.5 Verification report: for every month, the app's computed legacy metrics against the sheet's values (tolerance ±₹1), plus a check that the last imported month's balances equal the live opening balances. Non-zero exit on any mismatch.
- [ ] 5.6 If any column is in a foreign currency, fetch the month-end rate of each imported month once (Frankfurter range request; AED via the USD peg), store it with that month's close, and store both the original and the base amounts.
- [ ] 5.7 UI: the months list shows imported months with an "Imported" badge; their summary page shows the sheet's figures and comments; account balance history includes the snapshots.
- [ ] 5.8 Tests using a small **synthetic** sheet fixture (committed); never the real file.
- [ ] 5.9 Run locally → the owner checks → 🙋 production import with approval, after `pnpm db:backup`. DESIGN.md, Definition of Done, completion record.

### 🧪 How you verify
1. The dry-run report shows **0 mismatches**. Send the agent any month that doesn't match.
2. After the local import, open three months (July 2020, any month in 2023, and the last imported month) and compare them with the sheet: balances, income, Total Reduction, Deficit, CashAsset Eq and comments.
3. The months list runs from June 2020 to now with no gaps.
4. After the production import, repeat step 2 for one month on the iPhone.

### Completion record
- Completed on:
- What was built (key files):
- New dependencies:
- Deviations from this plan (and SPEC updates):
- Known issues / follow-ups:
- Notes for the next phase:
- Owner verified on:

---

## Phase 6: Reports and trends

**Status:** ⬜ · **Milestone:** B · **Size:** M · **Depends on:** Phase 5

### In plain words
Charts that answer "where is my money going?": income vs. expense each month with your savings rate, spending by category over time, your total cash (and cash plus investments) since 2020, how much went unaccounted each month, and your top merchants. Tap any bar to see the transactions behind it. You can also export to CSV.

### 🙋 Your actions
- **After:** run 🧪, and tell the agent which charts are useful and which aren't.

### Scope
**In:** reports page; charts; drill-down; CSV export.

**Out:** budgets (14) · net worth at market value (8).

### 🤖 Agent checklist
- [ ] 6.1 Reports page with a period selector (default: last 12 months; also this year, all time, custom) and filters (account, category).
- [ ] 6.2 Aggregation endpoint(s) computed in SQL, returning small payloads (R19).
- [ ] 6.3 Charts with Recharts (shadcn/ui charts): income vs. expense per month with a savings-rate line; spending by category over time (stacked, top 8 + Other); category breakdown for the period (sorted bars); Total Cash and CashAsset Eq over time (imported and live months); unaccounted per month (live months); top merchants.
- [ ] 6.4 Drill-down: tapping a bar or category opens the filtered transaction list.
- [ ] 6.5 CSV export of transactions (with the current filters) and of monthly summaries.
- [ ] 6.6 Readable on the iPhone; one consistent colour per category; light and dark mode.
- [ ] 6.7 Tests: aggregations must equal the month summaries. 🙋 Deploy with approval. DESIGN.md, Definition of Done, completion record.

### 🧪 How you verify
1. The Total Cash chart starts in June 2020 and has the same shape as the sheet's numbers.
2. Pick one live month: its income and spending in the charts equal its month summary page.
3. Tap the biggest category bar → you see exactly the transactions behind it.
4. Export CSV → it opens in Numbers or Excel with correct amounts and dates.
5. 🎉 **Milestone B:** you can stop updating the monthly cash sheet.

### Completion record
- Completed on:
- What was built (key files):
- New dependencies:
- Deviations from this plan (and SPEC updates):
- Known issues / follow-ups:
- Notes for the next phase:
- Owner verified on:

---

# Milestone C: Replace the portfolio sheet

## Phase 7: Investments (holdings, trades, portfolio import)

**Status:** ⬜ · **Milestone:** C · **Size:** L · **Depends on:** Phase 6

### In plain words
Your stocks and mutual funds come into the app from the portfolio sheet. The app keeps every buy and sell, and works out quantity, average price, invested amount, profit or loss, and each holding's share of the portfolio. These are the same columns as your sheet, without its errors (the 73.5% share, the #DIV/0! cells). Buying through the app moves money from a bank into the investment without counting as spending, and dividends count as passive income. In this phase, prices come from the sheet or are entered by hand; Phase 8 automates them.

### 🙋 Your actions
- **Before:** export the portfolio sheet as **.xlsx**, with all tabs (including the per-stock tabs like `Eq_Infoedge`), into `data/import/`.
- **During:**
  - Confirm the agent's mapping of each mutual fund to its official AMFI scheme code, including the plan (Direct or Regular) and option (Growth or IDCW).
  - Confirm sector corrections (several stocks are tagged "Insurance").
  - Explain why Axis Small Cap appears twice (two purchase lots or two folios?).
- **After:** run 🧪.

### Scope
**In:** instruments, trades, prices (manual or from the sheet), holdings calculations, portfolio import, investment transactions, dividends, the portfolio screen.

**Out:** automatic prices and net-worth history (8) · XIRR and CAS import (14).

### 🤖 Agent checklist
- [ ] 7.1 Read the .xlsx locally and write a findings report: the summary table's structure, what the per-stock tabs contain (buy history or not), the MF rows, and the totals to match.
- [ ] 7.2 Propose the MF → AMFI scheme code mapping, from AMFI's scheme list. 🙋 The owner confirms it.
- [ ] 7.3 Schema: `instruments`, `trades` (buy, sell, split/bonus adjustment, opening position), `prices` (date, price, source manual/sheet/api), and an instrument link on income transactions (dividends).
- [ ] 7.4 Holdings logic in `packages/core`: quantity, weighted average cost, invested amount, realized P&L (average-cost method), unrealized P&L, growth %, and current and invested share. Tests, including sells, splits/bonus and zero-quantity holdings (no division by zero).
- [ ] 7.5 `pnpm import:portfolio <file> [--dry-run] [--remote]`: instruments, trades (or an opening position where buy history is missing), the last price from the sheet, and verification against the sheet's totals. Same safety rules as Phase 5.
- [ ] 7.6 Transactions: `investment` (bank → instrument; creates a buy trade), `redemption` (sell trade → bank), and dividends as income linked to the instrument (category "Passive income"). The tally's "net invested" now uses these.
- [ ] 7.7 Portfolio screen: a holdings table with the sheet's columns; totals for equity, MF and combined; allocation by asset type and by sector; an instrument page (trades, dividends, P&L); add trade; edit price manually.
- [ ] 7.8 🙋 Production import and deploy with approval. DESIGN.md, Definition of Done, completion record.

### 🧪 How you verify
1. The portfolio totals match your exported sheet at the sheet's prices. When you shared it earlier, the totals were: equity invested **₹1,525,732**, mutual funds invested **₹1,030,886**. Current values and P&L match too.
2. Open three holdings → quantity and average price equal the sheet's.
3. *(Local test)* Record a buy of 10 shares → quantity and average price update, the bank balance drops, and this month's spending doesn't change.
4. *(Local test)* Record a dividend → it shows as passive income, not as spending.

### Completion record
- Completed on:
- What was built (key files):
- New dependencies:
- Deviations from this plan (and SPEC updates):
- Known issues / follow-ups:
- Notes for the next phase:
- Owner verified on:

---

## Phase 8: Automatic prices and net worth

**Status:** ⬜ · **Milestone:** C · **Size:** M · **Depends on:** Phase 7

### In plain words
Prices update by themselves. Stock prices update every weekday after market close, from a small Google Sheet that uses GOOGLEFINANCE the way your sheet does today. Mutual-fund NAVs update every night from AMFI data. Home shows your net worth (cash plus investments), and each month-end close records the portfolio's market value, so net worth gets a history.

### 🙋 Your actions
- **During:** create the price sheet from the agent's template: one column of symbols (e.g. `NSE:RELIANCE`) and one of `=GOOGLEFINANCE(A2,"price")`. Then go to File › Share › **Publish to web** › CSV, and give the agent the link. (SPEC Q3) When you buy a new stock, add its symbol to this sheet; the app reminds you.
- **After:** run 🧪 on the next working day.

### Scope
**In:** price-sheet setup; stock price and MF NAV jobs; price freshness; net worth on Home; portfolio value stored at month close; net-worth chart.

**Out:** XIRR, CAS import, dividend projections (14).

### 🤖 Agent checklist
- [ ] 8.1 Price-sheet template and instructions (`docs/setup/price-sheet.md`). The app lists any held symbols missing from the sheet.
- [ ] 8.2 Stock price job (weekdays ~11:30 UTC, after NSE closes): read the published CSV; for symbols missing there, fall back to Yahoo's unofficial endpoint; store in `prices`; log in `job_runs`.
- [ ] 8.3 MF NAV job (daily ~18:30 UTC, after AMFI publishes): mfapi.in, one request per scheme; fallback to AMFI's `NAVAll.txt`, scanned for the tracked scheme codes only. ⚠️ Measure CPU time with `pnpm logs` and stay within the free plan's limit (R19).
- [ ] 8.4 Show "Prices as of <date>" on the portfolio, with a warning if prices are more than 3 working days old.
- [ ] 8.5 Net worth: a Home card (cash plus investments, in the base currency); month close stores the portfolio's market value; Reports gets a net-worth-over-time chart.
- [ ] 8.6 Tests: CSV parsing, NAV parsing, fallbacks (mocked). 🙋 Deploy with approval. DESIGN.md, Definition of Done, completion record.

### 🧪 How you verify
1. On the next working day, System status shows that both price jobs succeeded.
2. Compare three stocks with Google Finance, and two funds with the AMFI website or your fund app: the prices match (as of the last close).
3. Home's net worth equals total cash plus portfolio value.
4. 🎉 **Milestone C:** you can stop updating the portfolio sheet (keep the small price sheet).

### Completion record
- Completed on:
- What was built (key files):
- New dependencies:
- Deviations from this plan (and SPEC updates):
- Known issues / follow-ups:
- Notes for the next phase:
- Owner verified on:

---

# Milestone D: Automatic capture

## Phase 9: Inbox and SMS parsing

**Status:** ⬜ · **Milestone:** D · **Size:** M · **Depends on:** Phase 8 (it only needs Phase 4, so it can move earlier if you want automation sooner)

### In plain words
The app learns to read your bank SMS. In this phase you paste messages in, one or many at a time. The app recognises the bank, account, amount, merchant and type, and puts each one as a **pending** transaction in a new **Inbox**, where you confirm, edit, merge or ignore it. OTPs and promotions are ignored automatically, and a message pasted twice is only added once. Phase 10 makes messages arrive by themselves.

### 🙋 Your actions
- **Before:**
  - Put 3–5 sample SMS per bank and card into `data/samples/sms/`, one text file per bank. Include, where you have them: a card spend, a UPI debit, an ATM withdrawal, a salary credit, a card bill payment, a refund and a foreign-currency spend. Masking account numbers is fine; keep everything else exactly as received.
  - Give your list of credit cards (SPEC Q1), and make sure each account in the app has its last 4 digits set.
- **After:** run 🧪 with real messages.

### Scope
**In:** `packages/parsers`; raw-message storage; classifier; regex templates; account matching; dedup; `POST /api/inbox`; the Inbox UI; paste-in; "Make template".

**Out:** automatic channels and AI fallback (10) · statements (11).

### 🤖 Agent checklist
- [ ] 9.1 Create `packages/parsers` (pure TS that runs in the browser, the Worker and Node).
- [ ] 9.2 Schema: `raw_messages` (channel, sender, body, received_at, hash, parse status, result, transaction link) and `sms_templates` (institution, pattern, field mapping, priority, active, example messages). Seed templates from the samples.
- [ ] 9.3 Classifier: transaction vs OTP, promotion, balance alert or other. Balance alerts are stored as balance hints.
- [ ] 9.4 Template engine: regex templates stored as **data**, not code, with named groups for amount, currency, account last 4, merchant, type (debit/credit), date, reference number and available balance.
- [ ] 9.5 Account matching by institution plus last 4 digits. Unmatched messages become pending items with the account left blank.
- [ ] 9.6 Dedup: a raw hash (sender + body + timestamp rounded to the minute), and transaction matching (exact reference number; otherwise account + amount + date within ±2 days). Matches are merged, keeping links to all sources.
- [ ] 9.7 `POST /api/inbox` (single message or a batch), an inbox list, and the actions confirm, edit & confirm, merge with existing, and ignore. Suggest a category from the merchant, remembering the owner's past choices for that merchant.
- [ ] 9.8 Inbox UI: a badge with the pending count; a card per item showing the raw SMS beside the parsed fields; quick confirm; a "Paste messages" screen; Settings › Templates (list, enable/disable, test a template against text).
- [ ] 9.9 "Make template from this": the owner marks the amount, merchant and account in the message text; the app builds a regex template, tests it on the message, and saves it.
- [ ] 9.10 Tests: every sample message parses correctly (masked copies committed; the real samples from `data/` used when present), plus the classifier and dedup. 🙋 Deploy with approval. DESIGN.md, Definition of Done, completion record.

### 🧪 How you verify
1. Paste 10 real bank SMS → each becomes a pending item with the right account, amount, type and merchant.
2. Paste an OTP and a promotional message → both are ignored.
3. Paste the same SMS again → no duplicate appears.
4. Confirm one → it appears in Transactions and balances update. Ignore one → it leaves the Inbox.
5. Paste a message in a format the app doesn't know → it's marked "needs review". Use "Make template", then paste a similar message → it's now parsed.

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

**Status:** ⬜ · **Milestone:** D · **Size:** L (four sub-phases, each verified separately) · **Depends on:** Phase 9

### In plain words
Bank messages reach the Inbox by themselves, by several routes that back each other up:
- **10a, iPhone Shortcut:** seconds after a bank SMS arrives, your iPhone sends it to the app, optionally with your location and a reading by Apple's on-device AI. If no template matches, Cloudflare's free AI reads it.
- **10b, Mac Messages sweep:** every hour, your Mac checks for bank SMS the Shortcut missed.
- **10c, Gmail alerts:** every 15 minutes, bank and card emails (e.g. from Mashreq) are forwarded.
- **10d, notifications (optional):** your iPhone gets a notification when something is waiting in the Inbox.

### 🙋 Your actions
- **10a:** create a Cloudflare Access **service token** (the agent gives steps; keep the secret only in the Shortcut, the Mac helper and the Apps Script). Build the Shortcut and its "Message" automations by following `docs/setup/iphone-shortcut.md`, and set them to **Run Immediately**.
- **10b:** turn on Text Message Forwarding (iPhone Settings › Messages › Text Message Forwarding › your Mac). Grant Full Disk Access to the helper when macOS asks. Run the install command. (SPEC Q5)
- **10c:** create a Gmail filter that labels bank and card alerts `money-alerts`. Paste the agent's script into script.google.com, add the service token to Script Properties, and authorise it. (SPEC Q6)
- **10d:** allow notifications when the app asks (open it from the home-screen icon).

### Scope
**In:** machine access for `/api/inbox`; the iPhone Shortcut guide; the Workers AI fallback; the Mac sweep; the Gmail script; optional web push.

**Out:** statements (11) · auto-confirm rules (14).

### 🤖 Agent checklist

**10a. iPhone Shortcut and AI fallback**
- [ ] 10a.1 Machine access: a separate Access application for `/api/inbox` that accepts the service token. The Worker accepts service-token identities **only** on `POST /api/inbox`. Tests.
- [ ] 10a.2 `docs/setup/iphone-shortcut.md` with exact, current steps: Message automations per keyword (e.g. "debited", "credited", "spent", "INR", "AED"), Run Immediately, and these actions: Shortcut Input → (optional) Get Current Location → (optional) Use Model to extract JSON → Get Contents of URL (POST JSON with the token headers). Note anything that changed in the current iOS version.
- [ ] 10a.3 Accept optional `location` and `device_parse` fields on `/api/inbox`; use `device_parse` when no template matches.
- [ ] 10a.4 Workers AI fallback: for likely-transaction messages that no template matches, ask a small model for schema-validated JSON, and mark the result as AI-parsed with lower confidence. Stay within the free daily allowance, and log usage.
- [ ] 10a.5 Tests (AI mocked). 🙋 Deploy with approval.

**10b. Mac Messages sweep**
- [ ] 10b.1 `scripts/mac/sms-sweep`: reads new messages from `~/Library/Messages/chat.db` since the last processed row; filters by bank senders and keywords; decodes the text from `attributedBody` when the `text` column is empty (recent macOS); posts batches to `/api/inbox` with the service token.
- [ ] 10b.2 A launchd job every 60 minutes, with install/uninstall scripts and a log file; the sweep remembers its position.
- [ ] 10b.3 Docs, including how to grant Full Disk Access.

**10c. Gmail alerts**
- [ ] 10c.1 `scripts/gmail/Code.gs`: every 15 minutes, find new threads labelled `money-alerts`, post the email text to `/api/inbox` (channel `email`), then relabel them `money-alerts/done`.
- [ ] 10c.2 Docs: Gmail filter, Script Properties, trigger, authorisation.
- [ ] 10c.3 Email templates for the banks that send alerts.

**10d. Notifications (optional)**
- [ ] 10d.1 Web Push: VAPID keys (as secrets), subscription storage, a permission prompt in the installed app, a push when new pending items arrive (bundled, not one per message), and tapping the notification opens the Inbox.

- [ ] 10.x For each sub-phase: DESIGN.md, Definition of Done, a completion line below.

### 🧪 How you verify
- **10a:** make a small UPI payment → it's in the Inbox within a minute. Paste a message in a format no template knows (e.g. "Rs 10 debited at XYZ") → it's parsed by the AI fallback and marked as such.
- **10b:** turn the Shortcut automation off and make another small payment → it appears within an hour, from the Mac sweep. Turn the automation back on.
- **10c:** when a card alert email arrives, it's in the Inbox within 15 minutes.
- **All:** a transaction that arrives by two routes shows up once.
- **10d:** a notification arrives on the iPhone after a payment; tapping it opens the Inbox.

### Completion record
- 10a completed on: · verified on:
- 10b completed on: · verified on:
- 10c completed on: · verified on:
- 10d completed on: · verified on:
- New dependencies:
- Deviations from this plan (and SPEC updates):
- Known issues / follow-ups:
- Notes for the next phase:

---

## Phase 11: Statement import (framework and first parser)

**Status:** ⬜ · **Milestone:** D · **Size:** L · **Depends on:** Phase 9

### In plain words
You upload a bank or card statement (PDF, CSV or Excel). The app reads it **in your browser**, so the file isn't uploaded. A password-protected PDF asks for its password, which isn't stored. The app checks that the opening balance plus the transactions equals the closing balance, then shows three lists:
- already in the app (e.g. captured from SMS)
- new, to add
- in the app but not on the statement, to check

The statement's closing balance can fill in the month-end close. This phase builds the machinery plus a parser for your most-used bank; Phase 12 adds the rest one by one.

### 🙋 Your actions
- **Before:** put 2–3 recent statements for the first bank into `data/samples/statements/<bank>/`, and tell the agent which bank to start with (suggested: the one with the most transactions). Decide whether copies of statements should be kept in the cloud (SPEC Q7; default: no).
- **During:** type the PDF password when the agent's local test asks for it.
- **After:** run 🧪.

### Scope
**In:** parser interface and registry; PDF/CSV/XLS reading; self-check; first parser; upload and reconciliation screens; import history; filling month-end balances.

**Out:** other banks' parsers (12) · CAS import (14).

### 🤖 Agent checklist
- [ ] 11.1 Parser interface in `packages/parsers/statements`, as in SPEC §6.8: `detect` and `parse` → `{ account hint, period, opening, closing, transactions[] }`; a registry; auto-detection.
- [ ] 11.2 PDF text extraction with pdf.js, keeping text positions (for table columns), with password support. CSV and XLS(X) reading.
- [ ] 11.3 Self-check: opening + Σ transactions = closing. A failure blocks the import and names the parser.
- [ ] 11.4 First parser for the chosen bank. Tests against the owner's samples (from `data/`, skipped if absent) plus a synthetic fixture.
- [ ] 11.5 Upload screen (Mac and iPhone): pick a file → enter the password if needed → parse in the browser → reconciliation view (matched / new / missing) → confirm. New items are added as `pending`, with a "Confirm all" button.
- [ ] 11.6 A `statement_imports` table (account, period, opening, closing, parser, file hash; never the file itself unless Q7 says to keep it), so the same statement can't be imported twice.
- [ ] 11.7 If the statement period ends at month end, offer to fill that month's actual closing balance in the month-end close (source: statement).
- [ ] 11.8 Optional: `pnpm import:statement <file>`, to run a parser locally over many files (bulk history).
- [ ] 11.9 🙋 Deploy with approval. DESIGN.md, Definition of Done, completion record.

### 🧪 How you verify
1. Import last month's statement for the first bank → the self-check passes, and the number of transactions equals the statement's.
2. Transactions captured earlier by SMS show as matched, not duplicated.
3. Import the same statement again → the app says it's already imported.
4. Close that month using the statement's closing balance → that account's unaccounted amount is ₹0, or a small amount you can explain.
5. *(Local test)* Change one number in a copy of a CSV statement and import it → the self-check fails with a clear message.

### Completion record
- Completed on:
- What was built (key files):
- New dependencies:
- Deviations from this plan (and SPEC updates):
- Known issues / follow-ups:
- Notes for the next phase:
- Owner verified on:

---

## Phase 12: Remaining statement parsers

**Status:** ⬜ · **Milestone:** D · **Size:** S per bank or card · **Depends on:** Phase 11

### In plain words
One small sub-phase per remaining bank or card (PNB, HDFC, Axis, SBI, Mashreq and each credit card). Each one adds a parser that uses the machinery from Phase 11. You can do them in any order, and stop at any point.

### 🙋 Your actions
- **Before each sub-phase:** put 2–3 statements for that bank or card into `data/samples/statements/<name>/`.

### Sub-phases
*(At the start of Phase 12, the agent fills this table from the owner's list of banks and cards.)*

| Sub-phase | Bank / card | Format | Status | Verified on |
|---|---|---|---|---|
| 12a | | | ⬜ | |
| 12b | | | ⬜ | |
| 12c | | | ⬜ | |

### 🤖 Checklist for each sub-phase
- [ ] Detect and parse; the self-check passes on every sample.
- [ ] Tests: real samples from `data/` (skipped if absent) plus a committed synthetic fixture.
- [ ] Credit cards: the statement balance is the amount owed; payments received match the bank-side card-payment transfers; foreign-currency lines keep their original amount and currency.
- [ ] DESIGN.md's parser list updated; a line in the table above.

### 🧪 How you verify (each sub-phase)
1. Import the latest statement → the self-check passes, and the transaction count matches.
2. SMS-captured transactions show as matched, not duplicated.
3. 🎉 **Milestone D** (after the last sub-phase): month-end close is mostly "import statements, confirm, lock".

---

# Milestone E: Polish

## Phase 13: Offline-first (local database and offline entries)

**Status:** ⬜ · **Milestone:** E · **Size:** M · **Depends on:** Phase 2 (can move earlier if offline entry matters to you sooner)

### In plain words
The app keeps a full copy of your data on each device and only downloads what changed, so it opens instantly and works without signal. You can add expenses offline, say in a lift or on a flight. They're saved on the phone and sent automatically when you're back online.

### 🙋 Your actions
- **After:** run 🧪.

### Scope
**In:** delta-sync endpoint; local database; write queue; conflict handling; sync status.

**Out:** sharing data between users (not planned).

### 🤖 Agent checklist
- [ ] 13.1 `GET /api/sync?since=<timestamp>` returns the changed rows of every table, including soft-deleted ones (so devices remove them). Indexes on `updated_at`.
- [ ] 13.2 A local database with Dexie mirroring the tables. The hooks in `src/data/` read from it; thanks to R18, screens don't change.
- [ ] 13.3 Write queue: saves go to the local database and a queue first, are sent when online, and are retried with backoff. IDs are generated on the device (UUIDv7), so nothing needs remapping.
- [ ] 13.4 Conflicts: the last write wins, by `updated_at`. If the server rejects an item (for example, it's in a locked month), the device shows a visible error on that item.
- [ ] 13.5 A sync status indicator (synced / N waiting / offline / error) and a "Sync now" button.
- [ ] 13.6 Tests: delta sync, deletes, queue replay, conflicts. 🙋 Deploy with approval. DESIGN.md, Definition of Done, completion record.

### 🧪 How you verify
1. Turn on Airplane Mode on the iPhone → add two expenses → they show in the app, with "2 waiting".
2. Turn Airplane Mode off → within a few seconds it shows "Synced", and the Mac shows both expenses after a refresh.
3. Delete a transaction on the Mac → it disappears on the iPhone after the next sync.

### Completion record
- Completed on:
- What was built (key files):
- New dependencies:
- Deviations from this plan (and SPEC updates):
- Known issues / follow-ups:
- Owner verified on:

---

## Phase 14: Extras backlog

**Status:** ⬜ · **Milestone:** E · **Depends on:** varies

Pick any item. The agent first turns it into a mini-phase in this file, using the template in §6, and gets your OK before building it.

| Item | What it does | Notes |
|---|---|---|
| Budgets | A monthly budget per category, with progress bars and an alert near the limit | |
| Auto-confirm rules | Trusted recurring items (e.g. Netflix on the HDFC card) skip the Inbox | Opt-in per rule |
| Month-end reminder | A notification on the 1st: "Close last month" | Needs 10d |
| XIRR | True annual return per holding and overall | |
| CAS import | Read the monthly CDSL/NSDL/CAMS statement to check holdings | Local Python (`casparser`) if pdf.js isn't enough |
| Dividends view | Passive income per holding per year; projected dividends | |
| Split expenses | Share a bill with someone and track who owes what | SPEC Q8 |
| Recurring detection | Spot subscriptions and regular bills | |
| Custom domain | Move from workers.dev to your own domain | Configuration only |
| Tax lots (FIFO) | Capital-gains view | SPEC Q9: out of scope for now |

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
| 2026-12-17 | First version: milestones A–E, phases 1–14, agent rules, Definition of Done, owner actions and verification for every phase |
