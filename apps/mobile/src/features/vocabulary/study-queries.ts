import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { getVocabularyPack, getVocabularyPacks, getVocabularyUnit } from './study-api';

export function useVocabularyPacks() {
  const client = useApiClient();
  const focused = useIsFocused();
  return useQuery({
    subscribed: focused,
    queryKey: queryKeys.vocabulary.packs(),
    queryFn: ({ signal }) => getVocabularyPacks(client, signal),
    refetchOnMount: 'always',
  });
}

export function useVocabularyPack(id: string | null) {
  const client = useApiClient();
  const focused = useIsFocused();
  return useQuery({
    subscribed: focused,
    queryKey: queryKeys.vocabulary.pack(id ?? ''),
    enabled: Boolean(id),
    queryFn: ({ signal }) => getVocabularyPack(client, id!, signal),
    refetchOnMount: 'always',
  });
}

export function useVocabularyUnit(id: string | null) {
  const client = useApiClient();
  const focused = useIsFocused();
  return useQuery({
    subscribed: focused,
    queryKey: queryKeys.vocabulary.unit(id ?? ''),
    enabled: Boolean(id),
    queryFn: ({ signal }) => getVocabularyUnit(client, id!, signal),
    refetchOnMount: 'always',
  });
}
