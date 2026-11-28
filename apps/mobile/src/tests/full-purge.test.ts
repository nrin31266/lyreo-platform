import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../api/errors';
import {
  getInFlightControllerCount,
  runFullPurgePipeline,
  trackInFlightController,
} from '../api/full-purge';
import { registerPurgeHandler } from '../api/purge-registry';
import { createMobileQueryClient, shouldRetryMobileQuery } from '../api/query-client';
import { sharedRateLimitTracker } from '../api/rate-limit';
import { createRevisionQueue } from '../api/revision-queue';
import { sessionEvents, type SessionEndReason } from '../auth/session-events';

test('runFullPurgePipeline executes all 6 steps in deterministic order', async () => {
  const steps: string[] = [];

  // Step 1 setup: in-flight AbortController + active revision queue.
  const controller = new AbortController();
  const untrack = trackInFlightController(controller);
  controller.signal.addEventListener('abort', () => {
    steps.push('1a:abort-inflight');
  });

  const queue = createRevisionQueue<{ draft: string }, { revision: number }>({
    initialRevision: 1,
    debounceMs: 500,
    purgeKey: 'full-purge-test-queue',
    send: async () => ({ revision: 2 }),
  });
  queue.enqueue({ draft: 'pending' });

  // Step 3 setup: QueryClient with cached data.
  const queryClient = createMobileQueryClient();
  queryClient.setQueryData(['entitlements'], { tier: 'PLUS' });
  const origCancel = queryClient.cancelQueries.bind(queryClient);
  const origClear = queryClient.clear.bind(queryClient);
  queryClient.cancelQueries = async (...args) => {
    steps.push('3a:cancel-queries');
    return origCancel(...args);
  };
  queryClient.clear = () => {
    steps.push('3b:clear-queries');
    return origClear();
  };

  // Step 4 setup: registered purge handler.
  const unregisterHandler = registerPurgeHandler('test-audio-cache', () => {
    steps.push('4a:registered-handler');
  });

  // Step 5 setup: rate limit cooldown.
  sharedRateLimitTracker.recordCooldown('chat', 30);
  assert.ok(sharedRateLimitTracker.getCooldownUntil('chat') !== undefined);

  // Step 6 setup: sessionEvents listener.
  const emitted: SessionEndReason[] = [];
  const offSession = sessionEvents.onSessionEnded((reason) => {
    steps.push(`6:emit-${reason}`);
    emitted.push(reason);
  });

  try {
    await runFullPurgePipeline({
      reason: 'logout',
      invalidateSession: async () => {
        steps.push('2:invalidate-session');
      },
      queryClient,
      clearImageCache: async () => {
        steps.push('4b:clear-image-cache');
      },
    });

    assert.equal(controller.signal.aborted, true);
    assert.equal(getInFlightControllerCount(), 0);
    assert.equal(queue.isPending(), false);
    assert.equal(queryClient.getQueryData(['entitlements']), undefined);
    assert.equal(sharedRateLimitTracker.getCooldownUntil('chat'), undefined);
    assert.deepEqual(emitted, ['logout']);
    assert.deepEqual(steps, [
      '1a:abort-inflight',
      '2:invalidate-session',
      '3a:cancel-queries',
      '3b:clear-queries',
      '4a:registered-handler',
      '4b:clear-image-cache',
      '6:emit-logout',
    ]);
  } finally {
    untrack();
    unregisterHandler();
    offSession();
    queue.dispose();
  }
});

test('runFullPurgePipeline safely handles absent native image cache in Node', async () => {
  await runFullPurgePipeline({
    reason: 'expired',
    queryClient: null,
  });
});

test('shouldRetryMobileQuery skips retries on 4xx and non-transient ApiErrors', () => {
  assert.equal(shouldRetryMobileQuery(0, new ApiError({ kind: 'unauthorized', status: 401 })), false);
  assert.equal(shouldRetryMobileQuery(0, new ApiError({ kind: 'forbidden', status: 403 })), false);
  assert.equal(shouldRetryMobileQuery(0, new ApiError({ kind: 'notFound', status: 404 })), false);
  assert.equal(shouldRetryMobileQuery(0, new ApiError({ kind: 'conflict', status: 409 })), false);
  assert.equal(shouldRetryMobileQuery(0, new ApiError({ kind: 'rateLimited', status: 429 })), false);
  assert.equal(shouldRetryMobileQuery(0, new ApiError({ kind: 'aborted' })), false);

  assert.equal(shouldRetryMobileQuery(0, new ApiError({ kind: 'network' })), true);
  assert.equal(shouldRetryMobileQuery(1, new ApiError({ kind: 'timeout' })), true);
  assert.equal(shouldRetryMobileQuery(1, new ApiError({ kind: 'server', status: 503 })), true);
  assert.equal(shouldRetryMobileQuery(2, new ApiError({ kind: 'server', status: 503 })), false);
});
