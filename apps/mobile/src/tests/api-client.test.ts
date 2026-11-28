import assert from 'node:assert/strict';
import test from 'node:test';
import { createApiClient, generateIdempotencyKey } from '../api/client';
import { ApiError, apiErrorFromResponse, isLockedSessionResponse } from '../api/errors';
import { detectRateLimitBucket } from '../api/rate-limit';
import { SessionUnavailableError } from '../auth/session-manager';
import { sessionEvents, type SessionEndReason } from '../auth/session-events';

test('Problem Details preserves safe fields, violations, and response correlation ID', async () => {
  const response = new Response(JSON.stringify({
    type: 'urn:lyreo:problem:request-validation-failed',
    title: 'Request validation failed',
    status: 400,
    detail: 'One or more request fields are invalid.',
    instance: '/api/v1/learner/preferences',
    code: 'REQUEST_VALIDATION_FAILED',
    correlationId: 'body-id',
    errors: [{ field: 'title', code: 'NotBlank', message: 'must not be blank' }],
  }), {
    status: 400,
    headers: {
      'Content-Type': 'application/problem+json',
      'X-Correlation-Id': 'header-id',
      ETag: '"v2"',
      Location: '/api/v1/items/123',
    },
  });

  const error = await apiErrorFromResponse(response);
  assert.equal(error.kind, 'validation');
  assert.equal(error.code, 'REQUEST_VALIDATION_FAILED');
  assert.equal(error.problemType, 'urn:lyreo:problem:request-validation-failed');
  assert.equal(error.instance, '/api/v1/learner/preferences');
  assert.equal(error.correlationId, 'header-id');
  assert.equal(error.etag, '"v2"');
  assert.equal(error.location, '/api/v1/items/123');
  assert.equal(error.isSessionRevokedOrLocked, false);
  assert.deepEqual(error.fieldErrors, [
    { field: 'title', code: 'NotBlank', message: 'must not be blank' },
  ]);
});

test('WWW-Authenticate parsing detects revoked/locked sessions case-insensitively', async () => {
  const lockedResponse = new Response(JSON.stringify({
    code: 'AUTHENTICATION_REQUIRED',
    detail: 'Authentication is required to access this resource.',
  }), {
    status: 401,
    headers: {
      'WWW-Authenticate':
        'Bearer error="invalid_token", error_description="This Session Is No Longer Valid"',
    },
  });

  assert.equal(isLockedSessionResponse(lockedResponse), true);
  const error = await apiErrorFromResponse(lockedResponse);
  assert.equal(error.wwwAuthenticateError, 'invalid_token');
  assert.equal(error.wwwAuthenticateDescription, 'This Session Is No Longer Valid');
  assert.equal(error.isSessionRevokedOrLocked, true);
});

test('API client adds auth, correlation ID, refreshes once on 401 with failedAccessToken, and retries once', async () => {
  const seenAuthorization: Array<string | null> = [];
  const seenCorrelationIds: Array<string | null> = [];
  const seenIdempotencyKeys: Array<string | null> = [];
  const seenFailedTokens: Array<string | undefined> = [];
  let fetchCount = 0;
  let refreshCount = 0;
  const idempotencyKey = generateIdempotencyKey();

  const client = createApiClient({
    baseUrl: 'http://core.test',
    getValidAccessToken: async () => 'access-1',
    refreshSession: async (failedToken) => {
      refreshCount += 1;
      seenFailedTokens.push(failedToken);
      return 'access-2';
    },
    invalidateSession: async () => {},
    fetchImplementation: async (_input, init) => {
      fetchCount += 1;
      const headers = new Headers(init?.headers);
      seenAuthorization.push(headers.get('Authorization'));
      seenCorrelationIds.push(headers.get('X-Correlation-Id'));
      seenIdempotencyKeys.push(headers.get('Idempotency-Key'));
      if (fetchCount === 1) {
        return new Response(JSON.stringify({ code: 'AUTHENTICATION_REQUIRED' }), { status: 401 });
      }
      return new Response(JSON.stringify({ id: 'user-1' }), { status: 200 });
    },
  });

  assert.deepEqual(
    await client.request('/api/v1/me', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({ ok: true }),
    }),
    { id: 'user-1' },
  );
  assert.equal(fetchCount, 2);
  assert.equal(refreshCount, 1);
  assert.deepEqual(seenFailedTokens, ['access-1']);
  assert.deepEqual(seenAuthorization, ['Bearer access-1', 'Bearer access-2']);
  assert.ok(seenCorrelationIds[0] && seenCorrelationIds[0] === seenCorrelationIds[1]);
  assert.deepEqual(seenIdempotencyKeys, [idempotencyKey, idempotencyKey]);
});

