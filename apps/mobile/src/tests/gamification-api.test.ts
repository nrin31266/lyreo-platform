import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ApiClient } from '@/api/client';
import { getAchievementBadge, postMissionClaim } from '@/features/progress/gamification-api';

test('mission retries retain the idempotency key and the next UTC period has a separate key', async () => {
  const requests: [string, string | undefined][] = [];
  const client = {
    request: async (path, options) => { requests.push([path, options?.idempotencyKey]); },
  } as ApiClient;
  const mission = { missionId: 'mission-1', periodKey: '2026-12-12' };

  await postMissionClaim(client, mission);
  await postMissionClaim(client, mission);
  await postMissionClaim(client, { ...mission, periodKey: '2026-12-13' });

  assert.equal(requests[0][0], '/api/v1/gamification/missions/mission-1/claim');
  assert.deepEqual(requests[0], requests[1]);
  assert.notEqual(requests[0][1], requests[2][1]);
});

test('achievement badge revalidation retains the original image after a 304', async () => {
  const requests: (HeadersInit | undefined)[] = [];
  const client = {
    requestRaw: async (_path, options) => {
      requests.push(options?.headers);
      return requests.length === 1
        ? { status: 200, ok: true, notModified: false, headers: new Headers({ 'Content-Type': 'image/png' }),
            data: Uint8Array.of(1, 2, 3).buffer, etag: '"v1"' }
        : { status: 304, ok: false, notModified: true, headers: new Headers() };
    },
  } as ApiClient;

  const first = await getAchievementBadge(client, 'badge-1', undefined);
  const second = await getAchievementBadge(client, 'badge-1', first);
  assert.equal(first.uri, 'data:image/png;base64,AQID');
  assert.deepEqual(requests, [undefined, { 'If-None-Match': '"v1"' }]);
  assert.equal(second, first);
});
