import type { SpendingResponse } from '@mm/core';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { request } from './api';
import { keys } from './keys';

/**
 * The month's spending in the base currency, by category (each at its own level) and by day,
 * without account balances (UX_PLAN U6, `GET /api/spending`). Home and Budgets read it.
 */
export function useSpending(month: string, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: keys.spending(month),
    queryFn: () => request<SpendingResponse>('GET', '/spending', { query: { month } }),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  });
}
