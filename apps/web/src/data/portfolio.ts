import type {
  FolioCreate,
  FolioUpdate,
  InstrumentCreate,
  InstrumentDetail,
  InstrumentUpdate,
  ManualTradeCreate,
  PortfolioView,
  PriceSet,
  Transaction,
} from '@mm/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from './api';
import { keys } from './keys';

/** The portfolio screen (SPEC §6.6, v0.13): holdings, totals and allocation at the latest prices. */
export function usePortfolio() {
  return useQuery({
    queryKey: keys.portfolio,
    queryFn: () => request<PortfolioView>('GET', '/portfolio'),
  });
}

/** One instrument's page: folios, trades, prices, dividends. */
export function useInstrument(id: string | undefined) {
  return useQuery({
    queryKey: keys.instrument(id ?? ''),
    queryFn: () => request<InstrumentDetail>('GET', `/instruments/${id}`),
    enabled: Boolean(id),
  });
}

/**
 * Holdings feed the portfolio, the transaction form's pickers and, through booked profit and
 * units, the months and transactions.
 */
function useInvalidatePortfolio() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.portfolio }),
      qc.invalidateQueries({ queryKey: keys.instruments }),
      qc.invalidateQueries({ queryKey: ['months'] }),
      qc.invalidateQueries({ queryKey: ['transactions'] }),
    ]);
}

function useMutate<V, R>(fn: (vars: V) => Promise<R>) {
  const invalidate = useInvalidatePortfolio();
  return useMutation({ mutationFn: fn, onSuccess: invalidate });
}

export const useCreateInstrument = () =>
  useMutate((input: InstrumentCreate) =>
    request<InstrumentDetail>('POST', '/instruments', { body: input }),
  );

export const useUpdateInstrument = () =>
  useMutate(({ id, ...input }: InstrumentUpdate & { id: string }) =>
    request<InstrumentDetail>('PATCH', `/instruments/${id}`, { body: input }),
  );

export const useSetInstrumentArchived = () =>
  useMutate(({ id, archived }: { id: string; archived: boolean }) =>
    request<InstrumentDetail>('POST', `/instruments/${id}/${archived ? 'archive' : 'unarchive'}`),
  );

export const useSetPrice = () =>
  useMutate(({ instrumentId, ...input }: PriceSet & { instrumentId: string }) =>
    request<InstrumentDetail>('PUT', `/instruments/${instrumentId}/price`, { body: input }),
  );

export const useCreateFolio = () =>
  useMutate((input: FolioCreate) => request<{ id: string }>('POST', '/folios', { body: input }));

export const useUpdateFolio = () =>
  useMutate(({ id, ...input }: FolioUpdate & { id: string }) =>
    request<{ id: string }>('PATCH', `/folios/${id}`, { body: input }),
  );

export const useCreateTrade = () =>
  useMutate((input: ManualTradeCreate) =>
    request<{ id: string }>('POST', '/trades', { body: input }),
  );

export const useUpdateTrade = () =>
  useMutate(({ id, ...input }: ManualTradeCreate & { id: string }) =>
    request<{ id: string }>('PATCH', `/trades/${id}`, { body: input }),
  );

export const useDeleteTrade = () =>
  useMutate((id: string) => request<null>('DELETE', `/trades/${id}`));

/** The units of a pending fund buy (allowed in a locked month, SPEC v0.13). */
export const useEnterUnits = () =>
  useMutate(({ transactionId, quantity }: { transactionId: string; quantity: number }) =>
    request<Transaction>('PUT', `/transactions/${transactionId}/units`, { body: { quantity } }),
  );
