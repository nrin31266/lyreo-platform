import type { ApiClient } from '@/api/client';
import type { FlashcardRating } from './flashcard-types';
import type {
  CardReviewResponse,
  CollectionItemsPage,
  DueCardsPage,
  MoveItemsResult,
  VocabularyCollection,
} from './collections-types';

const ROOT = '/api/v1/vocabulary';

export function listCollections(client: ApiClient, signal?: AbortSignal): Promise<VocabularyCollection[]> {
  return client.request<VocabularyCollection[]>(`${ROOT}/collections`, { signal });
}

export function createCollection(
  client: ApiClient,
  input: { name: string; coverPreset?: string },
  signal?: AbortSignal,
): Promise<VocabularyCollection> {
  return client.request<VocabularyCollection>(`${ROOT}/collections`, {
    method: 'POST',
    body: JSON.stringify(input),
    signal,
  });
}

export function updateCollection(
  client: ApiClient,
  id: string,
  input: { name?: string; coverPreset?: string },
  signal?: AbortSignal,
): Promise<VocabularyCollection> {
  return client.request<VocabularyCollection>(`${ROOT}/collections/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
    signal,
  });
}

export function deleteCollection(client: ApiClient, id: string, signal?: AbortSignal): Promise<void> {
  return client.request<void>(`${ROOT}/collections/${id}`, {
    method: 'DELETE',
    signal,
  });
}

export function listCollectionItems(
  client: ApiClient,
  collectionId: string,
  params?: { q?: string; page?: number; size?: number },
  signal?: AbortSignal,
): Promise<CollectionItemsPage> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.page !== undefined) qs.set('page', String(params.page));
  if (params?.size !== undefined) qs.set('size', String(params.size));
  const query = qs.toString();
  return client.request<CollectionItemsPage>(
    `${ROOT}/collections/${collectionId}/items${query ? `?${query}` : ''}`,
    { signal },
  );
}

export function addCollectionItems(
  client: ApiClient,
  collectionId: string,
  cardIds: string[],
  signal?: AbortSignal,
): Promise<VocabularyCollection> {
  return client.request<VocabularyCollection>(`${ROOT}/collections/${collectionId}/items`, {
    method: 'POST',
    body: JSON.stringify({ cardIds }),
    signal,
  });
}

export function removeCollectionItem(
  client: ApiClient,
  collectionId: string,
  cardId: string,
  signal?: AbortSignal,
): Promise<void> {
  return client.request<void>(`${ROOT}/collections/${collectionId}/items/${cardId}`, {
    method: 'DELETE',
    signal,
  });
}

export function moveCollectionItems(
  client: ApiClient,
  sourceCollectionId: string,
  targetCollectionId: string,
  cardIds: string[],
  signal?: AbortSignal,
): Promise<MoveItemsResult> {
  return client.request<MoveItemsResult>(`${ROOT}/collections/${sourceCollectionId}/move`, {
    method: 'POST',
    body: JSON.stringify({ targetCollectionId, cardIds }),
    signal,
  });
}

export function deleteSavedCard(client: ApiClient, cardId: string, signal?: AbortSignal): Promise<void> {
  return client.request<void>(`${ROOT}/cards/${cardId}`, {
    method: 'DELETE',
    signal,
  });
}

export function getDueCards(
  client: ApiClient,
  params?: { collectionId?: string; page?: number; size?: number },
  signal?: AbortSignal,
): Promise<DueCardsPage> {
  const qs = new URLSearchParams();
  if (params?.collectionId) qs.set('collectionId', params.collectionId);
  if (params?.page !== undefined) qs.set('page', String(params.page));
  if (params?.size !== undefined) qs.set('size', String(params.size));
  const query = qs.toString();
  return client.request<DueCardsPage>(`${ROOT}/due${query ? `?${query}` : ''}`, { signal });
}

export function reviewSavedCard(
  client: ApiClient,
  input: { cardId: string; rating: FlashcardRating; expectedReviewCount: number; key: string; mastered?: boolean },
  signal?: AbortSignal,
): Promise<CardReviewResponse> {
  return client.request<CardReviewResponse>(`${ROOT}/cards/${input.cardId}/review`, {
    method: 'POST',
    idempotencyKey: input.key,
    body: JSON.stringify({
      rating: input.rating,
      expectedReviewCount: input.expectedReviewCount,
      ...(input.mastered ? { mastered: true } : {}),
    }),
    signal,
  });
}
