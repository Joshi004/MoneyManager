/**
 * Cloudflare Access JWT check (defence in depth behind the Access login, SPEC §7.5).
 * Access signs a JWT for every request it lets through and sends it in `Cf-Access-Jwt-Assertion`.
 */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';

export const ACCESS_JWT_HEADER = 'Cf-Access-Jwt-Assertion';

export interface AccessConfig {
  /** Team domain with or without `https://`, e.g. `myteam.cloudflareaccess.com`. */
  teamDomain: string;
  /** Application audience (AUD) tag. */
  aud: string;
  /** The only email allowed in (compared case-insensitively). */
  ownerEmail: string;
}

/** `https://<team>.cloudflareaccess.com`: the token issuer and where the public keys live. */
export function teamOrigin(teamDomain: string): string {
  const host = teamDomain
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  return `https://${host}`;
}

// One key set per team domain, kept for the life of the isolate. jose caches the fetched keys
// and refetches them when it sees an unknown key id (Access rotates its keys).
const keySets = new Map<string, JWTVerifyGetKey>();

/** The team's public signing keys, from `<team>/cdn-cgi/access/certs`. */
export function accessKeys(teamDomain: string): JWTVerifyGetKey {
  const origin = teamOrigin(teamDomain);
  let keys = keySets.get(origin);
  if (!keys) {
    keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', origin));
    keySets.set(origin, keys);
  }
  return keys;
}

export class AccessDenied extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AccessDenied';
  }
}

/**
 * Verify an Access token: signature (RS256, team keys), issuer, audience, expiry, and that the
 * email is the owner's. Returns the email, or throws AccessDenied.
 */
export async function verifyAccessJwt(
  token: string,
  config: AccessConfig,
  keys: JWTVerifyGetKey,
): Promise<{ email: string }> {
  let payload;
  try {
    ({ payload } = await jwtVerify(token, keys, {
      issuer: teamOrigin(config.teamDomain),
      audience: config.aud,
      algorithms: ['RS256'],
      requiredClaims: ['exp'],
    }));
  } catch {
    throw new AccessDenied('Your login is not valid or has expired');
  }
  const email = typeof payload.email === 'string' ? payload.email : '';
  if (!email || email.toLowerCase() !== config.ownerEmail.trim().toLowerCase()) {
    throw new AccessDenied('This account is not allowed');
  }
  return { email };
}
