import { useMemo } from 'react';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ApiClient, HttpError } from '@/api/client';
import { createRevisionQueue } from '@/api/revision-queue';
import { useLearner } from '@/auth/gate';

export const timings = ['OFF', 'TAP_TO_SHOW', 'AFTER_ATTEMPT', 'ALWAYS'] as const;
export const notes = ['translation', 'sentenceIpa', 'vocabularyNotes', 'grammarNotes'] as const;
export const aids = ['thoughtGroups', 'karaokeHighlighting', 'properNounHints'] as const;
export type StudyPreferences = {
  preferredAccent: string;
  defaultPlaybackSpeed: number;
} & Record<typeof notes[number], typeof timings[number]> & Record<typeof aids[number], boolean>;

export const displayDefaults = {
  translation: 'AFTER_ATTEMPT',
  sentenceIpa: 'TAP_TO_SHOW',
  vocabularyNotes: 'AFTER_ATTEMPT',
  grammarNotes: 'AFTER_ATTEMPT',
  thoughtGroups: true,
  karaokeHighlighting: true,
  properNounHints: true,
} as const;

type Patch = Partial<StudyPreferences>;
type Local = {
  overrides: Patch;
  draft?: StudyPreferences;
  error?: unknown;
  sequence: number;
};
const empty: Local = { sequence: 0, overrides: {} };
const path = '/api/v1/learner/preferences';
const queues = new WeakMap<ApiClient, ReturnType<typeof createRevisionQueue<StudyPreferences, StudyPreferences>>>();

// Core replaces the entire document on PUT. Never write a partial or fallback GET back to it.
function validate(value: StudyPreferences) {
  if (!value || typeof value.preferredAccent !== 'string' || !value.preferredAccent.trim()
    || typeof value.defaultPlaybackSpeed !== 'number'
    || !(value.defaultPlaybackSpeed >= 0.5 && value.defaultPlaybackSpeed <= 2)
    || !notes.every(key => timings.includes(value[key])) || !aids.every(key => typeof value[key] === 'boolean')) {
    throw new HttpError(502, 'INVALID_RESPONSE');
  }
  return value;
}

function queueFor(api: ApiClient) {
  const existing = queues.get(api);
  if (existing) return existing;
  const queue = createRevisionQueue<StudyPreferences, StudyPreferences>({
    signal: api.signal,
    send: async (draft, { signal }) => validate(await api.request<StudyPreferences>(path, {
      method: 'PUT', body: JSON.stringify(draft), signal,
    })),
  });
  queues.set(api, queue);
  return queue;
}

export function useStudyPreferences() {
  const { api, me } = useLearner();
  const client = useQueryClient();
  const key = ['learner', me.id, 'preferences'] as const;
  const localKey = [...key, 'session'] as const;
  // Keep overrides and unsent edits across route changes only. Logout clears this QueryClient.
  const { data: local = empty } = useQuery<Local>({
    queryKey: localKey, queryFn: skipToken, gcTime: Infinity,
    initialData: empty,
  });
  const query = useQuery({
    queryKey: key,
    // An unsynced draft disables GET. Retain the last confirmed values for session overrides too.
    enabled: !local.draft,
    gcTime: Infinity,
    staleTime: Infinity,
    refetchOnMount: 'always',
    queryFn: async ({ signal }) => validate(await api.request<StudyPreferences>(path, { signal })),
  });

  function updateLocal(patch: Partial<Local>) {
    if (api.signal.aborted) return;
    client.setQueryData<Local>(localKey, state => state && { ...state, ...patch });
  }

  async function write(patch?: Patch) {
    const state = client.getQueryData<Local>(localKey);
    const base = state?.draft ?? client.getQueryData<StudyPreferences>(key);
    if (!state || !base || api.signal.aborted) return;
    const queue = queueFor(api);
    const sequence = state.sequence + 1;
    const draft = { ...base, ...patch };
    void client.cancelQueries({ queryKey: key, exact: true });
    updateLocal({ draft, sequence, error: undefined });
    // Several edits can share one completion. Only the newest waiter publishes it.
    const latest = () => !api.signal.aborted && client.getQueryData<Local>(localKey)?.sequence === sequence;
    try {
      const result = await (patch ? queue.enqueue(draft) : queue.retry());
      if (!latest()) return;
      client.setQueryData(key, result);
      updateLocal({ draft: undefined });
    } catch (error) {
      if (latest()) updateLocal({ error });
    }
  }

  function override(patch: Patch) {
    const state = client.getQueryData<Local>(localKey);
    if (state) updateLocal({ overrides: { ...state.overrides, ...patch } });
  }

  return {
    preferences: useMemo(() => query.data && { ...query.data, ...local.overrides }, [query.data, local.overrides]),
    refreshing: query.isFetching,
    account: local.draft ?? query.data,
    hasOverrides: Object.keys(local.overrides).length > 0,
    override,
    clearOverrides: () => updateLocal({ overrides: {} }),
    updateAccount: (patch: Patch) => write(patch),
    loading: query.isPending,
    loadError: query.error,
    reload: async () => {
      const before = client.getQueryData<Local>(localKey);
      if (!before || api.signal.aborted || (before.draft && !before.error)) return;
      const result = await query.refetch();
      if (result.isSuccess && client.getQueryData<Local>(localKey)?.sequence === before.sequence) {
        updateLocal({ draft: undefined, error: undefined });
      }
    },
    saving: Boolean(local.draft && !local.error),
    saveError: local.error,
    retry: local.error && queues.get(api)?.canRetry() ? () => void write() : undefined,
  };
}
