import assert from 'node:assert/strict';
import test from 'node:test';
import type { ApiClient } from '@/api/client';
import { getSavedVocabularyStatuses, type SavedVocabularyTarget } from './saved-vocabulary-api';

test('saved-state reads 205 senses in bounded batches with no more than two concurrent requests', async () => {
  const targets: SavedVocabularyTarget[] = Array.from({ length: 205 }, (_, index) => ({ type: 'LEXICON_SENSE', lexiconSenseId: `sense-${index}` }));
  const sizes: number[] = []; let active = 0; let maximum = 0;
  const client: ApiClient = { request: async (path, init) => {
    assert.equal(path, '/api/v1/vocabulary/saved-items/status');
    const { targets: batch } = JSON.parse(init?.body as string) as { targets: SavedVocabularyTarget[] };
    sizes.push(batch.length); maximum = Math.max(maximum, ++active);
    await Promise.resolve(); active -= 1;
    return { statuses: batch.map(target => ({ target, saved: false, cardId: null })) } as never;
  } };
  const result = await getSavedVocabularyStatuses(client, targets);
  assert.deepEqual(sizes, [100, 100, 5]); assert.equal(maximum, 2);
  assert.deepEqual(result.statuses.map(status => status.target), targets);
});
test('missing status rows are an API error instead of silently marking senses unsaved', async () => {
  const client: ApiClient = { request: async () => ({ statuses: [] }) as never };
  await assert.rejects(() => getSavedVocabularyStatuses(client, [{ type: 'LEXICON_SENSE', lexiconSenseId: 'sense' }]), { code: 'SAVED_STATE_RESPONSE_INVALID' });
});

test('a saved status without a card ID cannot be edited as if it were a new save', async () => {
  const target = { type: 'LEXICON_SENSE' as const, lexiconSenseId: 'sense' };
  const client: ApiClient = { request: async () => ({ statuses: [{ target, saved: true, cardId: null }] }) as never };
  await assert.rejects(() => getSavedVocabularyStatuses(client, [target]), { code: 'SAVED_STATE_RESPONSE_INVALID' });
});
