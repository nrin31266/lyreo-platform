import type { ApiClient } from '@/api/client';

export type VocabularyCollection = {
  id: string; name: string; isDefault: boolean; coverPreset: string | null;
  itemCount: number; dueCount: number;
};
export type CollectionItem = {
  id: string; term: string; partOfSpeech: string; meaningVi: string | null; definitionEn: string | null;
  contextSentence: string | null; srsState: string; nextReviewAt: string | null; reviewCount?: number; collectionIds: string[];
};
export type CollectionItemsPage = { items: CollectionItem[]; page: number; size: number; total: number; hasMore: boolean };

const ROOT = '/api/v1/vocabulary';

export function listCollections(api: ApiClient, signal?: AbortSignal) {
  return api.request<VocabularyCollection[]>(`${ROOT}/collections`, { signal });
}
export function createCollection(api: ApiClient, input: { name: string; coverPreset?: string }, signal?: AbortSignal) {
  return api.request<VocabularyCollection>(`${ROOT}/collections`, { method: 'POST', body: JSON.stringify(input), signal, idempotencyKey: crypto.randomUUID() });
}
export function deleteCollection(api: ApiClient, id: string, signal?: AbortSignal) {
  return api.request<void>(`${ROOT}/collections/${encodeURIComponent(id)}`, { method: 'DELETE', signal });
}
export function listCollectionItems(api: ApiClient, id: string, q: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ q, page: '0', size: '50' });
  return api.request<CollectionItemsPage>(`${ROOT}/collections/${encodeURIComponent(id)}/items?${query}`, { signal });
}
export function removeCollectionItem(api: ApiClient, collectionId: string, cardId: string, signal?: AbortSignal) {
  return api.request<void>(`${ROOT}/collections/${encodeURIComponent(collectionId)}/items/${encodeURIComponent(cardId)}`, { method: 'DELETE', signal });
}
export function addCollectionItems(api: ApiClient, collectionId: string, cardIds: string[], signal?: AbortSignal) {
  return api.request<VocabularyCollection>(`${ROOT}/collections/${encodeURIComponent(collectionId)}/items`, { method: 'POST', body: JSON.stringify({ cardIds }), signal, idempotencyKey: crypto.randomUUID() });
}
export function listDue(api: ApiClient, collectionId: string, signal?: AbortSignal) {
  return api.request<{ items: CollectionItem[]; total: number }>(`${ROOT}/due?collectionId=${encodeURIComponent(collectionId)}&page=0&size=50`, { signal });
}
export function reviewDue(api: ApiClient, cardId: string, rating: 'AGAIN' | 'HARD' | 'GOOD' | 'EASY', expectedReviewCount: number, signal?: AbortSignal) {
  return api.request(`${ROOT}/cards/${encodeURIComponent(cardId)}/review`, { method: 'POST', idempotencyKey: crypto.randomUUID(), body: JSON.stringify({ rating, expectedReviewCount }), signal });
}
