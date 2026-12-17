import { DEFAULT_SETTINGS, type Settings, type SettingsUpdate } from '@mm/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from './api';
import { keys } from './keys';

export function useSettings() {
  return useQuery({
    queryKey: keys.settings,
    queryFn: () => request<Settings>('GET', '/settings'),
    staleTime: 10 * 60_000,
    placeholderData: DEFAULT_SETTINGS,
  });
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SettingsUpdate) => request<Settings>('PATCH', '/settings', { body: input }),
    onSuccess: (data) => qc.setQueryData(keys.settings, data),
  });
}
