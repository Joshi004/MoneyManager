# MoneyManager

A personal money manager: accounts, expenses, income, transfers and (in later phases) month-end tally, investments and automatic capture from bank SMS, emails and statements.

| Document | What it is |
|---|---|
| [SPEC.md](SPEC.md) | What the app does and why (source of truth) |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Build phases, checklists and how to verify each one |
| [DESIGN.md](DESIGN.md) | How it's built: tables, endpoints, screens, calculations |
| [AGENTS.md](AGENTS.md) | Rules for AI agents working on the code |

**Current state:** Phase 1, a local MVP. Everything runs on your Mac; nothing is online and there's no login yet.

## Prerequisites

- **Node.js 22.19 or newer** (24 recommended; see `.nvmrc`). Check with `node -v`.
- **pnpm** through Corepack, which comes with Node. Run once:

  ```sh
  corepack enable
  ```

  The project pins its pnpm version in `package.json`, so Corepack fetches the right one.

## Setup

```sh
pnpm install          # install dependencies
pnpm db:reset:local   # create the local database, apply migrations, add starter categories
pnpm dev              # start the API (:8787) and the web app (:5173)
```

Open **http://localhost:5173**. To try the phone layout, narrow the browser window or use Chrome's device toolbar (⌥⌘I, then the phone icon).

Your data lives in a local database in `apps/api/.wrangler/state/`. It survives restarts of `pnpm dev`. Treat what you enter in Phase 1 as test data.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | API Worker on http://localhost:8787 and web app on http://localhost:5173 (which forwards `/api` to the Worker) |
| `pnpm test` | Unit and API tests: core logic, API (in the Workers runtime) and web helpers |
| `pnpm test:e2e` | End-to-end tests: drives the real app in your installed Google Chrome (about 30 s). Uses its own ports (5199, 8799) and its own throwaway database, so your data is untouched |
| `pnpm test:e2e:report` | Open the HTML report of the last end-to-end run (screenshots and traces of failures) |
| `pnpm typecheck` | TypeScript checks in every package |
| `pnpm lint` | ESLint |
| `pnpm format` | Prettier (writes changes); `pnpm format:check` only checks |
| `pnpm build` | Build the web app and dry-run bundle the Worker |
| `pnpm db:migrate:local` | Apply new database migrations to the local database |
| `pnpm db:seed:local` | Add starter categories and default settings (safe to repeat) |
| `pnpm db:reset:local` | **Delete the local database** and recreate it (migrate + seed) |

To change the database schema: edit `apps/api/src/db/schema.ts`, run `pnpm --filter @mm/api db:generate` to create a new migration, then `pnpm db:migrate:local`. Never edit a migration that has already been applied.

## Project layout

```
apps/api        Hono API on Cloudflare Workers + D1 database (local in Phase 1)
apps/web        React web app (Vite, Tailwind, shadcn/ui, TanStack Query)
packages/core   Shared types, validation, money maths, balances, summaries (pure, tested)
scripts/        Local scripts (imports and tools, from later phases)
data/           Your private files: never committed (see data/README.md)
```

## Troubleshooting

- **`pnpm: command not found`**: run `corepack enable`, then open a new terminal.
- **Port 5173 or 8787 already in use**: another `pnpm dev` is probably running. Stop it with Ctrl+C in its terminal.
- **"Can't reach the server"** in the app: the API isn't running. Start `pnpm dev` from the project folder (not from `apps/web`).
- **Start over with an empty database**: `pnpm db:reset:local`.
