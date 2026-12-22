import type { Category, CategoryCreate, CategoryUpdate } from '@mm/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from './api';
import { keys } from './keys';

export function useCategories() {
  return useQuery({
    queryKey: keys.categories,
    queryFn: () => request<Category[]>('GET', '/categories'),
    staleTime: 5 * 60_000,
  });
}

function useInvalidateCategories() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.categories }),
      qc.invalidateQueries({ queryKey: ['summary'] }),
      qc.invalidateQueries({ queryKey: ['spending'] }),
      qc.invalidateQueries({ queryKey: ['reports'] }),
    ]);
}

export function useCreateCategory() {
  const invalidate = useInvalidateCategories();
  return useMutation({
    mutationFn: (input: CategoryCreate) =>
      request<Category>('POST', '/categories', { body: input }),
    onSuccess: invalidate,
  });
}

export function useUpdateCategory() {
  const invalidate = useInvalidateCategories();
  return useMutation({
    mutationFn: ({ id, ...input }: CategoryUpdate & { id: string }) =>
      request<Category>('PATCH', `/categories/${id}`, { body: input }),
    onSuccess: invalidate,
  });
}
