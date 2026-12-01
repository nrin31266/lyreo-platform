import type { ApiClient } from '@/api/client';
import type { LexiconEntryTarget } from '@/navigation/routes';
import type { LexiconEntry, LexiconSearchResponse, LexiconPlayback } from './types';
import { ApiError } from '@/api/errors';
import { protectedPronunciationEndpoint } from './presentation';

export const LEXICON_SEARCH_LIMIT = 20;

export function isValidLexiconQuery(query: string): boolean {
  const length = query.trim().length;
  return length > 0 && length <= 120;
}

export function searchLexicon(client: ApiClient, query: string, signal?: AbortSignal) {
  return client.request<LexiconSearchResponse>(
    `/api/v1/lexicon/search?q=${encodeURIComponent(query.trim())}&limit=${LEXICON_SEARCH_LIMIT}`,
    { signal },
  );
}

export function getLexiconEntry(client: ApiClient, target: LexiconEntryTarget, signal?: AbortSignal) {
  const path = target.entryId !== undefined
    ? `/api/v1/lexicon/${encodeURIComponent(target.entryId)}`
    : `/api/v1/lexicon/by-headword/${encodeURIComponent(target.headwordId)}`;
  return client.request<LexiconEntry>(path, { signal });
}

export async function getLexiconPlayback(client: ApiClient, entryId: string, recordingId: string, signal?: AbortSignal) {
  const value = await client.request<LexiconPlayback>(
    `/api/v1/lexicon/${encodeURIComponent(entryId)}/pronunciations/${encodeURIComponent(recordingId)}/playback`,
    { signal, timeoutMs: 75_000 },
  );
  if (!value || !protectedPronunciationEndpoint(entryId, { id: recordingId, audioEndpoint: value.audioEndpoint })
    || typeof value.audioVersion !== 'string' || !/^[a-f0-9-]{32,64}$/i.test(value.audioVersion)) {
    throw new ApiError({ kind: 'server', code: 'AUDIO_RESPONSE_INVALID' });
  }
  return value;
}
