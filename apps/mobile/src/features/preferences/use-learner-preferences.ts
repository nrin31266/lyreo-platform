import { onlineManager, type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '@/api/api-provider';
import type { ApiClient } from '@/api/client';
import { ApiError } from '@/api/errors';
import { registerRevisionQueueCancel } from '@/api/purge-registry';
import { queryKeys } from '@/api/query-keys';
import {
  defaultLearnerPreferences,
  getLearnerPreferences,
  updateLearnerPreferences,
  type LearnerPreferences,
} from './api';

type Patch = Partial<LearnerPreferences>;
type Save = {
  patch: Patch;
  resolve: (preferences: LearnerPreferences) => void;
  reject: (error: unknown) => void;
};
type SaveQueue = {
  confirmed: LearnerPreferences;
  optimistic: LearnerPreferences;
  pending: Save[];
  controller: AbortController;
};

const preferencesKey = queryKeys.learner.preferences();
const queues = new WeakMap<QueryClient, SaveQueue>();
let nextQueueId = 0;

function publish(queryClient: QueryClient, queue: SaveQueue) {
  // An earlier GET or reconnect can still have a stale response queued.
  void queryClient.cancelQueries({ queryKey: preferencesKey, exact: true });
  queue.optimistic = queue.pending.reduce(
    (preferences, { patch }) => ({ ...preferences, ...patch }),
    queue.confirmed,
  );
  queryClient.setQueryData(preferencesKey, queue.optimistic);
}

async function saveAll(client: ApiClient, queryClient: QueryClient, queue: SaveQueue) {
  const { signal } = queue.controller;
  const unregister = registerRevisionQueueCancel(`learner-preferences-${++nextQueueId}`, () => {
    queue.controller.abort();
    for (const save of queue.pending.splice(0)) save.reject(new ApiError({ kind: 'aborted' }));
    queues.delete(queryClient);
  });

  try {
    while (queue.pending.length > 0 && !signal.aborted) {
      const save = queue.pending[0];
      const next = { ...queue.confirmed, ...save.patch };
      try {
        if (!onlineManager.isOnline()) throw new ApiError({ kind: 'network' });
        const saved = await updateLearnerPreferences(client, next, signal);
        if (signal.aborted) return;
        queue.confirmed = { ...next, ...saved };
        save.resolve(queue.confirmed);
      } catch (error) {
        if (signal.aborted) return;
        save.reject(error);
      }
      queue.pending.shift();
      publish(queryClient, queue);
    }
  } finally {
    unregister();
    if (queues.get(queryClient) === queue) queues.delete(queryClient);
  }
}

function enqueueSave(client: ApiClient, queryClient: QueryClient, patch: Patch) {
  if (!onlineManager.isOnline()) return Promise.reject(new ApiError({ kind: 'network' }));
  const current = queues.get(queryClient);
  const confirmed = current?.confirmed ?? queryClient.getQueryData<LearnerPreferences>(preferencesKey);
  if (!confirmed) return Promise.reject(new Error('Load learner preferences before saving'));

  const queue: SaveQueue = current ?? {
    confirmed,
    optimistic: confirmed,
    pending: [],
    controller: new AbortController(),
  };
  const result = new Promise<LearnerPreferences>((resolve, reject) => {
    queue.pending.push({ patch, resolve, reject });
  });

  if (!current) queues.set(queryClient, queue);
  publish(queryClient, queue);
  if (!current) void saveAll(client, queryClient, queue);
  return result;
}

export function useLearnerPreferences(enabled = true) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: preferencesKey,
    enabled,
    queryFn: ({ signal }) => queues.get(queryClient)?.optimistic ?? getLearnerPreferences(client, signal),
  });
  const mutation = useMutation({
    // The queue rejects immediately while offline so edits can roll back visibly.
    networkMode: 'always',
    mutationFn: (patch: Patch) => enqueueSave(client, queryClient, patch),
  });

  return {
    preferences: query.data ?? defaultLearnerPreferences,
    isFallback: !query.data,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    updatePreferences: mutation.mutateAsync,
    isSaving: mutation.isPending,
    saveError: mutation.error,
  };
}
