import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import {
  defaultLearnerPreferences,
  getLearnerPreferences,
  updateLearnerPreferences,
  type LearnerPreferences,
} from './api';

export function useLearnerPreferences() {
  const client = useApiClient();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: queryKeys.learner.preferences(),
    queryFn: ({ signal }) => getLearnerPreferences(client, signal),
  });

  const preferences = query.data ?? defaultLearnerPreferences;

  const mutation = useMutation({
    mutationFn: (next: LearnerPreferences) => updateLearnerPreferences(client, next),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKeys.learner.preferences(), saved);
    },
  });

  const savePreferences = useCallback(
    (patchOrFull: Partial<LearnerPreferences>) => {
      const next: LearnerPreferences = {
        ...preferences,
        ...patchOrFull,
      };
      return mutation.mutateAsync(next);
    },
    [mutation, preferences],
  );

  return {
    preferences,
    isFallback: !query.data,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    updatePreferences: savePreferences,
    isSaving: mutation.isPending,
    saveError: mutation.error,
  };
}
