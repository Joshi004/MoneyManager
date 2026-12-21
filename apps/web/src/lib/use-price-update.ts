import { toast } from 'sonner';
import { useUpdatePrices } from '@/data';

const JOB_LABEL: Record<string, string> = {
  'stock-prices': 'Stock prices',
  'mf-navs': 'Fund NAVs',
};

/**
 * Update prices (SPEC §6.6, v0.16): fetches the latest stock prices and fund NAVs now and says how
 * it went. Used by Investments' button and the ⌘K palette.
 */
export function useRunPriceUpdate(): { run: () => Promise<void>; pending: boolean } {
  const update = useUpdatePrices();
  async function run() {
    try {
      const runs = await update.mutateAsync();
      if (runs.every((r) => r.status === 'success')) {
        toast.success('Prices updated', { description: runs.map((r) => r.message).join(' ') });
        return;
      }
      for (const r of runs) {
        const label = JOB_LABEL[r.job] ?? r.job;
        if (r.status === 'success') toast.success(`${label} updated`, { description: r.message });
        else toast.error(`${label} failed: ${r.message ?? 'unknown error'}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update prices');
    }
  }
  return { run, pending: update.isPending };
}
