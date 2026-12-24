import type { TransactionQuery } from '@mm/core';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  fetchTransactionsForExport,
  useAccounts,
  useCategories,
  useInstruments,
  useSettings,
} from '@/data';
import { CSV_TYPE, saveFile } from './download';

/**
 * Export CSV for the Transactions list (PLAN 6.x, UX_PLAN U9.4): every transaction the filtered
 * list shows, fetched in full (not just the loaded page), saved as
 * `moneymanager-transactions-<span>.csv`.
 */
export function useExportTransactions(query: TransactionQuery, span: string) {
  const accounts = useAccounts();
  const categories = useCategories();
  const instruments = useInstruments();
  const { data: settings } = useSettings();
  const [exporting, setExporting] = useState(false);

  async function exportCsv() {
    setExporting(true);
    try {
      // The file's builder loads with the first export (the main chunk has a budget).
      const [list, { transactionsCsv }] = await Promise.all([
        fetchTransactionsForExport(query),
        import('./csv'),
      ]);
      const csv = transactionsCsv(
        list,
        accounts.data ?? [],
        categories.data ?? [],
        settings?.baseCurrency ?? 'INR',
        instruments.data ?? [],
      );
      await saveFile(`moneymanager-transactions-${span}.csv`, csv, CSV_TYPE);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed');
    } finally {
      setExporting(false);
    }
  }

  return { exporting, exportCsv };
}
