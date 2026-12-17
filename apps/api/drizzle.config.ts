import { defineConfig } from 'drizzle-kit';

// Generates SQL migrations from src/db/schema.ts into ./migrations.
// Migrations are applied with wrangler (`pnpm db:migrate:local`), never by drizzle-kit.
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './migrations',
});
