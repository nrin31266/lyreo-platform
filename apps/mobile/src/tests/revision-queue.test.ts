import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../api/errors';
import { cancelRegisteredRevisionQueues } from '../api/purge-registry';
import { createRevisionQueue } from '../api/revision-queue';

test('debounces rapid enqueue calls, serializes sends, and chains revision numbers', async () => {
  const sent: Array<{ answers: Record<string, string>; revision: number }> = [];
  let resolveFirst!: (val: { revision: number }) => void;
  let callIndex = 0;

  const queue = createRevisionQueue<{ answers: Record<string, string> }, { revision: number }>({
    initialRevision: 5,
    debounceMs: 15,
    send: async (payload, revision) => {
      callIndex += 1;
      sent.push({ answers: payload.answers, revision });
      if (callIndex === 1) {
        return new Promise((resolve) => {
          resolveFirst = resolve;
        });
      }
      return { revision: revision + 1 };
    },
  });

  // Rapid taps during debounce coalesce to latest draft.
  queue.enqueue({ answers: { q1: 'A' } });
  queue.enqueue({ answers: { q1: 'B' } });
  queue.enqueue({ answers: { q1: 'C' } });

  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0], { answers: { q1: 'C' }, revision: 5 });
  assert.equal(queue.isInFlight(), true);

  // Tap during in-flight queues next save without concurrent request.
  queue.enqueue({ answers: { q1: 'C', q2: 'D' } });
  assert.equal(sent.length, 1);

  const flushPromise = queue.flush();
  resolveFirst({ revision: 6 });

  const flushed = await flushPromise;
  assert.equal(flushed.revision, 7);
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[1], { answers: { q1: 'C', q2: 'D' }, revision: 6 });

  queue.dispose();
});

test('transformPayload strips frozen/checked answers right before sending', async () => {
  const frozenIds = new Set<string>();
  const sentPayloads: Array<Record<string, string>> = [];

  const queue = createRevisionQueue<Record<string, string>, { revision: number }>({
    initialRevision: 1,
    debounceMs: 50,
    transformPayload: (draft) => {
      const filtered: Record<string, string> = {};
      for (const [key, value] of Object.entries(draft)) {
        if (!frozenIds.has(key)) filtered[key] = value;
      }
      return Object.keys(filtered).length > 0 ? filtered : null;
    },
    send: async (payload, revision) => {
      sentPayloads.push(payload);
      return { revision: revision + 1 };
    },
  });

  queue.enqueue({ q1: 'ans1', q2: 'ans2' });
  // Question q1 is checked/frozen before flush fires.
  frozenIds.add('q1');

  const result = await queue.flush();
  assert.equal(result.revision, 2);
  assert.deepEqual(sentPayloads, [{ q2: 'ans2' }]);

  // If all remaining keys are frozen, send is skipped cleanly.
  frozenIds.add('q2');
  queue.enqueue({ q2: 'ans2' });
  const skipped = await queue.flush();
  assert.equal(skipped.revision, 2);
  assert.equal(sentPayloads.length, 1);

  queue.dispose();
});

test('409 STALE_REVISION invokes onStaleRevision and retries with adopted revision', async () => {
  const seenRevisions: number[] = [];
  let staleCalledWith: ApiError | undefined;

  const queue = createRevisionQueue<{ val: string }, { revision: number }>({
    initialRevision: 3,
    debounceMs: 0,
    onStaleRevision: (error) => {
      staleCalledWith = error;
      return error.currentRevision;
    },
    send: async (_payload, revision) => {
      seenRevisions.push(revision);
      if (revision === 3) {
        throw new ApiError({
          kind: 'conflict',
          status: 409,
          code: 'STALE_REVISION',
          currentRevision: 8,
        });
      }
      return { revision: 9 };
    },
  });

  queue.enqueue({ val: 'updated' });
  const flushed = await queue.flush();
  assert.equal(staleCalledWith?.currentRevision, 8);
  assert.deepEqual(seenRevisions, [3, 8]);
  assert.equal(flushed.revision, 9);

  queue.dispose();
});

test('409 STATE_CONFLICT and SESSION_EXPIRED never retry, invoke onStateConflict, and reject', async () => {
  for (const code of ['STATE_CONFLICT', 'SESSION_EXPIRED'] as const) {
    let sendCount = 0;
    let conflictError: ApiError | undefined;

    const queue = createRevisionQueue<{ val: string }, { revision: number }>({
      initialRevision: 4,
      debounceMs: 10,
      onStateConflict: (err) => {
        conflictError = err;
      },
      send: async () => {
        sendCount += 1;
        throw new ApiError({ kind: 'conflict', status: 409, code });
      },
    });

    queue.enqueue({ val: 'x' });
    await assert.rejects(
      () => queue.flush(),
      (err) => err instanceof ApiError && err.code === code,
    );
    assert.equal(sendCount, 1);
    assert.equal(conflictError?.code, code);
    queue.dispose();
  }
});

test('purge-registry cancels active revision queues', async () => {
  let aborted = false;
  const queue = createRevisionQueue<{ val: string }, { revision: number }>({
    initialRevision: 1,
    debounceMs: 0,
    purgeKey: 'test-purge-queue',
    send: (_payload, _revision, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => {
        aborted = true;
        const err = new Error('Aborted');
        err.name = 'AbortError';
        reject(err);
      });
    }),
  });

  queue.enqueue({ val: 'draft' });
  const flushPromise = queue.flush();
  await new Promise((resolve) => setTimeout(resolve, 10));

  cancelRegisteredRevisionQueues();
  await assert.rejects(() => flushPromise, (err) => err instanceof ApiError && err.kind === 'aborted');
  assert.equal(aborted, true);

  queue.dispose();
});
