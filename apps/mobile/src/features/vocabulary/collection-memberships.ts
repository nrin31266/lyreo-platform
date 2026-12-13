import type { ApiClient } from '@/api/client';
import { ApiError } from '@/api/errors';
import { addCollectionItems, moveCollectionItems, removeCollectionItem } from './collections-api';

// Load memberships only for the card being edited, never per visible sense or collection.
export async function getCardCollectionIds(client: ApiClient, cardId: string, signal?: AbortSignal) {
  const result = await client.request<{ collectionIds: string[] }>(
    `/api/v1/vocabulary/cards/${encodeURIComponent(cardId)}/collections`, { signal },
  );
  if (!Array.isArray(result?.collectionIds) || result.collectionIds.some(id => typeof id !== 'string' || !id.trim())) {
    throw new ApiError({ kind: 'server', code: 'CARD_COLLECTIONS_INVALID' });
  }
  return [...new Set(result.collectionIds)];
}

export async function updateCardCollections(
  client: ApiClient,
  cardId: string,
  previous: string[],
  selected: string[],
  signal: AbortSignal,
) {
  if (!selected.length) throw new Error('Choose at least one collection');
  const additions = selected.filter(id => !previous.includes(id));
  const removals = previous.filter(id => !selected.includes(id));
  // The ordinary “change collection” path is one transaction on Core.
  if (additions.length === 1 && removals.length === 1) {
    await moveCollectionItems(client, removals[0], additions[0], [cardId], signal);
    return;
  }
  // The multi-select API has no replace operation. Never remove an old membership
  // before all requested destinations have accepted the card. Stop on first failure.
  for (const id of additions) {
    if (signal.aborted) return;
    await addCollectionItems(client, id, [cardId], signal);
  }
  for (const id of removals) {
    if (signal.aborted) return;
    await removeCollectionItem(client, id, cardId, signal);
  }
}
