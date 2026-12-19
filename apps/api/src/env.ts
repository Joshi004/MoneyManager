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
  /**
   * `fixture` makes the price fetchers return fixed prices instead of calling the internet (E2E
   * tests): every stock ₹200, every fund NAV ₹20, dated today. Honoured only in development.
   */
  PRICE_SOURCE?: string;
  /** Kite Connect app key and secret (Phase 8). Local: `.dev.vars`; production: secrets. */
  KITE_API_KEY?: string;
  KITE_API_SECRET?: string;
  /** `fixture`: the Kite check skips Kite and reads synthetic holdings (E2E). Development only. */
  KITE_SOURCE?: string;
}

/** Hono environment: Worker bindings available on `c.env`. */
export interface AppEnv {
  Bindings: Bindings;
}
