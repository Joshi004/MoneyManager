/**
 * Build the web app and deploy the Worker (API + web app) to production.
 * Refuses to deploy while production migrations are pending, because new code may need them:
 * run `pnpm db:migrate:remote` first (it takes a backup).
 * Usage: pnpm run deploy   (plain `pnpm deploy` is a built-in pnpm command)
 */
import { spawnSync } from 'node:child_process';
import { apiDir, pendingRemoteMigrations, rootDir, wrangler } from './wrangler';

const pending = pendingRemoteMigrations();
if (pending.length > 0) {
  console.error(`Production has migrations that aren't applied yet: ${pending.join(', ')}`);
  console.error('Run `pnpm db:migrate:remote` (it backs up first), then deploy again.');
  process.exit(1);
}

console.log('Building the web app…');
const build = spawnSync('pnpm', ['--filter', '@mm/web', 'build'], {
  cwd: rootDir,
  stdio: 'inherit',
});
if (build.status !== 0) {
  console.error('Web build failed; nothing was deployed.');
  process.exit(1);
}

wrangler(['deploy']);
console.log(
  `\nDeployed. Check it: open the app, or run \`pnpm logs\` to watch requests (from ${apiDir}).`,
);
