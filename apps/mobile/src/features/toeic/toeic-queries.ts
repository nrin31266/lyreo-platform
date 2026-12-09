import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { useAssessmentSessions } from '@/features/assessment/assessment-queries';
import {
  fetchToeicCatalogDetail,
  fetchToeicCatalogFilters,
  fetchToeicCatalogPage,
  type ToeicCatalogPageFilter,
} from './toeic-api';

export function useToeicCatalogFilters() {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.toeic.catalogFilters(),
    queryFn: async ({ signal }) => {
      try {
        return await fetchToeicCatalogFilters(client, signal);
      } catch {
        return { years: [], collections: [] };
      }
    },
    staleTime: 5 * 60_000,
    retry: false,
  });
}

export function useToeicCatalogInfinite(
  filter?: ToeicCatalogPageFilter,
  options?: { enabled?: boolean },
) {
  const client = useApiClient();
  const size = 20;
  return useInfiniteQuery({
    queryKey: queryKeys.toeic.catalogPage(size, filter),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => fetchToeicCatalogPage(client, pageParam, size, filter, signal),
    getNextPageParam: (page) => (page.hasMore ? page.page + 1 : undefined),
    enabled: options?.enabled ?? true,
  });
}

export function useToeicCatalogDetail(testId: string, options?: { enabled?: boolean }) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.toeic.detail(testId),
    queryFn: ({ signal }) => fetchToeicCatalogDetail(client, testId, signal),
    enabled: (options?.enabled ?? true) && Boolean(testId),
  });
}

export function useOpenToeicSessions(catalogId?: string) {
  return useAssessmentSessions({ domain: 'toeic', catalogId, status: 'OPEN', size: 20 });
}
