import type { KiteHolding, ReportQuery, TransactionQuery } from '@mm/core';

/** TanStack Query keys. Invalidate by prefix, e.g. ['transactions']. */
export const keys = {
  accounts: ['accounts'] as const,
  categories: ['categories'] as const,
  labels: ['labels'] as const,
  instruments: ['instruments'] as const,
  instrument: (id: string) => ['instruments', 'one', id] as const,
  portfolio: ['portfolio'] as const,
  settings: ['settings'] as const,
  spending: (month: string) => ['spending', month] as const,
  categoryLimitsAll: ['category-limits'] as const,
  categoryLimits: (month: string) => ['category-limits', 'month', month] as const,
  categoryLimitHistory: (categoryId: string) => ['category-limits', 'history', categoryId] as const,
  transactions: (filters: TransactionQuery) => ['transactions', 'list', filters] as const,
  transaction: (id: string) => ['transactions', 'one', id] as const,
  /** Kept for offline use, from this date on (data/offline.ts). */
  offlineWindow: (from: string) => ['transactions', 'window', from] as const,
  fxRate: (from: string, to: string) => ['fx', from, to] as const,
  jobs: ['jobs'] as const,
  inbox: ['inbox'] as const,
  statements: ['statements'] as const,
  months: ['months', 'list'] as const,
  month: (month: string) => ['months', 'one', month] as const,
  report: (query: ReportQuery) => ['reports', query] as const,
  kiteCompare: (holdings: readonly KiteHolding[]) => ['kite', 'compare', holdings] as const,
};
