import type { MonthSummaryResponse } from '@mm/core';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { request } from './api';
import { keys } from './keys';

export function useSummary(month: string) {
  return useQuery({
    queryKey: keys.summary(month),
    queryFn: () => request<MonthSummaryResponse>('GET', '/summary', { query: { month } }),
    placeholderData: keepPreviousData,
  });
}
