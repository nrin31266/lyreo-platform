import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FlashcardReviewCoordinator, ReviewBusyError, ReviewRecoveryError, type PendingReview } from '../flashcard-review-coordinator';
import type { FlashcardItem, FlashcardReview } from '../flashcard-types';

const item = { entryId: 'entry', unitId: 'unit', reviewCount: 0 } as FlashcardItem;
const receipt = { entryId: 'entry', unitId: 'unit', packId: 'pack', reviewCount: 1 } as FlashcardReview;
function harness(now = () => 1000) {
  let pending: PendingReview | null = null, keys = 0;
  const storage = { read: async () => pending && structuredClone(pending), write: async (value: PendingReview) => { pending = structuredClone(value); }, remove: async () => { pending = null; } };
  const create = (learner = 'learner', backend = 'local') => new FlashcardReviewCoordinator(learner, backend, storage, () => `key-${++keys}`, now);
  return { create, storage, pending: () => pending };
}
test('synchronous lock rejects a second rating before the first storage read resolves', async () => {
  const h = harness(), c = h.create(); let calls = 0;
  const first = c.submit(item, 'pack', 'GOOD', async () => { calls++; return receipt; });
  await assert.rejects(c.submit(item, 'pack', 'EASY', async () => receipt), ReviewBusyError);
  assert.equal((await first).rating, 'GOOD'); assert.equal(calls, 1);
});
test('lost response after commit: remount retries the exact identity and consumes one receipt', async () => {
  const h = harness(); const attempts: PendingReview[] = [];
  await assert.rejects(h.create().submit(item, 'pack', 'AGAIN', async intent => { attempts.push(intent); throw { status: 504 }; }));
  const c = h.create(), restored = await c.restore(); assert.equal(restored?.rating, 'AGAIN');
  await assert.rejects(c.submit(item, 'pack', 'EASY', async () => receipt), ReviewRecoveryError);
  const confirmed = await c.retry(async intent => { attempts.push(intent); return receipt; });
  assert.deepEqual(attempts[0], attempts[1]); assert.equal(confirmed.receipt?.reviewCount, 1);
  await c.acknowledge(confirmed.key); assert.equal(h.pending(), null);
});
test('receipt survives restart and is recovered without another POST', async () => {
  const h = harness(); await h.create().submit(item, 'pack', 'HARD', async () => receipt);
  const result = await h.create().retry(async () => { throw new Error('must not POST'); });
  assert.equal(result.receipt?.reviewCount, 1);
});
for (const code of ['STALE_REVISION', 'IDEMPOTENCY_CONFLICT']) test(`${code}: no blind retry or new rating; explicit reload can acknowledge`, async () => {
  const h = harness(), c = h.create();
  await assert.rejects(c.submit(item, 'pack', 'GOOD', async () => { throw { status: 409, code }; }));
  assert.equal(h.pending()?.blocked, code);
  await assert.rejects(c.retry(async () => receipt), ReviewRecoveryError);
  await c.acknowledge(h.pending()!.key); assert.equal(h.pending(), null);
});
test('Retry-After survives remount, then retries using the same key', async () => {
  let now = 1000; const h = harness(() => now), c = h.create();
  await assert.rejects(c.submit(item, 'pack', 'EASY', async () => { throw { status: 429, retryAfterSeconds: 10 }; }));
  const key = h.pending()!.key;
  await assert.rejects(h.create().retry(async () => receipt), ReviewRecoveryError);
  now = 11000; const result = await h.create().retry(async () => receipt); assert.equal(result.key, key);
});
for (const status of [401, 403, 500]) test(`${status}: preserve unresolved intent and immutable payload`, async () => {
  const h = harness(), c = h.create();
  await assert.rejects(c.submit(item, 'pack', 'GOOD', async () => { throw { status }; }));
  assert.equal(h.pending()?.expectedReviewCount, 0); assert.equal(h.pending()?.rating, 'GOOD');
  await c.acknowledge(h.pending()!.key); assert.ok(h.pending());
});
test('learner/backend isolation rejects recovery from a different scope', async () => {
  const h = harness(); await assert.rejects(h.create().submit(item, 'pack', 'GOOD', async () => { throw new Error(); }));
  await assert.rejects(h.create('other').retry(async () => receipt), ReviewRecoveryError);
  await assert.rejects(h.create('learner', 'other-env').retry(async () => receipt), ReviewRecoveryError);
});
test('storage failure prevents POST and invalidating an in-flight request prevents late receipt writes', async () => {
  let calls = 0; const broken = new FlashcardReviewCoordinator('learner', 'local', { read: async () => null, write: async () => { throw new Error('disk'); }, remove: async () => {} }, () => 'key');
  await assert.rejects(broken.submit(item, 'pack', 'GOOD', async () => { calls++; return receipt; })); assert.equal(calls, 0);
  const h = harness(), c = h.create(); let finish!: (v: FlashcardReview) => void;
  const result = c.submit(item, 'pack', 'GOOD', () => new Promise(resolve => { finish = resolve; }));
  await new Promise(resolve => setTimeout(resolve, 0)); c.invalidate(); finish(receipt);
  await assert.rejects(result, ReviewRecoveryError); assert.equal(h.pending()?.receipt, undefined);
});
test('old pending intent retains expected count beyond 24h; wrong receipt never counts as confirmed', async () => {
  let now = 0; const h = harness(() => now), c = h.create();
  await assert.rejects(c.submit(item, 'pack', 'GOOD', async () => { throw new Error(); }));
  now = 25 * 3600000;
  await assert.rejects(c.retry(async intent => { assert.equal(intent.expectedReviewCount, 0); return { ...receipt, reviewCount: 2 }; }), ReviewRecoveryError);
  assert.equal(h.pending()?.receipt, undefined);
});