test('concurrent 401s on the same token share a single refresh call', async () => {
  let refreshCount = 0;
  let resolveRefresh!: (token: string | null) => void;
  const refreshGate = new Promise<string | null>((resolve) => {
    resolveRefresh = resolve;
  });

  const client = createApiClient({
    baseUrl: 'http://core.test',
    getValidAccessToken: async () => 'access-1',
    refreshSession: async () => {
      refreshCount += 1;
      return refreshGate;
    },
    invalidateSession: async () => {},
    fetchImplementation: async (_input, init) => {
      const auth = new Headers(init?.headers).get('Authorization');
      if (auth === 'Bearer access-1') {
        return new Response(JSON.stringify({ code: 'AUTHENTICATION_REQUIRED' }), { status: 401 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
  });

  const reqA = client.request('/api/v1/a');
  const reqB = client.request('/api/v1/b');
  await new Promise((resolve) => setTimeout(resolve, 10));
  resolveRefresh('access-2');

  assert.deepEqual(await Promise.all([reqA, reqB]), [{ ok: true }, { ok: true }]);
  assert.equal(refreshCount, 1);
});

test('locked session 401 skips refresh, runs purge with account_locked, and throws ApiError', async () => {
  let refreshCount = 0;
  let invalidateCount = 0;
  const emitted: SessionEndReason[] = [];
  const off = sessionEvents.onSessionEnded((reason) => emitted.push(reason));

  try {
    const client = createApiClient({
      baseUrl: 'http://core.test',
      getValidAccessToken: async () => 'access-1',
      refreshSession: async () => {
        refreshCount += 1;
        return 'access-2';
      },
      invalidateSession: async () => {
        invalidateCount += 1;
      },
      fetchImplementation: async () => new Response(JSON.stringify({
        code: 'AUTHENTICATION_REQUIRED',
        detail: 'Authentication is required to access this resource.',
      }), {
        status: 401,
        headers: {
          'WWW-Authenticate': 'Bearer error="invalid_token", error_description="This session is no longer valid"',
        },
      }),
    });

    await assert.rejects(
      () => client.request('/api/v1/me'),
      (error) =>
        error instanceof ApiError
        && error.kind === 'unauthorized'
        && error.isSessionRevokedOrLocked === true,
    );
    assert.equal(refreshCount, 0);
    assert.equal(invalidateCount, 1);
    assert.deepEqual(emitted, ['account_locked']);
  } finally {
    off();
  }
});

test('a second 401 invalidates the session without an unbounded retry', async () => {
  let fetchCount = 0;
  let invalidateCount = 0;
  const emitted: SessionEndReason[] = [];
  const off = sessionEvents.onSessionEnded((reason) => emitted.push(reason));

  try {
    const client = createApiClient({
      baseUrl: 'http://core.test',
      getValidAccessToken: async () => 'access-1',
      refreshSession: async () => 'access-2',
      invalidateSession: async () => { invalidateCount += 1; },
      fetchImplementation: async () => {
        fetchCount += 1;
        return new Response(JSON.stringify({
          title: 'Authentication required',
          code: 'AUTHENTICATION_REQUIRED',
        }), { status: 401 });
      },
    });

    await assert.rejects(
      () => client.request('/api/v1/me'),
      error => error instanceof ApiError && error.kind === 'unauthorized',
    );
    assert.equal(fetchCount, 2);
    assert.equal(invalidateCount, 1);
    assert.deepEqual(emitted, ['expired']);
  } finally {
    off();
  }
});

test('fetch failures are normalized as network errors', async () => {
  const client = createApiClient({
    baseUrl: 'http://core.test',
    getValidAccessToken: async () => 'access-1',
    refreshSession: async () => null,
    invalidateSession: async () => {},
    fetchImplementation: async () => { throw new TypeError('Network request failed'); },
  });

  await assert.rejects(
    () => client.request('/api/v1/me'),
    error => error instanceof ApiError && error.kind === 'network',
  );
});

test('identity refresh outages are normalized as network errors', async () => {
  const client = createApiClient({
    baseUrl: 'http://core.test',
    getValidAccessToken: async () => { throw new SessionUnavailableError(new TypeError('offline')); },
    refreshSession: async () => null,
    invalidateSession: async () => {},
    fetchImplementation: async () => new Response(),
  });

  await assert.rejects(
    () => client.request('/api/v1/me'),
    error => error instanceof ApiError && error.kind === 'network',
  );
});

test('internal timeout maps to kind timeout distinct from caller AbortSignal kind aborted', async () => {
  const client = createApiClient({
    baseUrl: 'http://core.test',
    getValidAccessToken: async () => 'access-1',
    refreshSession: async () => null,
    invalidateSession: async () => {},
    fetchImplementation: (_input, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        const err = new Error('The operation was aborted');
        err.name = 'AbortError';
        reject(err);
      });
    }),
  });

  await assert.rejects(
    () => client.request('/api/v1/chat/ask', { timeoutMs: 20 }),
    (error) => error instanceof ApiError && error.kind === 'timeout',
  );

  const callerController = new AbortController();
  const abortedPromise = client.request('/api/v1/me', {
    signal: callerController.signal,
    timeoutMs: 5_000,
  });
  setTimeout(() => callerController.abort(), 10);

  await assert.rejects(
    () => abortedPromise,
    (error) => error instanceof ApiError && error.kind === 'aborted',
  );
});

test('requestMultipart rebuilds FormData per 401 retry, omits Content-Type, preserves keys, and never retries 4xx', async () => {
  let formBuildCount = 0;
  let fetchCount = 0;
  const contentTypes: Array<string | null> = [];
  const idempotencyKeys: Array<string | null> = [];
  const correlationIds: Array<string | null> = [];
  const bodies: unknown[] = [];

  const client = createApiClient({
    baseUrl: 'http://core.test',
    getValidAccessToken: async () => 'access-1',
    refreshSession: async () => 'access-2',
    invalidateSession: async () => {},
    fetchImplementation: async (_input, init) => {
      fetchCount += 1;
      const headers = new Headers(init?.headers);
      contentTypes.push(headers.get('Content-Type'));
      idempotencyKeys.push(headers.get('Idempotency-Key'));
      correlationIds.push(headers.get('X-Correlation-Id'));
      bodies.push(init?.body);
      if (fetchCount === 1) {
        return new Response(JSON.stringify({ code: 'AUTHENTICATION_REQUIRED' }), { status: 401 });
      }
      return new Response(JSON.stringify({ attemptId: 'att-1' }), { status: 202 });
    },
  });

  const key = generateIdempotencyKey();
  const result = await client.requestMultipart<{ attemptId: string }>(
    '/api/v1/lessons/l1/activities/a1/shadowing/sentences/s1/attempts?revision=3',
    () => {
      formBuildCount += 1;
      const fd = new FormData();
      fd.append('attempt', String(formBuildCount));
      return fd;
    },
    {
      idempotencyKey: key,
      headers: { 'Content-Type': 'multipart/form-data' },
    },
  );

  assert.deepEqual(result, { attemptId: 'att-1' });
  assert.equal(formBuildCount, 2);
  assert.notEqual(bodies[0], bodies[1]);
  assert.deepEqual(contentTypes, [null, null]);
  assert.deepEqual(idempotencyKeys, [key, key]);
  assert.ok(correlationIds[0] && correlationIds[0] === correlationIds[1]);

  let fourXxFetchCount = 0;
  const errorClient = createApiClient({
    baseUrl: 'http://core.test',
    getValidAccessToken: async () => 'access-1',
    refreshSession: async () => 'access-2',
    invalidateSession: async () => {},
    fetchImplementation: async () => {
      fourXxFetchCount += 1;
      return new Response(JSON.stringify({ code: 'PAYLOAD_TOO_LARGE' }), { status: 413 });
    },
  });

  await assert.rejects(
    () => errorClient.requestMultipart('/api/v1/learner/profile/avatar', () => new FormData(), { method: 'PUT' }),
    (error) => error instanceof ApiError && error.kind === 'payloadTooLarge' && error.status === 413,
  );
  assert.equal(fourXxFetchCount, 1);
});

test('requestRaw handles binary ArrayBuffer, ETag/Location headers, and 304 Not Modified', async () => {
  let callIndex = 0;
  const client = createApiClient({
    baseUrl: 'http://core.test',
    getValidAccessToken: async () => 'access-1',
    refreshSession: async () => null,
    invalidateSession: async () => {},
    fetchImplementation: async () => {
      callIndex += 1;
      if (callIndex === 1) {
        return new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: {
            ETag: '"etag-1"',
            Location: '/api/v1/learner/profile/avatar',
          },
        });
      }
      return new Response(null, {
        status: 304,
        headers: { ETag: '"etag-1"' },
      });
    },
  });

  const binary = await client.requestRaw('/api/v1/learner/profile/avatar');
  assert.equal(binary.status, 200);
  assert.equal(binary.notModified, false);
  assert.equal(binary.etag, '"etag-1"');
  assert.equal(binary.location, '/api/v1/learner/profile/avatar');
  assert.deepEqual(Array.from(new Uint8Array(binary.data!)), [1, 2, 3, 4]);

  const notModified = await client.requestRaw('/api/v1/learner/profile/avatar', {
    headers: { 'If-None-Match': '"etag-1"' },
  });
  assert.equal(notModified.status, 304);
  assert.equal(notModified.notModified, true);
  assert.equal(notModified.etag, '"etag-1"');
  assert.equal(notModified.data, undefined);

  const authHeaders = await client.getAuthorizedHeaders({ 'If-None-Match': '"etag-1"' });
  assert.equal(authHeaders.Authorization, 'Bearer access-1');
  assert.equal(authHeaders['If-None-Match'], '"etag-1"');
  assert.ok(authHeaders['X-Correlation-Id']);
});

