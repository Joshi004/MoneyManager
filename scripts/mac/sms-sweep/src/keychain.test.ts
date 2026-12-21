/** The Keychain calls, with `security` replaced: the real Keychain is never touched. */
import type { SpawnSyncReturns } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  KEYCHAIN_SERVICE,
  forgetToken,
  promptAndSaveSecret,
  readToken,
  saveClientId,
  type SecurityRunner,
} from './keychain';

function fakeSecurity(items: Record<string, string>) {
  const calls: { args: string[]; interactive: boolean }[] = [];
  const run: SecurityRunner = (args, interactive = false) => {
    calls.push({ args, interactive });
    const account = args[args.indexOf('-a') + 1] ?? '';
    const found = args[0] === 'find-generic-password' ? items[account] : undefined;
    const ok = args[0] !== 'find-generic-password' || found !== undefined;
    return { status: ok ? 0 : 44, stdout: found ? `${found}\n` : '' } as SpawnSyncReturns<string>;
  };
  return { run, calls };
}

describe('the token in the Keychain', () => {
  it('reads both parts, or nothing when one is missing', () => {
    const both = fakeSecurity({ 'client-id': 'abc.access', 'client-secret': 's3cret' });
    expect(readToken(both.run)).toEqual({ clientId: 'abc.access', clientSecret: 's3cret' });
    expect(both.calls[0]?.args).toEqual([
      'find-generic-password',
      '-s',
      KEYCHAIN_SERVICE,
      '-a',
      'client-id',
      '-w',
    ]);
    expect(readToken(fakeSecurity({ 'client-id': 'abc.access' }).run)).toBeNull();
    expect(readToken(fakeSecurity({}).run)).toBeNull();
  });

  it('never puts the secret on the command line: security asks for it itself', () => {
    const { run, calls } = fakeSecurity({});
    expect(saveClientId('abc.access', run)).toBe(true);
    expect(promptAndSaveSecret(run)).toBe(true);
    expect(calls[0]?.args.at(-1)).toBe('abc.access');
    const secretCall = calls[1];
    expect(secretCall?.interactive).toBe(true);
    expect(secretCall?.args).toContain('client-secret');
    expect(secretCall?.args.at(-1)).toBe('-w'); // -w last, without a value: a hidden prompt
  });

  it('forgets both parts', () => {
    const { run, calls } = fakeSecurity({});
    expect(forgetToken(run)).toBe(true);
    expect(calls.map((c) => c.args[0])).toEqual([
      'delete-generic-password',
      'delete-generic-password',
    ]);
  });
});
