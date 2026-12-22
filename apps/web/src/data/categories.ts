import type { Category, CategoryCreate, CategoryOrder, CategoryUpdate } from '@mm/core';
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

/**
 * Save a new order for one group of siblings (SPEC §6.2, v0.48): all or nothing; a 409 means the
 * categories changed meanwhile. The answer is every category, which replaces the cache.
 */
export function useReorderCategories() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CategoryOrder) =>
      request<Category[]>('PUT', '/categories/order', { body: input }),
    onSuccess: (data) => {
      qc.setQueryData(keys.categories, data);
      return Promise.all([
        qc.invalidateQueries({ queryKey: ['summary'] }),
        qc.invalidateQueries({ queryKey: ['spending'] }),
        qc.invalidateQueries({ queryKey: ['reports'] }),
      ]);
    },
    onError: () => qc.invalidateQueries({ queryKey: keys.categories }),
  });
}
