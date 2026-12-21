# AGENTS.md: rules for AI agents working on MoneyManager

Read these before doing anything:

| Document | What it is |
|---|---|
| [SPEC.md](SPEC.md) | **What and why**: the single source of truth for behaviour |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Phases in order, each with a checklist, owner actions and verification. Its §3 "Rules for AI agents" is authoritative; this file summarises it |
| [DESIGN.md](DESIGN.md) | **How it's built**: tables, endpoints, screens, calculations, decisions. Keep it current |
| [UX_PLAN.md](UX_PLAN.md) | Milestone F, the UX overhaul: phases U0–U16, run exactly like the phases above (same rules, Definition of Done and completion record), with the owner's decisions D1–D15 (SPEC v0.30) |
| [docs/ux/research/](docs/ux/research/) | The research notes behind UX_PLAN.md; each U-phase links the sections it needs |

## How to work

- Work on **one phase**: the one the owner names, otherwise the first phase that isn't ✅. Read the previous phase's completion record first. U-phases (UX_PLAN.md) follow the order of its §1 dashboard.
- Build only what the phase lists as in scope. If something from a later phase seems needed, ask.
- At a 🙋 item, stop and ask the owner. Never pretend an owner step was done.
- To change what gets built: update **SPEC.md first** (changelog + decision log), then IMPLEMENTATION_PLAN.md, then the code.
- Tick checklist items in IMPLEMENTATION_PLAN.md as you finish them, so a later session can resume.

## Hard rules

- **Git is read-only** (R9). Never commit, add, push, pull, branch, checkout, stash, reset, revert, merge, rebase or tag unless the owner asks for that exact operation. Leave changes in the working tree, list the changed files and suggest a commit message.
- **Private data** (R10): nothing from `data/` or `backups/` is ever committed, uploaded or pasted anywhere. Committed fixtures are synthetic or fully masked.
- **Secrets** (R11) go in `.dev.vars` (local, git-ignored) or `wrangler secret put`. Never in code, config or logs.
- **Ask before anything outward-facing** (R6): creating Cloudflare resources, deploying, production migrations or imports, tokens or secrets. From Phase 2 on, run `pnpm db:backup` before any production migration or import (R7).
- **Third-party UIs change** (R8): check the current official docs for Cloudflare, Google Cloud, iOS Shortcuts, Gmail.

## Engineering conventions

- TypeScript strict everywhere. All API input is validated with Zod schemas from `packages/core`. Errors use `{ "error": { "code": "...", "message": "..." } }` (R12).
- **Money** is integer minor units plus a currency code. Never floats. Exchange rates go through the shared `convert()` function with explicit rounding (R13).
- A transaction's `date` is the local calendar date `YYYY-MM-DD`; timestamps are UTC ISO strings (R14).
- Every user-data table has `id` (UUIDv7), `created_at`, `updated_at`, `deleted_at`. Soft delete only. Accounts, categories and instruments are closed or archived, never deleted (R15).
- Business logic lives in `packages/core` (and `packages/parsers` from Phase 9) as pure, unit-tested functions. API routes stay thin (R16).
- Never edit an applied migration; add a new one. Destructive schema changes need the owner's approval and a backup (R17).
- The web app reads and writes data **only** through hooks in `apps/web/src/data/`, never `fetch` in components (R18; enforced by ESLint).
- Workers free plan ≈ 10 ms CPU per request: heavy work (PDF parsing, imports, backups) runs in the browser or local scripts (R19).
- Prefer the simplest thing that meets the spec; add dependencies only when they clearly save work and list them in the completion record (R20).

## UI conventions

- Mobile-first, one-handed: main actions within thumb reach, tap targets ≥ 44 px, fewest fields, smart defaults (today, last-used account, recent categories) (R21).
- Income green, expenses in the default text colour, transfers muted; amounts always show their currency; follow system light/dark; confirm destructive actions (R22).

## Commands

| Command | What it does |
|---|---|
| `pnpm install` | Install dependencies (run `corepack enable` once first) |
| `pnpm dev` | API Worker on :8787 + web app on http://localhost:5173 |
| `pnpm build` | Build all packages |
| `pnpm test` | Unit tests (core, web helpers) + API tests (in the Workers runtime) |
| `pnpm test:e2e` | End-to-end UI tests (Playwright, installed Chrome, separate database and ports). Add or update them for every user-facing change |
| `pnpm typecheck` | `tsc --noEmit` in every package |
| `pnpm lint` / `pnpm format` | ESLint / Prettier |
| `pnpm db:migrate:local` | Apply D1 migrations to the local database |
| `pnpm db:seed:local` | Seed starter categories and settings (idempotent) |
| `pnpm db:reset:local` | Delete the local database, migrate, seed |
| `pnpm sms:sweep` | Mac SMS sweep console, run by the owner: sends missed bank SMS from the last N days to the Inbox (Phase 10b) |

## Finishing a phase

Meet the Definition of Done (IMPLEMENTATION_PLAN.md §4): all checks green, tests for new logic, DESIGN.md and README.md updated, completion record filled in, status 🔍. Mark ✅ only after the owner confirms verification.
