import type { ApiClient } from '@/api/client';
import type { FlashcardDeck, FlashcardRating, FlashcardRequest, FlashcardReview } from './flashcard-types';
import type { PendingReview } from './flashcard-review-coordinator';

export function getFlashcards(client: ApiClient, input: FlashcardRequest, signal?: AbortSignal) {
  const params = new URLSearchParams({ scope: input.scope, limit: String(input.limit) });
  if (input.unitId) params.set('unitId', input.unitId);
  if (input.packId) params.set('packId', input.packId);
  return client.request<FlashcardDeck>(`/api/v1/vocabulary/flashcards?${params}`, { signal });
}
export function postFlashcardReview(client: ApiClient, intent: PendingReview, signal: AbortSignal) {
  return client.request<FlashcardReview>(`/api/v1/vocabulary/entries/${encodeURIComponent(intent.entryId)}/flashcard-review`, {
    method: 'POST', idempotencyKey: intent.key, signal,
    body: JSON.stringify({
      rating: intent.rating,
      expectedReviewCount: intent.expectedReviewCount,
      ...(intent.mastered ? { mastered: true } : {}),
    }),
  });
}

export function submitQuickFlashcardReview(
  client: ApiClient,
  input: { entryId: string; rating: FlashcardRating; mastered?: boolean },
  idempotencyKey: string,
) {
  return client.request<FlashcardReview>(`/api/v1/vocabulary/entries/${encodeURIComponent(input.entryId)}/flashcard-review`, {
    method: 'POST',
    idempotencyKey,
    body: JSON.stringify({
      rating: input.rating,
      ...(input.mastered ? { mastered: true } : {}),
    }),
  });
}
