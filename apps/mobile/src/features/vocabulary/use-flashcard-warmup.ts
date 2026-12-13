import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { AppState } from 'react-native';
import type { ApiClient } from '@/api/client';
import { useApiClient } from '@/api/api-provider';
import { trackInFlightController } from '@/api/full-purge';
import { queryKeys } from '@/api/query-keys';
import { useSession } from '@/auth/use-session';
import { getMobileEnv } from '@/config/env';
import { useLearnerPreferences } from '@/features/preferences/use-learner-preferences';
import { getCachedAudioUri } from '@/media/audio-cache';
import { protectedEntryMedia, vocabularyAudioCacheKey } from './study-presentation';
import type { StudyEntry } from './study-types';

const WARM_IMAGE_TTL = 45_000;
const MAX_WARM_IMAGE_BYTES = 512 * 1024;

function imageKey(entry?: StudyEntry) {
  return [...queryKeys.mediaWarmup(), entry?.id ?? '', entry?.revision ?? 0, entry?.imageId ?? ''] as const;
}

async function fetchWarmImage(client: ApiClient, path: string, signal?: AbortSignal) {
  if (!client.requestRaw) return null;
  const response = await client.requestRaw(path, { signal, timeoutMs: 8_000 });
  // Never promote a partial Range response or an empty body to a complete card.
  const mime = response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
  if (!response.ok || response.status !== 200 || !response.data?.byteLength
    || !mime?.startsWith('image/') || response.data.byteLength > MAX_WARM_IMAGE_BYTES) return null;
  const bytes = new Uint8Array(response.data);
  const blocks: string[] = [];
  for (let start = 0; start < bytes.length; start += 8192) {
    blocks.push(String.fromCharCode(...bytes.subarray(start, start + 8192)));
  }
  return `data:${mime};base64,${btoa(blocks.join(''))}`;
}

export function useWarmFlashcardImage(entry: StudyEntry) {
  const cache = useQueryClient();
  const key = imageKey(entry);
  const { data } = useQuery<string | null>({ queryKey: key, queryFn: skipToken, gcTime: WARM_IMAGE_TTL });
  return {
    uri: data,
    // Broken encoded bytes must not leave a blank card. Only drop the exact
    // preview that failed, not a newer response or a different revision.
    onError: () => {
      if (data && cache.getQueryData(key) === data) cache.setQueryData(key, null);
    },
  };
}

export function useFlashcardWarmup(next: StudyEntry | undefined, enabled: boolean) {
  const client = useApiClient();
  const cache = useQueryClient();
  const { getValidAccessToken, refreshSession, invalidateSession } = useSession();
  const { preferences } = useLearnerPreferences();
  const path = next && protectedEntryMedia(next, 'image');
  const id = next?.id;
  const revision = next?.revision;
  const asset = next?.imageId;
  const slots = preferences.preferredAccent?.toUpperCase() === 'UK'
    ? ['ukAudio', 'usAudio'] as const : ['usAudio', 'ukAudio'] as const;
  const slot = next && slots.find((candidate) => protectedEntryMedia(next, candidate));
  const audioPath = next && slot && protectedEntryMedia(next, slot);
  const audioKey = next && slot && vocabularyAudioCacheKey(next, slot);
  const auth = useMemo(() => ({ getValidAccessToken, refreshSession, invalidateSession }),
    [getValidAccessToken, refreshSession, invalidateSession]);

  useFocusEffect(useCallback(() => {
    if (!enabled || !id || !client.requestRaw || (!path && !audioPath)) return;
    const controller = new AbortController();
    const untrack = trackInFlightController(controller);
    const key = [...queryKeys.mediaWarmup(), id, revision ?? 0, asset ?? ''] as const;
    const onCooldown = () => (client.getRateLimitCooldownUntil?.('media') ?? 0) > Date.now();
    const canWarm = () => !controller.signal.aborted && AppState.currentState !== 'background'
      && AppState.currentState !== 'inactive' && !onCooldown();
    const timer = setTimeout(async () => {
      if (!canWarm()) return;
      if (path) {
        await cache.prefetchQuery({ queryKey: key, queryFn: ({ signal }) => fetchWarmImage(client, path, signal),
          staleTime: WARM_IMAGE_TTL, gcTime: WARM_IMAGE_TTL, retry: false });
      }
      if (audioPath && canWarm()) {
        void getCachedAudioUri(`${getMobileEnv().coreApiUrl}${audioPath}`, auth, {
          cacheKey: audioKey, signal: controller.signal, downloadTimeoutMs: 10_000,
        }).catch(() => undefined);
      }
    }, 450);
    controller.signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    return () => {
      controller.abort();
      untrack();
      void cache.cancelQueries({ queryKey: key, exact: true });
    };
  }, [asset, audioKey, audioPath, auth, cache, client, enabled, id, path, revision]));
}
