import { useCallback, useRef } from 'react';
import { useFocusEffect, useIsFocused } from 'expo-router';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import type { SavedVocabularyStatusResponse } from './saved-vocabulary-api';
import {
  addCollectionItems,
  createCollection,
  deleteCollection,
  deleteSavedCard,
  getDueCards,
  listCollectionItems,
  listCollections,
  moveCollectionItems,
  removeCollectionItem,
  updateCollection,
} from './collections-api';

function useRefreshOnFocus(refetch: () => Promise<unknown>, enabled = true) {
  const didMountRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!didMountRef.current) {
        didMountRef.current = true;
        return;
      }
      if (enabled) void refetch();
    }, [enabled, refetch]),
  );
}

export function invalidatePersonalVocabulary(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.vocabulary.collections() }),
    queryClient.invalidateQueries({ queryKey: queryKeys.vocabulary.due() }),
    queryClient.invalidateQueries({ queryKey: ['vocabulary', 'saved-items'] }),
    queryClient.invalidateQueries({ queryKey: queryKeys.entitlements.all() }),
  ]);
}

export function invalidateDueReviewProgress(queryClient: QueryClient) {
  return Promise.all([
    invalidatePersonalVocabulary(queryClient),
    queryClient.invalidateQueries({ queryKey: queryKeys.gamification.summary() }),
    queryClient.invalidateQueries({ queryKey: queryKeys.gamification.missions() }),
    queryClient.invalidateQueries({ queryKey: queryKeys.gamification.achievements() }),
    queryClient.invalidateQueries({ queryKey: queryKeys.gamification.ledger().slice(0, 2) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.analytics.overview() }),
  ]);
}

export function useVocabularyCollections(enabled = true) {
  const client = useApiClient();
  const query = useQuery({
    queryKey: queryKeys.vocabulary.collections(),
    enabled,
    queryFn: ({ signal }) => listCollections(client, signal),
    staleTime: 15_000,
    refetchOnMount: true,
  });
  useRefreshOnFocus(query.refetch, enabled);
  return query;
}

export function useCollectionItemsInfinite(collectionId: string | null, q = '', size = 20) {
  const client = useApiClient();
  const query = useInfiniteQuery({
    queryKey: queryKeys.vocabulary.collectionItems(collectionId ?? '', { q, size }),
    enabled: Boolean(collectionId),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      listCollectionItems(client, collectionId!, { q, page: pageParam, size }, signal),
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    staleTime: 15_000,
    refetchOnMount: true,
  });
  useRefreshOnFocus(query.refetch, Boolean(collectionId));
  return query;
}

export function useVocabularyDueSummary(collectionId?: string) {
  const client = useApiClient();
  const focused = useIsFocused();
  return useQuery({
    subscribed: focused,
    queryKey: queryKeys.vocabulary.dueList({ ...(collectionId ? { collectionId } : {}), page: 0, size: 1 }),
    queryFn: ({ signal }) => getDueCards(client, { ...(collectionId ? { collectionId } : {}), page: 0, size: 1 }, signal),
    staleTime: 15_000,
    refetchOnMount: true,
  });
}

export function useCreateCollection() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; coverPreset?: string }) => createCollection(client, input),
    onSuccess: () => invalidatePersonalVocabulary(queryClient),
  });
}

export function useUpdateCollection() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name, coverPreset }: { id: string; name?: string; coverPreset?: string }) =>
      updateCollection(client, id, { name, coverPreset }),
    onSuccess: () => invalidatePersonalVocabulary(queryClient),
  });
}

export function useDeleteCollection() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteCollection(client, id),
    onSuccess: () => invalidatePersonalVocabulary(queryClient),
  });
}

export function useAddCollectionItems() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ collectionId, cardIds }: { collectionId: string; cardIds: string[] }) =>
      addCollectionItems(client, collectionId, cardIds),
    onSuccess: () => invalidatePersonalVocabulary(queryClient),
  });
}

export function useRemoveCollectionItem() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ collectionId, cardId }: { collectionId: string; cardId: string }) =>
      removeCollectionItem(client, collectionId, cardId),
    onSuccess: () => invalidatePersonalVocabulary(queryClient),
  });
}

export function useMoveCollectionItems() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      sourceCollectionId,
      targetCollectionId,
      cardIds,
    }: {
      sourceCollectionId: string;
      targetCollectionId: string;
      cardIds: string[];
    }) => moveCollectionItems(client, sourceCollectionId, targetCollectionId, cardIds),
    onSuccess: () => invalidatePersonalVocabulary(queryClient),
  });
}

export function useDeleteSavedCard() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (cardId: string) => deleteSavedCard(client, cardId),
    onSuccess: async (_, cardId) => {
      const statuses = { queryKey: ['vocabulary', 'saved-items', 'status'] };
      await queryClient.cancelQueries(statuses);
      queryClient.setQueriesData<SavedVocabularyStatusResponse>(statuses, previous => previous && ({
        statuses: previous.statuses.map(status => status.cardId === cardId
          ? { ...status, saved: false, cardId: null } : status),
      }));
      void invalidatePersonalVocabulary(queryClient);
    },
  });
}