test('5-bucket rate limit detector matches backend scopes and records 429 cooldowns', async () => {
  assert.equal(detectRateLimitBucket('/api/v1/learner/profile/avatar'), 'media');
  assert.equal(detectRateLimitBucket('/api/v1/lessons/1/audio?v=2'), 'media');
  assert.equal(detectRateLimitBucket('/api/v1/vocabulary/packs/1/cover'), 'media');
  assert.equal(detectRateLimitBucket('/api/v1/gamification/achievements/1/badge'), 'media');
  assert.equal(detectRateLimitBucket('/api/v1/vocabulary/saved-items/1/media/2'), 'media');
  assert.equal(detectRateLimitBucket('/api/v1/chat/ask'), 'chat');
  assert.equal(detectRateLimitBucket('/api/v1/shadowing-attempts/1'), 'speech');
  assert.equal(detectRateLimitBucket('/api/v1/lessons/1/activities/2'), 'lesson');
  assert.equal(detectRateLimitBucket('/api/v1/entitlements'), 'general');

  const client = createApiClient({
    baseUrl: 'http://core.test',
    getValidAccessToken: async () => 'access-1',
    refreshSession: async () => null,
    invalidateSession: async () => {},
    now: () => 1_000_000,
    fetchImplementation: async () => new Response(JSON.stringify({ code: 'RATE_LIMITED' }), {
      status: 429,
      headers: { 'Retry-After': '12' },
    }),
  });

  await assert.rejects(
    () => client.request('/api/v1/chat/ask'),
    (error) => error instanceof ApiError && error.kind === 'rateLimited' && error.retryAfterSeconds === 12,
  );
  assert.equal(client.getRateLimitCooldownUntil('chat'), 1_012_000);
  assert.equal(client.getRateLimitCooldownUntil('general'), undefined);
  client.clearRateLimits();
  assert.equal(client.getRateLimitCooldownUntil('chat'), undefined);
});

