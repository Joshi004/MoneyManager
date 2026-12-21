/**
 * The service token in the Mac's login Keychain (SPEC §7.5, v0.29), through Apple's `security`
 * command, as the weekly backup does for its Cloudflare token.
 *
 * Two generic passwords under the service `money-manager-inbox`: accounts `client-id` and
 * `client-secret`. The secret is typed at `security`'s own hidden prompt, so it never appears on a
 * command line, on screen, in a file or in a log.
 */
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import type { ServiceToken } from './sweep';

export const KEYCHAIN_SERVICE = 'money-manager-inbox';
const CLIENT_ID = 'client-id';
const CLIENT_SECRET = 'client-secret';

/** Runs `security`; replaceable in tests. `interactive` hands it the terminal. */
export type SecurityRunner = (args: string[], interactive?: boolean) => SpawnSyncReturns<string>;

export const runSecurity: SecurityRunner = (args, interactive = false) =>
  spawnSync('security', args, {
    encoding: 'utf8',
    stdio: interactive ? 'inherit' : ['ignore', 'pipe', 'pipe'],
  });

function find(account: string, run: SecurityRunner): string | null {
  const r = run(['find-generic-password', '-s', KEYCHAIN_SERVICE, '-a', account, '-w']);
  const value = r.status === 0 ? (r.stdout ?? '').trim() : '';
  return value || null;
}

export function readClientId(run: SecurityRunner = runSecurity): string | null {
  return find(CLIENT_ID, run);
}

/** Both parts of the token, or null when either is missing. */
export function readToken(run: SecurityRunner = runSecurity): ServiceToken | null {
  const clientId = find(CLIENT_ID, run);
  const clientSecret = clientId ? find(CLIENT_SECRET, run) : null;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** Stores the Client ID (an identifier, not the secret). True when saved. */
export function saveClientId(clientId: string, run: SecurityRunner = runSecurity): boolean {
  const r = run([
    'add-generic-password',
    '-U',
    '-s',
    KEYCHAIN_SERVICE,
    '-a',
    CLIENT_ID,
    '-l',
    'MoneyManager inbox token: Client ID',
    '-w',
    clientId,
  ]);
  return r.status === 0;
}

/**
 * Stores the Client Secret. `-w` comes last with no value, so `security` asks for it twice at
 * its own prompt, without echoing it. The caller must release the terminal first.
 */
export function promptAndSaveSecret(run: SecurityRunner = runSecurity): boolean {
  const r = run(
    [
      'add-generic-password',
      '-U',
      '-s',
      KEYCHAIN_SERVICE,
      '-a',
      CLIENT_SECRET,
      '-l',
      'MoneyManager inbox token: Client Secret',
      '-w',
    ],
    true,
  );
  return r.status === 0;
}

/** Removes both parts. True when something was removed. */
export function forgetToken(run: SecurityRunner = runSecurity): boolean {
  let removed = false;
  for (const account of [CLIENT_ID, CLIENT_SECRET]) {
    const r = run(['delete-generic-password', '-s', KEYCHAIN_SERVICE, '-a', account]);
    if (r.status === 0) removed = true;
  }
  return removed;
}
