import { DEFAULT_SETTINGS, nowIso, type Settings, type SettingsUpdate } from '@mm/core';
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

/**
 * Record that a backup file was saved now (SPEC §6.10, v0.48). The cache is written in the
 * mutation's own options, so it still applies after ⌘K's palette has closed.
 */
export function useRecordBackup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      request<Settings>('PATCH', '/settings', { body: { lastBackupAt: nowIso() } }),
    onSuccess: (data) => qc.setQueryData(keys.settings, data),
  });
}
