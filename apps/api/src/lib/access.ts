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
  /**
   * Client ID of the Access service token the capture channels use (Phase 10, SPEC v0.28),
   * e.g. `abc….access`. Unset: no service token is accepted.
   */
  inboxClientId?: string;
}

/**
 * Who a valid token belongs to. `owner`: the owner's Google login, allowed everywhere.
 * `inbox`: the capture channels' service token, which the middleware allows only on
 * `POST /api/inbox`.
 */
export type AccessIdentity = { kind: 'owner'; email: string } | { kind: 'inbox' };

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
 * Verify an Access token: signature (RS256, team keys), issuer, audience and expiry. Then:
 * - a token with an email is the owner's login if the email is the owner's;
 * - a token without an email is a service token (Access puts its Client ID in `common_name`
 *   and leaves `sub` empty), accepted if that Client ID is the configured `inboxClientId`.
 * Returns who it is, or throws AccessDenied.
 */
export async function verifyAccessJwt(
  token: string,
  config: AccessConfig,
  keys: JWTVerifyGetKey,
): Promise<AccessIdentity> {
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
  if (email) {
    if (email.toLowerCase() !== config.ownerEmail.trim().toLowerCase()) {
      throw new AccessDenied('This account is not allowed');
    }
    return { kind: 'owner', email };
  }
  const clientId = typeof payload.common_name === 'string' ? payload.common_name : '';
  const inboxClientId = config.inboxClientId?.trim();
  if (clientId && inboxClientId && clientId === inboxClientId) return { kind: 'inbox' };
  throw new AccessDenied('This account is not allowed');
}