test('Problem Details maps not found and rate limited responses to stable kinds', async () => {
  const notFound = await apiErrorFromResponse(new Response(JSON.stringify({
    code: 'RESOURCE_NOT_FOUND',
  }), { status: 404 }));
  const rateLimited = await apiErrorFromResponse(new Response(JSON.stringify({
    code: 'RATE_LIMITED',
  }), { status: 429 }));

  assert.equal(notFound.kind, 'notFound');
  assert.equal(rateLimited.kind, 'rateLimited');
});

test('a missing access token fails before sending a request', async () => {
  let fetchCount = 0;
  const client = createApiClient({
    baseUrl: 'http://core.test',
    getValidAccessToken: async () => null,
    refreshSession: async () => null,
    invalidateSession: async () => {},
    fetchImplementation: async () => {
      fetchCount += 1;
      return new Response();
    },
  });

  await assert.rejects(
    () => client.request('/api/v1/me'),
    error => error instanceof ApiError && error.kind === 'unauthorized',
  );
  assert.equal(fetchCount, 0);
});

test('204 responses return undefined and preserve a custom Accept header', async () => {
  let accept: string | null | undefined;
  const client = createApiClient({
    baseUrl: 'http://core.test',
    getValidAccessToken: async () => 'access-1',
    refreshSession: async () => null,
    invalidateSession: async () => {},
    fetchImplementation: async (_input, init) => {
      accept = new Headers(init?.headers).get('Accept');
      return new Response(null, { status: 204 });
    },
  });

  assert.equal(await client.request('/api/v1/audio', {
    headers: { Accept: 'audio/mpeg' },
  }), undefined);
  assert.equal(accept, 'audio/mpeg');
});

test('non-JSON success bodies are reported as unknown response errors', async () => {
  const client = createApiClient({
    baseUrl: 'http://core.test',
    getValidAccessToken: async () => 'access-1',
    refreshSession: async () => null,
    invalidateSession: async () => {},
    fetchImplementation: async () => new Response('not-json', { status: 200 }),
  });

  await assert.rejects(
    () => client.request('/api/v1/me'),
    error => error instanceof ApiError && error.kind === 'unknown',
  );
});
