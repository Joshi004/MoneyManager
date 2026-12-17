import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// API tests run inside the Workers runtime (Miniflare) with an isolated local D1 database.
export default defineConfig(async () => {
  const migrations = await readD1Migrations(
    fileURLToPath(new URL('./migrations', import.meta.url)),
  );
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          // Tests call the API on localhost, where development skips the login check;
          // test/auth.test.ts overrides these to test the production check.
          bindings: {
            TEST_MIGRATIONS: migrations,
            ENVIRONMENT: 'development',
            OWNER_EMAIL: 'owner@example.com',
          },
        },
      }),
    ],
    test: {
      include: ['test/**/*.test.ts'],
      setupFiles: ['./test/setup.ts'],
    },
  };
});
