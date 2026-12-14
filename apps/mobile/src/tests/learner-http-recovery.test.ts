import assert from 'node:assert/strict';
import test from 'node:test';
import { createApiClient } from '@/api/client';
import { ApiError } from '@/api/errors';
import { clearRateLimitCooldowns } from '@/api/rate-limit';
import { sessionEvents, type SessionEndReason } from '@/auth/session-events';
import { uploadLearnerAvatar } from '@/features/account/api';
import { resolveUpgradePrompt } from '@/features/entitlement/entitlement-model';

// Keep all requests in memory. Go through the transport's actual HTTP response handling,
// not just pre-constructed ApiErrors, to catch changes at the UI/API boundary.
function transport(respond: () => Response, now?: () => number) {
  const calls: RequestInit[] = [];
  let refreshes = 0;
  const client = createApiClient({
    baseUrl: 'https://core.test',
    getValidAccessToken: async () => 'fixture',
    refreshSession: async () => { refreshes++; return 'renewed'; },
    invalidateSession: async () => {},
    now,
    fetchImplementation: async (_, init) => {
      calls.push(init ?? {});
      return respond();
    },
  });
  return { client, calls, get refreshes() { return refreshes; } };
}

test('a locked session on the single 401 retry ends as locked, not ordinary token expiry', async () => {
  const reasons: SessionEndReason[] = [];
  const off = sessionEvents.onSessionEnded(reason => reasons.push(reason));
  let first = true;
  const fixture = transport(() => {
    if (first) {
      first = false;
      return new Response(null, { status: 401 });
    }
    return Response.json({ detail: 'Authentication is required to access this resource.' }, {
      status: 401, headers: { 'WWW-Authenticate': 'Bearer error="invalid_token", error_description="This session is no longer valid"' },
    });
  });
  try {
    await assert.rejects(fixture.client.request('/api/v1/me'),
      error => error instanceof ApiError && error.isSessionRevokedOrLocked);
    assert.equal(fixture.calls.length, 2);
    assert.equal(fixture.refreshes, 1);
    assert.deepEqual(reasons, ['account_locked']);
  } finally {
    off();
  }
});

for (const [code, reason] of [
  ['ACCESS_DENIED', 'ACCESS_DENIED'],
  ['FEATURE_ENTITLEMENT_REQUIRED', 'FEATURE_GRANT_REQUIRED'],
  ['QUOTA_EXCEEDED', 'QUOTA_EXCEEDED'],
] as const) {
  test('HTTP 403 ' + code + ' reaches the right prompt without resending the action', async () => {
    const quota = code === 'QUOTA_EXCEEDED' ? { limit: 5, remaining: 0, resetAt: '2027-01-01T00:00:00Z' } : {};
    const fixture = transport(() => Response.json({ code, featureKey: 'chat.tutor', ...quota }, { status: 403 }));
    await assert.rejects(fixture.client.request('/api/v1/chat/ask', { method: 'POST' }), error => {
      assert.ok(error instanceof ApiError);
      const prompt = resolveUpgradePrompt({ error });
      assert.equal(prompt?.reason, reason);
      assert.equal(prompt.featureKey, 'chat.tutor');
      if (reason === 'QUOTA_EXCEEDED') {
        assert.equal(prompt.used, 5);
        assert.equal(prompt.remaining, 0);
        assert.equal(prompt.resetAt, quota.resetAt);
      }
      return true;
    });
    assert.equal(fixture.calls.length, 1);
    assert.equal(fixture.refreshes, 0);
  });
}

for (const status of [400, 413]) {
  test('avatar upload maps HTTP ' + status + ' without retrying even with a non-JSON body', async () => {
    const fixture = transport(() => new Response('Upload rejected', { status }));
    await assert.rejects(uploadLearnerAvatar(fixture.client, new File(['fixture'], 'avatar.jpg', { type: 'image/jpeg' })),
      error => error instanceof ApiError && error.status === status
        && error.kind === (status === 413 ? 'payloadTooLarge' : 'validation'));
    assert.equal(fixture.calls.length, 1);
    assert.equal(fixture.calls[0].method, 'PUT');
    assert.ok(fixture.calls[0].body instanceof FormData);
    assert.equal(fixture.refreshes, 0);
  });
}

test('429 cooldowns stay independent across five buckets, cannot shorten and expire on schedule', async () => {
  let now = 1_000;
  let seconds = 10;
  const { client } = transport(() => new Response(null, {
    status: 429, headers: { 'Retry-After': String(seconds) },
  }), () => now);
  const routes = [
    ['media', '/api/v1/lessons/1/audio?version=1'],
    ['chat', '/api/v1/chat/ask'],
    ['speech', '/api/v1/shadowing-attempts/1'],
    ['lesson', '/api/v1/lessons/1/activities/2'],
    ['general', '/api/v1/notifications'],
  ] as const;
  try {
    for (const [bucket, path] of routes) {
      assert.equal(client.getRateLimitCooldownUntil(bucket), undefined);
      await assert.rejects(client.request(path), { kind: 'rateLimited', retryAfterSeconds: seconds });
      assert.equal(client.getRateLimitCooldownUntil(bucket), now + seconds * 1000);
      seconds++;
    }
    seconds = 1;
    await assert.rejects(client.requestRaw(routes[0][1]), { kind: 'rateLimited' });
    assert.equal(client.getRateLimitCooldownUntil('media'), 11_000);
    now = 11_000;
    assert.equal(client.getRateLimitCooldownUntil('media'), undefined);
    assert.equal(client.getRateLimitCooldownUntil('chat'), 12_000);
    now = 15_000;
    for (const [bucket] of routes) assert.equal(client.getRateLimitCooldownUntil(bucket), undefined);
  } finally {
    clearRateLimitCooldowns();
  }
});
