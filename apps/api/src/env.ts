/** Worker bindings (wrangler.jsonc, `.dev.vars`, secrets). */
export interface Bindings {
  DB: D1Database;
  /** `production` (wrangler.jsonc) or `development` (`.dev.vars`, local only). */
  ENVIRONMENT: string;
  /** Cloudflare Access team domain, e.g. `myteam.cloudflareaccess.com` (not secret). */
  ACCESS_TEAM_DOMAIN: string;
  /** Access application audience (AUD) tag (not secret). */
  ACCESS_AUD: string;
  /** The only email allowed in. A secret: `wrangler secret put OWNER_EMAIL`. */
  OWNER_EMAIL?: string;
  /**
   * `fixture` makes the exchange-rate fetcher return fixed rates instead of calling the internet
   * (E2E tests). Honoured only when ENVIRONMENT is `development`.
   */
  FX_SOURCE?: string;
}

/** Hono environment: Worker bindings available on `c.env`. */
export interface AppEnv {
  Bindings: Bindings;
}
