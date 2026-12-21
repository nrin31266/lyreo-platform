// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { checkConnection } from './connection';
import { coreOrigin } from './env';

afterEach(() => { vi.unstubAllGlobals(); });

it('accepts a bare HTTP or HTTPS origin for the local proxy', () => {
  expect(coreOrigin({})).toBe('http://localhost:8080');
  expect(coreOrigin({ VITE_CORE_ORIGIN: 'https://api.example.org/' })).toBe('https://api.example.org');
});

it.each(['', '//evil.org', 'file:///etc', 'http://u:p@example.org', 'http://x/?key=y', 'https://a/api'])(
  'rejects invalid proxy configuration %s', value => {
    expect(() => coreOrigin({ VITE_CORE_ORIGIN: value })).toThrow('VITE_CORE_ORIGIN');
  },
);

it.each([
  new Response('<html>fallback</html>'),
  Response.json({ status: 'UP' }, { status: 503 }),
  Response.json({ status: 'DOWN' }),
  Response.json({}),
])('does not accept HTML, errors or degraded service as healthy', async response => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
  await expect(checkConnection(new AbortController().signal)).rejects.toThrow('Service unavailable');
});

it('cancels pending checks when leaving the screen', async () => {
  vi.stubGlobal('fetch', (_: string, { signal }: RequestInit) =>
    new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason))));
  const controller = new AbortController();
  const check = checkConnection(controller.signal);
  controller.abort();
  await expect(check).rejects.toMatchObject({ name: 'AbortError' });
});
