import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '@/api/errors';
import {
  DueReviewBusyError,
  DueReviewCoordinator,
  DueReviewRecoveryError,
  type PendingDueReview,
} from '../due-review-coordinator';
import type { CardReviewResponse } from '../collections-types';

const LEARNER_ID = 'learner-1';
const BACKEND = 'https://api.example.com';
const CARD_ID = '11111111-1111-4111-8111-111111111111';

function receiptFor(rating: 'AGAIN' | 'HARD' | 'GOOD' | 'EASY' = 'GOOD', reviewCount = 1): CardReviewResponse {
  return {
    cardId: CARD_ID,
    reviewCount,
    lapseCount: 0,
    stability: rating === 'GOOD' ? 4 : 1,
    difficulty: 5,
    srsState: 'LEARNING',
    nextReviewAt: '2026-12-12T00:00:00Z',
    intervalPreviews: {
      AGAIN: { intervalDays: 1, nextReviewAt: '2026-12-09T00:00:00Z' },
      HARD: { intervalDays: 2, nextReviewAt: '2026-12-10T00:00:00Z' },
      GOOD: { intervalDays: 4, nextReviewAt: '2026-12-12T00:00:00Z' },
      EASY: { intervalDays: 7, nextReviewAt: '2026-12-15T00:00:00Z' },
    },
  };
}

function makeHarness() {
  let stored: PendingDueReview | null = null;
  let seq = 0;
  let nowMs = 1_700_000_000_000;
  const coordinator = new DueReviewCoordinator(
    LEARNER_ID,
    BACKEND,
    {
      read: async () => stored,
      write: async (v) => { stored = v; },
      remove: async () => { stored = null; },
    },
    () => `90000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`,
    () => nowMs,
  );
  return {
    coordinator,
    getStored: () => stored,
    advance: (ms: number) => { nowMs += ms; },
  };
}

test('DueReviewCoordinator persists intent before send, retries same idempotency key on network timeout, and clears on acknowledge', async () => {
  const { coordinator, getStored } = makeHarness();
  let calls = 0;
  const keys: string[] = [];

  await assert.rejects(
    coordinator.submit({ id: CARD_ID, reviewCount: 0 }, 'GOOD', async (intent) => {
      calls += 1;
      keys.push(intent.key);
      throw new ApiError({ kind: 'timeout' });
    }),
    (err) => err instanceof ApiError && err.kind === 'timeout',
  );

  assert.ok(getStored());
  assert.equal(getStored()?.receipt, undefined);

  // Submitting another card while pending exists is rejected.
  await assert.rejects(
    coordinator.submit({ id: CARD_ID, reviewCount: 0 }, 'EASY', async () => receiptFor('EASY')),
    DueReviewRecoveryError,
  );

  const retried = await coordinator.retry(async (intent) => {
    calls += 1;
    keys.push(intent.key);
    return receiptFor('GOOD');
  });

  assert.equal(calls, 2);
  assert.equal(keys[0], keys[1]);
  assert.equal(retried.receipt?.stability, 4);

  await coordinator.acknowledge(retried.key);
  assert.equal(getStored(), null);
});

test('DueReviewCoordinator marks STALE_REVISION / REJECTED as blocked and enforces 429 cooldown', async () => {
  const { coordinator, getStored, advance } = makeHarness();

  await assert.rejects(
    coordinator.submit({ id: CARD_ID, reviewCount: 0 }, 'HARD', async () => {
      throw new ApiError({ kind: 'conflict', status: 409, code: 'STALE_REVISION' });
    }),
  );
  assert.equal(getStored()?.blocked, 'STALE_REVISION');

  // Calling retry while blocked throws RecoveryError until explicitly acknowledged.
  await assert.rejects(coordinator.retry(async () => receiptFor('HARD')), DueReviewRecoveryError);
  await coordinator.acknowledge(getStored()!.key);
  assert.equal(getStored(), null);

  // Rate limit sets retryAt cooldown.
  await assert.rejects(
    coordinator.submit({ id: CARD_ID, reviewCount: 1 }, 'GOOD', async () => {
      throw new ApiError({ kind: 'rateLimited', status: 429, retryAfterSeconds: 5 });
    }),
  );
  assert.ok((getStored()?.retryAt ?? 0) > 1_700_000_000_000);
  await assert.rejects(coordinator.retry(async () => receiptFor('GOOD')), DueReviewRecoveryError);

  advance(6000);
  const resolved = await coordinator.retry(async () => receiptFor('GOOD', 2));
  assert.ok(resolved.receipt);
});

test('DueReviewCoordinator prevents concurrent in-flight submits with DueReviewBusyError', async () => {
  const { coordinator } = makeHarness();
  let release!: () => void;
  const first = coordinator.submit({ id: CARD_ID, reviewCount: 0 }, 'GOOD', async () => {
    await new Promise<void>((res) => { release = res; });
    return receiptFor('GOOD');
  });
  await assert.rejects(
    coordinator.submit({ id: CARD_ID, reviewCount: 0 }, 'EASY', async () => receiptFor('EASY')),
    DueReviewBusyError,
  );
  release();
  const done = await first;
  await coordinator.acknowledge(done.key);
});
