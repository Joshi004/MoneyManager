/** Hono environment: Worker bindings available on `c.env`. */
export interface AppEnv {
  Bindings: {
    DB: D1Database;
  };
}
