import type { JobsResponse } from '@mm/core';
import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { api } from './helpers';

const post = (messages: { body: string; channel: string; receivedAt: string }[]) =>
  api('POST', '/inbox', { messages });

describe('GET /api/jobs: capture (SPEC §7.6, v0.48)', () => {
  it('lists every channel, "never" (null) without messages', async () => {
    const res = await api<JobsResponse>('GET', '/jobs');
    expect(res.status).toBe(200);
    expect(res.body.capture).toEqual([
      { channel: 'shortcut', lastReceivedAt: null },
      { channel: 'mac', lastReceivedAt: null },
      { channel: 'paste', lastReceivedAt: null },
    ]);
    expect(res.body.jobs.map((j) => j.name)).toEqual(['fx-rates', 'stock-prices', 'mf-navs']);
  });

  it('gives the newest received time per channel and ignores deleted messages', async () => {
    expect(
      (
        await post([
          { body: 'Capture one', channel: 'shortcut', receivedAt: '2026-12-20T08:00:00Z' },
          { body: 'Capture two', channel: 'shortcut', receivedAt: '2026-12-22T09:30:00Z' },
          { body: 'Capture three', channel: 'paste', receivedAt: '2026-12-02T10:00:00Z' },
          { body: 'Capture four', channel: 'paste', receivedAt: '2026-12-23T07:00:00Z' },
        ])
      ).status,
    ).toBe(201);
    await env.DB.prepare(
      `UPDATE raw_messages SET deleted_at = '2026-12-23T08:00:00.000Z' WHERE body = 'Capture four'`,
    ).run();
    const { capture } = (await api<JobsResponse>('GET', '/jobs')).body;
    expect(capture).toEqual([
      { channel: 'shortcut', lastReceivedAt: '2026-12-22T09:30:00.000Z' },
      { channel: 'mac', lastReceivedAt: null },
      { channel: 'paste', lastReceivedAt: '2026-12-02T10:00:00.000Z' },
    ]);
  });
});
