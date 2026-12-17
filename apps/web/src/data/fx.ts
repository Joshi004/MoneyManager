import type { FxRateResponse } from '@mm/core';
import { useQuery } from '@tanstack/react-query';
import { request } from './api';
import { keys } from './keys';

/**
 * The current rate "1 from = x to", with its date and whether it's fresh (≤ 7 days old).
 * Used to show the rate a transaction will be valued at, and to estimate a foreign spend.
 */
export function useFxRate(from: string | null, to: string, enabled = true) {
  return useQuery({
    queryKey: keys.fxRate(from ?? '', to),
    queryFn: () => request<FxRateResponse>('GET', '/fx/rate', { query: { from: from ?? '', to } }),
    enabled: enabled && from !== null && from !== to && /^[A-Z]{3}$/.test(from),
    staleTime: 60 * 60_000,
    retry: false,
  });
}
