import { QueryClient, dehydrate, hydrate } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { asLastGood, persistOptions } from './persist';

describe('what the device keeps', () => {
  it('data whose refresh failed stays, as the last good answer; a query without data does not', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const fail = () => Promise.reject(new Error('no answer'));
    qc.setQueryData(['accounts'], [{ id: 'bank' }], { updatedAt: 1000 });
    await qc.prefetchQuery({ queryKey: ['accounts'], queryFn: fail });
    await qc.prefetchQuery({ queryKey: ['never'], queryFn: fail });
    expect(qc.getQueryState(['accounts'])?.status).toBe('error');

    const written = asLastGood({
      timestamp: 0,
      buster: '',
      clientState: dehydrate(qc, persistOptions.dehydrateOptions),
    });
    const next = new QueryClient();
    hydrate(next, JSON.parse(JSON.stringify(written.clientState)));
    expect(next.getQueryState(['accounts'])).toMatchObject({
      status: 'success',
      error: null,
      errorUpdatedAt: 0,
      dataUpdatedAt: 1000,
      data: [{ id: 'bank' }],
    });
    expect(next.getQueryState(['never'])).toBeUndefined();
  });
});
