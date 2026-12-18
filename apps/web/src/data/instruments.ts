import type { InstrumentWithFolios } from '@mm/core';
import { useQuery } from '@tanstack/react-query';
import { request } from './api';
import { keys } from './keys';

/**
 * Instruments with their folios and what each folio holds now (SPEC §6.6), for choosing a
 * holding on the transaction form. Refreshed whenever a transaction changes (it may move a trade).
 */
export function useInstruments(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: keys.instruments,
    queryFn: () => request<InstrumentWithFolios[]>('GET', '/instruments'),
    staleTime: 5 * 60_000,
    ...options,
  });
}
