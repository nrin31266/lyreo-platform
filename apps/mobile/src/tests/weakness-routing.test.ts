import assert from 'node:assert/strict';
import test from 'node:test';
import type { ApiClient } from '@/api/client';
import { ApiError } from '@/api/errors';
import { resolveWeaknessAction } from '@/features/progress/weakness-action-router';
import { APP_ROUTES } from '@/navigation/routes';

const id = 'ce72d1bb-e86b-4b4c-a8ff-bf18b2ed8a7b';
const weakness = (weaknessType: string, weaknessKey: string) =>
  ({ weaknessType, weaknessKey, severity: 35, sampleCount: 5 });

function clientFor(request: (path: string) => unknown): ApiClient {
  return { request: async <T>(path: string) => request(path) as T };
}

test('missing or empty grammar catalog does not substitute a different drill', async () => {
  for (const request of [() => ({ questionCount: 0 }), () => { throw new ApiError({ kind: 'notFound' }); }]) {
    assert.equal(await resolveWeaknessAction(clientFor(request), weakness('GRAMMAR_TOPIC', id)), null);
  }
});

test('invalid TOEIC keys and unavailable parts do not route to the grammar tab', async () => {
  const noRequest = clientFor(() => assert.fail('invalid key must not start a request'));
  assert.equal(await resolveWeaknessAction(noRequest, weakness('TOEIC_SECTION', 'UNKNOWN')), null);
  assert.equal(await resolveWeaknessAction(noRequest, weakness('TOEIC_PART', '8')), null);

  let requests = 0;
  const repeated = clientFor(() => {
    assert.ok(++requests <= 2, 'do not keep following repeated catalog pages');
    return { items: [{ id, parts: [{ part: 1, section: 'LISTENING', questionCount: 1 }] }], hasMore: true };
  });
  assert.equal(await resolveWeaknessAction(repeated, weakness('TOEIC_PART', '5')), null);
  assert.equal(requests, 2);
  const locked = clientFor(() => ({ items: [{ id, locked: true }], hasMore: false }));
  assert.equal(await resolveWeaknessAction(locked, weakness('TOEIC_SECTION', 'LISTENING')), null);
});

test('leaving while the TOEIC catalog loads does not fetch details or the next page', async () => {
  const controller = new AbortController();
  let requests = 0;
  const request = clientFor(() => {
    assert.equal(++requests, 1);
    controller.abort();
    return { items: [{ id, parts: [] }], hasMore: true };
  });
  assert.equal(await resolveWeaknessAction(request, weakness('TOEIC_SECTION', 'READING'), controller.signal), null);
  assert.equal(requests, 1);
});

test('lesson and pronunciation actions apply an activity filter, not an unrelated lesson ID', async () => {
  const client = clientFor(() => assert.fail('lesson filters do not need a catalog scan'));
  for (const [type, key, activity] of [
    ['LESSON_ACTIVITY', 'DICTATION', 'DICTATION'], ['SHADOWING_ASSESSMENT', 'FLUENCY', 'SHADOWING'],
  ]) {
    assert.deepEqual(await resolveWeaknessAction(client, weakness(type, key)),
      { pathname: APP_ROUTES.lessons, params: { activity } });
  }
});

test('vocabulary practice launches MIXED for playable units and opens detail for empty units', async () => {
  for (const MIXED of [0, 3]) {
    const request = clientFor(() => ({ modeAvailability: { MIXED } }));
    const route = await resolveWeaknessAction(request, weakness('VOCABULARY_UNIT', id));
    assert.ok(route && typeof route === 'object');
    assert.equal(route.params?.unitId, id);
    assert.equal(route.pathname, MIXED ? APP_ROUTES.vocabulary.practice : APP_ROUTES.vocabulary.unit);
    if (MIXED) assert.equal(route.params?.mode, 'MIXED');
  }
});

test('vocabulary lookup distinguishes headwords, saved cards and temporary request failures', async () => {
  const term = await resolveWeaknessAction(clientFor(() => ({ id })), weakness('VOCABULARY', id));
  assert.ok(term && typeof term === 'object');
  assert.equal(term.params?.headwordId, id);
  const card = await resolveWeaknessAction(clientFor(() => {
    throw new ApiError({ kind: 'notFound' });
  }), weakness('VOCABULARY', id));
  assert.ok(card && typeof card === 'object');
  assert.equal(card.pathname, APP_ROUTES.vocabulary.due);
  assert.equal(card.params?.focusCardId, id);
  await assert.rejects(resolveWeaknessAction(clientFor(() => {
    throw new ApiError({ kind: 'network' });
  }), weakness('VOCABULARY', id)), { kind: 'network' });
});
