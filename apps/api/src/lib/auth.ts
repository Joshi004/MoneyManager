/**
 * Login check for every `/api` request (Phase 2, checklist 2.5–2.6).
 * Production: a valid Cloudflare Access token for the owner's email, or 401 JSON.
 * The check is skipped only when ENVIRONMENT=development AND the request is for localhost,
 * so a misconfigured production Worker still can't skip it.
 */
import type { ApiErrorBody } from '@mm/core';
import type { Context, MiddlewareHandler } from 'hono';
import type { JWTVerifyGetKey } from 'jose';
import type { AppEnv } from '../env';
import { ACCESS_JWT_HEADER, AccessDenied, accessKeys, verifyAccessJwt } from './access';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function isDevBypass(env: AppEnv['Bindings'], url: string): boolean {
  return env.ENVIRONMENT === 'development' && LOCAL_HOSTS.has(new URL(url).hostname);
}

function unauthorized(c: Context, message: string): Response {
  return c.json<ApiErrorBody>({ error: { code: 'UNAUTHORIZED', message } }, 401);
}

/** `getKeys` is replaceable so tests can sign tokens with their own key. */
export function requireAccess(
  getKeys: (teamDomain: string) => JWTVerifyGetKey = accessKeys,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    if (isDevBypass(c.env, c.req.url)) return next();

    const teamDomain = c.env.ACCESS_TEAM_DOMAIN?.trim();
    const aud = c.env.ACCESS_AUD?.trim();
    const ownerEmail = c.env.OWNER_EMAIL?.trim();
    if (!teamDomain || !aud || !ownerEmail) {
      console.error('Login check is not configured: ACCESS_TEAM_DOMAIN, ACCESS_AUD, OWNER_EMAIL');
      return c.json<ApiErrorBody>(
        { error: { code: 'INTERNAL', message: 'The login check is not configured' } },
        500,
      );
    }

    const token = c.req.header(ACCESS_JWT_HEADER);
    if (!token) return unauthorized(c, 'Please log in');

    try {
      await verifyAccessJwt(token, { teamDomain, aud, ownerEmail }, getKeys(teamDomain));
    } catch (err) {
      if (err instanceof AccessDenied) return unauthorized(c, err.message);
      throw err;
    }
    return next();
  };
}
