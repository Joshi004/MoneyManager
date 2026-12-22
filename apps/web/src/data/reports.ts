import type { MonthSpan, ReportQuery, ReportResponse } from '@mm/core';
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

/**
 * Stats' two reports (UX_PLAN U13): the period's, and the comparison span's (the previous period,
 * the 12 months before and one more; `comparisonSpan` in core) with the same filters and currency.
 * The comparison leaves an account filter's balance out (R19). Without a span (All) it is off and
 * `compare` is null (its disabled query would otherwise read the period's own cached report).
 */
export function useStatsReports(
  query: ReportQuery,
  compare: MonthSpan | null,
  options: { enabled?: boolean } = {},
) {
  const enabled = options.enabled ?? true;
  const report = useReport(query, { enabled });
  const { from: _from, to: _to, ...filters } = query;
  const compareQuery: ReportQuery = compare
    ? { ...filters, from: compare.from, to: compare.to, withBalance: 'false' }
    : filters;
  const comparison = useReport(compareQuery, { enabled: enabled && compare !== null });
  return { report, compare: compare ? comparison : null };
}

/** The report once, outside a screen's query (e.g. for an export). */
export function fetchReport(query: ReportQuery): Promise<ReportResponse> {
  return request<ReportResponse>('GET', '/reports', { query: { ...query } });
}
