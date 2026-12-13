import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useApiClient } from '@/api/api-provider';
import { generateIdempotencyKey } from '@/api/client';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { savedTargetKey, type SavedVocabularyStatusResponse, type SavedVocabularyTarget } from './saved-vocabulary-api';

export type SaveVocabularyItemInput = {
  headwordId?: string;
  term?: string;
  partOfSpeech?: string;
  meaningVi?: string;
  definitionEn?: string;
  ipa?: string;
  contextSentence?: string;
  contextTranslationVi?: string;
  sourceContextType?: string;
  sourceContextId?: string;
  sourceEntryId?: string;
  senseIndex?: number;
  lexiconSenseId?: string;
  sourceRevision?: number;
  audioAssetId?: string;
  imageAssetId?: string;
  collectionIds?: string[];
};

export type SavedVocabularyItem = {
  id: string;
  learnerId: string;
  headwordId: string | null;
  dedupKey: string;
  term: string;
  partOfSpeech: string | null;
  meaningVi: string | null;
  definitionEn: string | null;
  ipa: string | null;
  contextSentence: string | null;
  contextTranslationVi: string | null;
  sourceContextType: string | null;
  sourceContextId: string | null;
  sourceEntryId: string | null;
  senseIndex: number | null;
  sourceRevision: number | null;
  audioAssetId: string | null;
  imageAssetId: string | null;
  nextReviewAt: string | null;
  stability: number;
  difficulty: number;
  lapseCount: number;
  reviewCount: number;
  collectionIds: string[];
};

export function useSaveVocabulary() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const [upgradeError, setUpgradeError] = useState<ApiError | null>(null);

  const mutation = useMutation({
    mutationFn: async (input: SaveVocabularyItemInput) => {
      const idempotencyKey = generateIdempotencyKey();
      return client.request<SavedVocabularyItem>('/api/v1/vocabulary/saved-items', {
        method: 'POST',
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(input),
      });
    },
    onSuccess: async (savedItem, input) => {
      setUpgradeError(null);
      const target: SavedVocabularyTarget | null = input.sourceEntryId && input.senseIndex !== undefined
        ? { type: 'ENTRY_SENSE', sourceEntryId: input.sourceEntryId, senseIndex: input.senseIndex }
        : input.lexiconSenseId ? { type: 'LEXICON_SENSE', lexiconSenseId: input.lexiconSenseId } : null;
      if (target) {
        await queryClient.cancelQueries({ queryKey: ['vocabulary', 'saved-items', 'status'] });
        queryClient.setQueriesData<SavedVocabularyStatusResponse>(
          { queryKey: ['vocabulary', 'saved-items', 'status'] },
          previous => previous ? { statuses: previous.statuses.map(status => savedTargetKey(status.target) === savedTargetKey(target)
            ? { ...status, saved: true, cardId: savedItem.id } : status) } : previous,
        );
      }
      // The POST is authoritative. A slow Home or quota refresh must not delay
      // the success action or keep the save button spinning.
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.vocabulary.due() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.vocabulary.collections() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.vocabulary.savedItems().slice(0, 2) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.entitlements.all() }),
      ]);
      // The save response already includes the authoritative membership list.
      if (Array.isArray(savedItem.collectionIds)) {
        queryClient.setQueryData(queryKeys.vocabulary.savedMemberships(savedItem.id), savedItem.collectionIds);
      }
    },
    onError: (error) => {
      if (error instanceof ApiError && (error.status === 403 || error.kind === 'forbidden')) {
        setUpgradeError(error);
      }
    },
  });

  const dismissUpgradePrompt = useCallback(() => {
    setUpgradeError(null);
  }, []);

  return {
    saveItem: mutation.mutateAsync,
    savedItem: mutation.data,
    isSaving: mutation.isPending,
    error: mutation.error,
    upgradeError,
    isUpgradeSheetOpen: upgradeError !== null,
    dismissUpgradePrompt,
    reset: mutation.reset,
  };
}
