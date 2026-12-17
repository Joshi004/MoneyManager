import { env } from 'cloudflare:workers';
import { Hono } from 'hono';
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type CryptoKey,
  type JWK,
  type JWTVerifyGetKey,
} from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AppEnv } from '../src/env';
import { app } from '../src/app';
import { teamOrigin } from '../src/lib/access';
import { requireAccess } from '../src/lib/auth';

const TEAM = 'test-team.cloudflareaccess.com';
const ISS = `https://${TEAM}`;
const AUD = 'test-aud-tag';
const OWNER = 'owner@example.com';
const PROD_URL = 'https://money-manager.example.workers.dev/api/ping';

const prodEnv: AppEnv['Bindings'] = {
  DB: env.DB,
  ENVIRONMENT: 'production',
  ACCESS_TEAM_DOMAIN: TEAM,
  ACCESS_AUD: AUD,
  OWNER_EMAIL: OWNER,
};

let privateKey: CryptoKey;
let otherKey: CryptoKey;
let keys: JWTVerifyGetKey;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair('RS256')).privateKey;
  const jwk: JWK = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  keys = createLocalJWKSet({ keys: [jwk] });
});

interface TokenOptions {
  email?: string;
  aud?: string;
  iss?: string;
  exp?: number | string;
  key?: CryptoKey;
}

function token(o: TokenOptions = {}): Promise<string> {
  return new SignJWT({ email: o.email ?? OWNER, type: 'app' })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(o.iss ?? ISS)
    .setAudience([o.aud ?? AUD])
    .setSubject('user-id')
    .setIssuedAt()
    .setExpirationTime(o.exp ?? '1h')
    .sign(o.key ?? privateKey);
}

/** A tiny app behind the middleware, using the test key set instead of the team's real keys. */
function guarded() {
  const a = new Hono<AppEnv>();
  a.use(
    '/api/*',
    requireAccess(() => keys),
  );
  a.get('/api/ping', (c) => c.json({ ok: true }));
  return a;
}

async function call(
  headers: Record<string, string>,
  bindings: AppEnv['Bindings'] = prodEnv,
  url = PROD_URL,
) {
  const res = await guarded().request(url, { headers }, bindings);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

describe('Access login check (production)', () => {
  it('lets a valid token for the owner through', async () => {
    const res = await call({ 'Cf-Access-Jwt-Assertion': await token() });
    expect(res).toEqual({ status: 200, body: { ok: true } });
  });

  it('accepts the owner email in any letter case', async () => {
    const res = await call({
      'Cf-Access-Jwt-Assertion': await token({ email: 'Owner@Example.COM' }),
    });
    expect(res.status).toBe(200);
  });

  it('rejects a missing header with 401 JSON', async () => {
    const res = await call({});
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: { code: 'UNAUTHORIZED', message: 'Please log in' } });
  });

  it.each<[string, () => Promise<string>]>([
    ['wrong audience', () => token({ aud: 'another-app' })],
    ['wrong issuer', () => token({ iss: 'https://other-team.cloudflareaccess.com' })],
    ['expired token', () => token({ exp: Math.floor(Date.now() / 1000) - 3600 })],
    ['wrong signing key', () => token({ key: otherKey })],
    ['wrong email', () => token({ email: 'someone.else@example.com' })],
    ['garbage', async () => 'not-a-jwt'],
  ])('rejects %s with 401', async (_name, make) => {
    const res = await call({ 'Cf-Access-Jwt-Assertion': await make() });
    expect(res.status).toBe(401);
    expect((res.body.error as { code: string }).code).toBe('UNAUTHORIZED');
  });

  it('fails closed with 500 when the check is not configured', async () => {
    const res = await call(
      { 'Cf-Access-Jwt-Assertion': await token() },
      { ...prodEnv, ACCESS_AUD: '' },
    );
    expect(res.status).toBe(500);
  });
});

describe('development bypass', () => {
  const devEnv = { ...prodEnv, ENVIRONMENT: 'development' };

  it('skips the check for localhost in development', async () => {
    const res = await call({}, devEnv, 'http://localhost:8787/api/ping');
    expect(res.status).toBe(200);
  });

  it('never skips it in production, even on localhost', async () => {
    const res = await call({}, prodEnv, 'http://localhost:8787/api/ping');
    expect(res.status).toBe(401);
  });

  it('never skips it for a non-local address, even in development', async () => {
    const res = await call({}, devEnv, PROD_URL);
    expect(res.status).toBe(401);
  });
});

describe('the real app', () => {
  it('protects every /api route in production', async () => {
    for (const path of ['/api/health', '/api/accounts', '/api/transactions']) {
      const res = await app.request(
        `https://money-manager.example.workers.dev${path}`,
        {},
        prodEnv,
      );
      expect(res.status, path).toBe(401);
    }
  });
});

describe('teamOrigin', () => {
  it('normalises the team domain', () => {
    expect(teamOrigin(TEAM)).toBe(ISS);
    expect(teamOrigin(`https://${TEAM}/`)).toBe(ISS);
    expect(teamOrigin(` ${TEAM} `)).toBe(ISS);
  });
});
