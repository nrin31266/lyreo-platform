import { useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { getSavedVocabularyStatuses, savedTargetKey, type SavedVocabularyTarget } from './saved-vocabulary-api';

export function useSavedVocabularyStatus(input: SavedVocabularyTarget[], staleTime = 0) {
  const client = useApiClient();
  const targets = useMemo(() => [...new Map(input.map(target => [savedTargetKey(target), target])).entries()]
    .sort(([a], [b]) => a.localeCompare(b)).map(([, target]) => target), [input]);
  const result = useQuery({
    queryKey: queryKeys.vocabulary.savedStatus(targets),
    enabled: targets.length > 0,
    queryFn: ({ signal }) => getSavedVocabularyStatuses(client, targets, signal),
    retry: false,
    staleTime,
    refetchOnMount: true,
  });
  const { refetch } = result;
  useFocusEffect(useCallback(() => {
    // Word sheets remount for every lookup; let React Query reuse their short-lived batch.
    if (!staleTime && targets.length) void refetch({ cancelRefetch: false });
  }, [refetch, staleTime, targets.length]));
  const savedLexiconSenseIds = useMemo(() => new Set(result.data?.statuses.flatMap(status =>
    status.saved && status.target.type === 'LEXICON_SENSE' ? [status.target.lexiconSenseId] : []) ?? []), [result.data]);
  const savedEntrySenseKeys = useMemo(() => new Set(result.data?.statuses.flatMap(status =>
    status.saved && status.target.type === 'ENTRY_SENSE' ? [savedTargetKey(status.target)] : []) ?? []), [result.data]);
  const cardIdByTargetKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const status of result.data?.statuses ?? []) {
      if (status.saved && status.cardId) {
        map.set(savedTargetKey(status.target), status.cardId);
      }
    }
    return map;
  }, [result.data]);
  return { ...result, savedLexiconSenseIds, savedEntrySenseKeys, cardIdByTargetKey, isLoading: targets.length > 0 && result.isPending };
}
