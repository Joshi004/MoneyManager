import type { Label, LabelCreate } from '@mm/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from './api';
import { keys } from './keys';

/** Labels for trips and events (SPEC §6.2), sorted by name. */
export function useLabels() {
  return useQuery({
    queryKey: keys.labels,
    queryFn: () => request<Label[]>('GET', '/labels'),
    staleTime: 5 * 60_000,
  });
}

export function useCreateLabel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LabelCreate) => request<Label>('POST', '/labels', { body: input }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: keys.labels }),
        qc.invalidateQueries({ queryKey: ['reports'] }),
      ]),
  });
}
