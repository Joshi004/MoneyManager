import type { ReportQuery, ReportResponse } from '@mm/core';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { request } from './api';
import { keys } from './keys';

/** The Reports page's data (SPEC §6.9). Every ledger change invalidates `['reports']`. */
export function useReport(query: ReportQuery, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: keys.report(query),
    queryFn: () => request<ReportResponse>('GET', '/reports', { query: { ...query } }),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  });
}

/** The report once, outside a screen's query (e.g. for an export). */
export function fetchReport(query: ReportQuery): Promise<ReportResponse> {
  return request<ReportResponse>('GET', '/reports', { query: { ...query } });
}
