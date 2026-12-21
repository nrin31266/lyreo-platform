// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { User } from 'oidc-client-ts';
import { SessionCredentials } from '@/auth/credentials';
import { ApiClient, HttpError } from './client';
import { retryRead } from './errors';

const me = '/api/v1/me';
const get = vi.fn<typeof fetch>();
function setup() {
  const user = (access_token: string) => ({ access_token, refresh_token: 'fixture', expires_in: 90,
    profile: { sub: 'one' } } as User);
  const expired = vi.fn();
  const manager = { signinSilent: vi.fn().mockResolvedValue(user('new')), removeUser: vi.fn() };
  const credentials = new SessionCredentials(user('old'), manager, expired);
  return { api: new ApiClient(credentials), expired, credentials, manager };
}

beforeEach(() => {
  const location = new URL('https://example.test');
  vi.stubGlobal('window', { location });
  vi.stubGlobal('location', location);
  vi.stubGlobal('fetch', get.mockReset());
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('sends a stable reference across a 401 and never forwards credentials outside Core', async () => {
  const { api, manager } = setup();
  get.mockImplementation(async (_, options) => new Headers(options?.headers).get('Authorization') === 'Bearer old'
    ? new Response(null, { status: 401 }) : Response.json({ ok: true }));
  const results = await Promise.all([api.request(me), api.request(me)]);
  expect(results).toEqual([{ ok: true }, { ok: true }]);
  expect(manager.signinSilent).toHaveBeenCalledOnce();
  const ids = get.mock.calls.map(([, init]) => {
    expect(init).toMatchObject({ credentials: 'omit', cache: 'no-store', redirect: 'error' });
    return new Headers(init?.headers).get('X-Correlation-Id');
  });
  expect(new Set(ids).size).toBe(2);
  expect(ids.slice(0, 2)).toEqual(ids.slice(2));
  for (const path of ['https://elsewhere.test/api/v1/me', '//elsewhere.test/api/v1/me', '/api/v1/../../admin']) {
    await expect(api.request(path)).rejects.toThrow('Core API path');
  }
  expect(get).toHaveBeenCalledTimes(4);
});

it('does not renew a revoked session or authenticate a pending request after logout', async () => {
  const { api, expired, manager } = setup();
  get.mockResolvedValueOnce(new Response(null, { status: 401, headers: {
    'WWW-Authenticate': 'Bearer error_description="This session is no longer valid"',
  } }));
  await expect(api.request(me)).rejects.toMatchObject({ status: 401 });
  expect(expired).toHaveBeenCalledOnce();
  expect(manager.signinSilent).not.toHaveBeenCalled();
  await expect(api.request(me)).rejects.toMatchObject({ name: 'AbortError' });
  expect(get).toHaveBeenCalledOnce();
});

it('suppresses late results after the session closes, even if the transport ignored cancellation', async () => {
  const { api, credentials } = setup();
  get.mockImplementationOnce(async () => {
    credentials.close();
    return Response.json({ private: true });
  });
  await expect(api.request(me)).rejects.toMatchObject({ name: 'AbortError' });
});

it('isolates cooldowns by account and Core scope, respecting Retry-After and correlation', async () => {
  vi.useFakeTimers();
  const { api } = setup();
  get.mockResolvedValueOnce(Response.json({ code: 'RATE_LIMITED', correlationId: 'body' }, {
    status: 429, headers: { 'Retry-After': '2', 'X-Correlation-Id': 'header' },
  })).mockImplementation(async () => Response.json({}));
  await expect(api.request(me)).rejects.toMatchObject({ status: 429, retryAfterSeconds: 2, correlationId: 'header' });
  await expect(api.request('/api/v1/learner/preferences')).rejects.toMatchObject({ status: 429 });
  expect(get).toHaveBeenCalledOnce();
  await setup().api.request(me);
  await api.request('/api/v1/lessons');
  await api.binary('/api/v1/lessons/1/audio');
  vi.advanceTimersByTime(2001);
  await api.request(me);
  expect(get).toHaveBeenCalledTimes(5);
});

it('keeps safe typed Problem Details, distinguishes conflicts and retries only transient reads', async () => {
  const { api } = setup();
  get.mockResolvedValueOnce(Response.json({ code: 'STALE_REVISION', currentRevision: 5, detail: 'private',
    errors: [{ field: 'answers[0].value', message: 'private' }] }, { status: 409 }));
  const error = await api.request(me, { method: 'PUT' }).catch(e => e);
  expect(error).toMatchObject({ status: 409, currentRevision: 5, code: 'STALE_REVISION', fields: ['answers[0].value'] });
  expect(JSON.stringify(error)).not.toContain('private');
  expect(retryRead(0, error)).toBe(false);
  expect(retryRead(0, new HttpError(403))).toBe(false);
  expect(retryRead(0, new HttpError(503))).toBe(true);
  expect(retryRead(0, new HttpError(503, 'BUSY', undefined, 3))).toBe(false);
  expect(retryRead(2, new HttpError(0, 'NETWORK'))).toBe(false);
});

it('keeps repeated filters, page zero and the response metadata', async () => {
  const { api } = setup();
  const page = { items: [], page: 0, size: 12, total: 0, hasMore: false, unreadCount: 0 };
  get.mockResolvedValueOnce(Response.json(page));
  expect(await api.page('/api/v1/notifications?q=a&q=b&page=2', 0, 12)).toEqual(page);
  expect(String(get.mock.calls[0][0])).toContain('?q=a&q=b&page=0&size=12');
  expect(() => api.page(me, -1, 5)).toThrow();
});

it('reuses FormData and an intent key across renewal, lets fetch supply multipart boundaries', async () => {
  const { api } = setup();
  get.mockResolvedValueOnce(new Response(null, { status: 401 })).mockResolvedValueOnce(new Response(null, { status: 204 }));
  const body = new FormData();
  body.append('file', new Blob(['image']));
  await api.upload('/api/v1/learner/profile/avatar', body, { idempotencyKey: 'same', method: 'PUT' });
  for (const [, init] of get.mock.calls) {
    expect(init?.body).toBe(body);
    expect(new Headers(init?.headers).get('Idempotency-Key')).toBe('same');
    expect(new Headers(init?.headers).has('Content-Type')).toBe(false);
  }
});

it('accepts an empty successful 202 response for asynchronous commands', async () => {
  const { api } = setup();
  get.mockResolvedValueOnce(new Response(null, { status: 202 }));
  await expect(api.request<void>('/api/v1/shadowing-attempts/id/cancel', { method: 'POST' })).resolves.toBeUndefined();
});

it('supports partial and conditional binary reads, including empty 304', async () => {
  const { api } = setup();
  get.mockResolvedValueOnce(new Response('part', { status: 206, headers: { 'Content-Range': 'bytes 0-3/8' } }))
    .mockResolvedValueOnce(new Response(null, { status: 304 }));
  const hit = await api.binary(me, { headers: { Range: 'bytes=0-3' } });
  expect(await hit.blob?.text()).toBe('part');
  expect(hit.headers.get('Content-Range')).toBe('bytes 0-3/8');
  expect((await api.binary(me)).blob).toBeNull();
});

it('authenticates stream requests and handles split Unicode, CRLF, comments, multiline data and cancellation', async () => {
  const { api } = setup();
  const cancel = vi.fn();
  const content = new TextEncoder().encode(':ping\r\nid: 4\r\nevent: lesson-progress\r\ndata: Việt\r\ndata: Nam\r\n\r\n');
  const stream = new ReadableStream({ start(controller) {
    for (const byte of content) controller.enqueue(Uint8Array.of(byte));
  }, cancel });
  get.mockResolvedValueOnce(new Response(stream, { headers: { 'Content-Type': 'text/event-stream;charset=UTF-8' } }));
  for await (const event of api.events('/api/v1/lessons/mine/id/stream')) {
    expect(event).toEqual({ event: 'lesson-progress', data: 'Việt\nNam', id: '4' });
    break;
  }
  expect(new Headers(get.mock.calls[0][1]?.headers).get('Authorization')).toBe('Bearer old');
  await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
});
