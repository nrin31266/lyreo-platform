import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import type { GrammarCatalogKind } from '@/navigation/grammar-route';
import {
  fetchGrammarCatalogDetail,
  fetchGrammarCatalogPage,
  fetchGrammarDifficultyLevel,
  fetchGrammarDifficultyLevels,
} from './grammar-api';

export function useGrammarCatalogInfinite(
  params: { kind: GrammarCatalogKind; parentId?: string; size?: number },
  options?: { enabled?: boolean },
) {
  const client = useApiClient();
  const size = params.size ?? 30;
  return useInfiniteQuery({
    queryKey: queryKeys.grammar.catalogs(params.kind, { parentId: params.parentId, size }),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      fetchGrammarCatalogPage(
        client,
        { kind: params.kind, parentId: params.parentId, page: pageParam, size },
        signal,
      ),
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    enabled: options?.enabled ?? true,
  });
}

export function useGrammarCatalogDetail(
  kind: GrammarCatalogKind | undefined,
  id: string | undefined,
  enabled = true,
) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.grammar.detail(kind ?? 'topic', id ?? 'none'),
    queryFn: ({ signal }) => fetchGrammarCatalogDetail(client, kind!, id!, signal),
    enabled: Boolean(kind && id && enabled),
  });
}

export function useGrammarDifficultyLevels(enabled = true) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.grammar.difficultyLevels(),
    queryFn: ({ signal }) => fetchGrammarDifficultyLevels(client, signal),
    enabled,
  });
}

export function useGrammarDifficultyLevel(level: number | undefined, enabled = true) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.grammar.difficultyLevel(level ?? 0),
    queryFn: ({ signal }) => fetchGrammarDifficultyLevel(client, level!, signal),
    enabled: Boolean(level && level >= 1 && level <= 5 && enabled),
  });
}
