/**
 * MoneyManager Worker entry: HTTP requests go to the Hono app (src/app.ts); Cron Triggers
 * (wrangler.jsonc `triggers.crons`) go to the job dispatcher (src/jobs/registry.ts).
 */
import { app } from './app';
import type { Bindings } from './env';
import { runScheduled } from './jobs/registry';

export default {
  fetch: app.fetch,
  scheduled(controller, env, ctx) {
    ctx.waitUntil(runScheduled(controller.cron, env));
  },
} satisfies ExportedHandler<Bindings>;
