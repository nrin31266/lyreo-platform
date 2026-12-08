import { useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { getVocabularyPack, getVocabularyPacks, getVocabularyUnit } from './study-api';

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

export function useVocabularyPacks() {
  const client = useApiClient();
  const query = useQuery({
    queryKey: queryKeys.vocabulary.packs(),
    queryFn: ({ signal }) => getVocabularyPacks(client, signal),
    refetchOnMount: 'always',
  });
  useRefreshOnFocus(query.refetch);
  return query;
}

export function useVocabularyPack(id: string | null) {
  const client = useApiClient();
  const query = useQuery({
    queryKey: queryKeys.vocabulary.pack(id ?? ''),
    enabled: Boolean(id),
    queryFn: ({ signal }) => getVocabularyPack(client, id!, signal),
    refetchOnMount: 'always',
  });
  useRefreshOnFocus(query.refetch, Boolean(id));
  return query;
}

export function useVocabularyUnit(id: string | null) {
  const client = useApiClient();
  const query = useQuery({
    queryKey: queryKeys.vocabulary.unit(id ?? ''),
    enabled: Boolean(id),
    queryFn: ({ signal }) => getVocabularyUnit(client, id!, signal),
    refetchOnMount: 'always',
  });
  useRefreshOnFocus(query.refetch, Boolean(id));
  return query;
}
