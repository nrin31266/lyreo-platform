import type { ApiClient } from '@/api/client';
import { ApiError } from '@/api/errors';

export type SavedVocabularyTarget =
  | { type: 'LEXICON_SENSE'; lexiconSenseId: string }
  | { type: 'ENTRY_SENSE'; sourceEntryId: string; senseIndex: number };
export type SavedVocabularyStatus = { target: SavedVocabularyTarget; saved: boolean; cardId: string | null };
export type SavedVocabularyStatusResponse = { statuses: SavedVocabularyStatus[] };

export function savedTargetKey(target: SavedVocabularyTarget) {
  return target.type === 'LEXICON_SENSE'
    ? `lexicon:${target.lexiconSenseId}` : `entry:${target.sourceEntryId}:${target.senseIndex}`;
}

// A single cached query, at most two bounded HTTP batches at a time, never one request per sense.
export async function getSavedVocabularyStatuses(client: ApiClient, targets: SavedVocabularyTarget[], signal?: AbortSignal): Promise<SavedVocabularyStatusResponse> {
  const statuses: SavedVocabularyStatus[] = [];
  for (let offset = 0; offset < targets.length; offset += 200) {
    const batches = [targets.slice(offset, offset + 100), targets.slice(offset + 100, offset + 200)].filter(batch => batch.length);
    const results = await Promise.all(batches.map(async batch => {
      const result = await client.request<SavedVocabularyStatusResponse>('/api/v1/vocabulary/saved-items/status', {
        method: 'POST', body: JSON.stringify({ targets: batch }), signal,
      });
      if (!Array.isArray(result?.statuses) || result.statuses.length !== batch.length
        || result.statuses.some((status, index) => !status?.target || status.target.type !== batch[index].type
          || savedTargetKey(status.target) !== savedTargetKey(batch[index]) || typeof status.saved !== 'boolean'
          || (status.saved && (typeof status.cardId !== 'string' || !status.cardId.trim())))) {
        throw new ApiError({ kind: 'server', code: 'SAVED_STATE_RESPONSE_INVALID' });
      }
      return result.statuses;
    }));
    results.forEach(result => statuses.push(...result));
  }
  return { statuses };
}
