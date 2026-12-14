import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { getVocabularyPack, getVocabularyPacks, getVocabularyUnit } from './study-api';

// A Home preview may reuse a fresh public result until it goes stale or is
// invalidated. Study screens and protected content always revalidate on return.
type Usage = 'study' | 'preview';

export function useVocabularyPacks(usage: Usage = 'study') {
  const client = useApiClient();
  const focused = useIsFocused();
  return useQuery({
    subscribed: focused,
    queryKey: queryKeys.vocabulary.packs(),
    queryFn: ({ signal }) => getVocabularyPacks(client, signal),
    refetchOnMount: ({ state }) => usage === 'preview'
      && state.data?.every(pack => pack.accessMode === 'PUBLIC' || pack.locked) ? true : 'always',
  });
}

export function useVocabularyPack(id: string | null, usage: Usage = 'study') {
  const client = useApiClient();
  const focused = useIsFocused();
  return useQuery({
    subscribed: focused,
    queryKey: queryKeys.vocabulary.pack(id ?? ''),
    enabled: Boolean(id),
    queryFn: ({ signal }) => getVocabularyPack(client, id!, signal),
    refetchOnMount: ({ state }) => usage === 'preview' && state.data?.pack?.accessMode === 'PUBLIC' ? true : 'always',
  });
}

export function useVocabularyUnit(id: string | null, usage: Usage = 'study') {
  const client = useApiClient();
  const focused = useIsFocused();
  return useQuery({
    subscribed: focused,
    queryKey: queryKeys.vocabulary.unit(id ?? ''),
    enabled: Boolean(id),
    queryFn: ({ signal }) => getVocabularyUnit(client, id!, signal),
    refetchOnMount: ({ state }) => usage === 'preview' && state.data?.accessMode === 'PUBLIC' ? true : 'always',
  });
}
