import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { ApiClient } from '../src/api/client';
import { isolatedAccounts, signIn } from './isolated';

test.use({ screenshot: 'off', video: 'off', trace: 'off' });
isolatedAccounts();

test('the same Core client reads pages, uploads and fetches a protected image and consumes SSE', async ({
  page, baseURL,
}, info) => {
  test.skip(info.project.name !== 'desktop', 'Runs in the Playwright Node worker with a browser session');
  await page.goto('/');
  const authenticated = page.waitForRequest('/api/v1/me');
  await signIn(page, process.env.LEARNER_QA_SECOND_EMAIL!);
  await expect(page.getByRole('heading', { name: 'Your study plan' })).toBeVisible();
  const header = await (await authenticated).headerValue('authorization');
  if (!header?.startsWith('Bearer ')) throw new Error('Missing learner session');
  const controller = new AbortController();
  const client = new ApiClient({
    signal: controller.signal, expire: () => controller.abort(), token: async () => header.slice(7),
  });
  const location = new URL(baseURL!);
  Object.assign(globalThis, { window: { location }, location });
  try {
    const result = await client.page('/api/v1/notifications', 0, 5);
    expect(result).toMatchObject({ page: 0, size: 5, items: expect.any(Array) });
    const body = new FormData();
    const symbol = await readFile('../mobile/assets/brand/symbol.png');
    body.append('file', new Blob([new Uint8Array(symbol)], { type: 'image/png' }), 'symbol.png');
    const avatar = '/api/v1/learner/profile/avatar';
    await client.upload(avatar, body, { method: 'PUT' });
    const image = await client.binary(avatar);
    expect(image.blob?.type).toBe('image/png');
    expect(image.blob?.size).toBeGreaterThan(0);
    const tag = image.headers.get('etag');
    if (tag) expect((await client.binary(avatar, { headers: { 'If-None-Match': tag } })).status).toBe(304);
    const events = client.events('/api/v1/lessons/mine/80000000-0000-4000-8000-000000000004/stream');
    const first = await events.next();
    expect(first.value?.event).toBe('lesson-progress');
    expect(JSON.parse(first.value!.data).state).toBe('READY');
    expect((await events.next()).done).toBe(true);
  } finally {
    controller.abort();
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'location');
  }
});
