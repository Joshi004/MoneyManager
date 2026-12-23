import { overlaySpending, type SpendingResponse } from '@mm/core';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { request } from './api';
import { keys } from './keys';
import { withData } from './offline';
import { useOutboxOps } from './outbox';

/**
 * The month's spending in the base currency, by category (each at its own level) and by day,
 * without account balances (UX_PLAN U6, `GET /api/spending`). Home and Budgets read it. It
 * includes the entries that wait on this device (SPEC §7.4, v0.53).
 */
export function useSpending(month: string, options: { enabled?: boolean } = {}) {
  const ops = useOutboxOps();
  const waiting = ops.length > 0;
  const query = useQuery({
    queryKey: keys.spending(month),
    queryFn: () => request<SpendingResponse>('GET', '/spending', { query: { month } }),
    // The previous month's figures stay while this one loads, with their own waiting entries.
    placeholderData: waiting
      ? (data, from) => data && from && overlaySpending(data, ops, from.state.dataUpdatedAt)
      : keepPreviousData,
    enabled: options.enabled ?? true,
  });
  const answer = waiting && !query.isPlaceholderData ? query.data : undefined;
  const at = waiting ? query.dataUpdatedAt : 0;
  const data = useMemo(() => answer && overlaySpending(answer, ops, at), [answer, ops, at]);
  return withData(query, data);
}
