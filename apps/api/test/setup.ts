import { applyD1Migrations } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { seedStatements } from '../src/db/seed';

// Runs before each test file: schema + starter categories in a fresh, isolated database.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
await env.DB.batch(seedStatements('2026-01-01T00:00:00.000Z').map((s) => env.DB.prepare(s)));
