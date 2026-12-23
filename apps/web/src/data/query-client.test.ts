import { onlineManager } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from './query-client';

describe('createQueryClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    onlineManager.setOnline(true);
  });

  it('starts offline when the device is, so queries keep their cached data (U16)', () => {
    vi.stubGlobal('navigator', { onLine: false });
    createQueryClient();
    expect(onlineManager.isOnline()).toBe(false);
  });

  it('starts online otherwise', () => {
    onlineManager.setOnline(false);
    vi.stubGlobal('navigator', { onLine: true });
    createQueryClient();
    expect(onlineManager.isOnline()).toBe(true);
  });
});
