import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadConfig, saveConfig, type SweepConfig } from './config';

describe('the settings file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sms-sweep-config-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('is empty when missing or unreadable', () => {
    expect(loadConfig(join(dir, 'missing.json'))).toEqual({});
    const bad = join(dir, 'bad.json');
    writeFileSync(bad, '{ not json');
    expect(loadConfig(bad)).toEqual({});
  });

  it('saves and loads the address and the last scan, creating the folder', () => {
    const path = join(dir, 'nested', 'sms-sweep.json');
    const config: SweepConfig = {
      serverUrl: 'https://money-manager.example.workers.dev',
      lastScan: { at: '2026-12-21T10:00:00.000Z', days: 3, sent: 5, added: 2, duplicates: 3 },
    };
    saveConfig(config, path);
    expect(loadConfig(path)).toEqual(config);
  });
});
