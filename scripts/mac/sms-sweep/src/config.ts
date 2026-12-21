/**
 * The sweep's settings on this Mac: the app's address and the last scan. No secrets: the token is
 * in the Keychain (keychain.ts).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const CONFIG_PATH = join(
  homedir(),
  'Library/Application Support/MoneyManager/sms-sweep.json',
);

export interface LastScan {
  /** When the scan finished, UTC ISO. */
  at: string;
  days: number;
  sent: number;
  added: number;
  duplicates: number;
}

export interface SweepConfig {
  serverUrl?: string;
  lastScan?: LastScan;
}

/** The saved settings, or none when the file is missing or unreadable. */
export function loadConfig(path: string = CONFIG_PATH): SweepConfig {
  try {
    const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));
    if (!raw || typeof raw !== 'object') return {};
    const { serverUrl, lastScan } = raw as SweepConfig;
    return {
      ...(typeof serverUrl === 'string' ? { serverUrl } : {}),
      ...(lastScan && typeof lastScan.at === 'string' ? { lastScan } : {}),
    };
  } catch {
    return {};
  }
}

export function saveConfig(config: SweepConfig, path: string = CONFIG_PATH): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
}
