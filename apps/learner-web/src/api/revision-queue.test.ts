import { afterEach, expect, it, vi } from 'vitest';
import { HttpError } from './client';
import { createRevisionQueue } from './revision-queue';

afterEach(() => vi.restoreAllMocks());

it('serializes rapid edits and resolves every waiter with the newest full snapshot', async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const writes: number[] = [];
  const queue = createRevisionQueue<number, number>({
    signal: new AbortController().signal,
    send: async value => {
      writes.push(value);
      await gate;
      return value;
    },
  });
  const first = queue.enqueue(15);
  await Promise.resolve();
  const second = queue.enqueue(20);
  const third = queue.enqueue(30);
  expect(writes).toEqual([15]);
  release();
  expect(await Promise.all([first, second, third])).toEqual([30, 30, 30]);
  expect(writes).toEqual([15, 30]);
});

it('replays a lost receipt with immutable input and key before advancing the next draft', async () => {
  const sends: { answer: string; revision: number; key: string }[] = [];
  const receipts = new Map<string, { revision: number }>();
  const queue = createRevisionQueue<{ answer: string }>({
    signal: new AbortController().signal,
    initialRevision: 3,
    send: async ({ answer }, { revision, idempotencyKey: key }) => {
      sends.push({ answer, revision, key });
      const replay = receipts.get(key);
      if (replay) return replay;
      const result = { revision: revision + 1 };
      receipts.set(key, result);
      if (answer === 'A') throw new HttpError(0, 'NETWORK');
      return result;
    },
  });
  const draft = { answer: 'A' };
  const save = queue.enqueue(draft);
  expect(queue.enqueue({ answer: 'A' })).toBe(save);
  draft.answer = 'B';
  expect(queue.enqueue(draft)).toBe(save);
  await expect(save).rejects.toMatchObject({ code: 'NETWORK' });
  expect(queue.canRetry()).toBe(true);
  const retry = queue.retry();
  expect(queue.retry()).toBe(retry);
  expect(await retry).toEqual({ revision: 5 });
  expect(sends).toHaveLength(3);
  expect(sends[0]).toMatchObject({ answer: 'A', revision: 3 });
  expect(sends[1]).toEqual(sends[0]);
  expect(sends[2]).toMatchObject({ answer: 'B', revision: 4 });
  expect(sends[2].key).not.toBe(sends[0].key);
  expect(receipts.size).toBe(2);
  expect(queue.canRetry()).toBe(false);
});

it('a new absolute preference replaces a previously failed PUT', async () => {
  const writes: number[] = [];
  const queue = createRevisionQueue<number, number>({
    signal: new AbortController().signal,
    send: async value => {
      writes.push(value);
      if (value === 10) throw new HttpError(0, 'OFFLINE');
      return value;
    },
  });
  await expect(queue.enqueue(10)).rejects.toMatchObject({ code: 'OFFLINE' });
  expect(await queue.enqueue(30)).toBe(30);
  expect(writes).toEqual([10, 30]);
});

it('preserves distinct conflict codes and blocks replay until state is reloaded', async () => {
  for (const code of ['STALE_REVISION', 'STATE_CONFLICT', 'SESSION_EXPIRED', 'IDEMPOTENCY_CONFLICT']) {
    const error = new HttpError(409, code);
    const send = vi.fn().mockRejectedValue(error);
    const queue = createRevisionQueue<string>({ signal: new AbortController().signal, initialRevision: 3, send });
    const save = queue.enqueue('A');
    expect(queue.enqueue('B')).toBe(save);
    await expect(save).rejects.toBe(error);
    await expect(queue.retry()).rejects.toBe(error);
    await expect(queue.enqueue('C')).rejects.toBe(error);
    expect(queue.canRetry()).toBe(false);
    expect(send).toHaveBeenCalledTimes(1);
  }
});

it('does not replay denied requests or silently send pending edits after a 403', async () => {
  const send = vi.fn().mockRejectedValue(new HttpError(403, 'ACCESS_DENIED'));
  const queue = createRevisionQueue<string>({ signal: new AbortController().signal, send });
  const save = queue.enqueue('A');
  expect(queue.enqueue('B')).toBe(save);
  await expect(save).rejects.toMatchObject({ status: 403 });
  expect(queue.canRetry()).toBe(false);
  await expect(queue.retry()).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
});

it('honors Retry-After across both repeated clicks and newer edits', async () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
  const cached = new HttpError(429, 'RATE_LIMITED', 'support-id', 3);
  now.mockReturnValue(2500);
  const send = vi.fn()
    .mockRejectedValueOnce(cached)
    .mockResolvedValue('B');
  const queue = createRevisionQueue<string, string>({ signal: new AbortController().signal, send });
  await expect(queue.enqueue('A')).rejects.toMatchObject({ status: 429 });
  now.mockReturnValue(3200);
  await expect(queue.retry()).rejects.toBe(cached);
  await expect(queue.enqueue('B')).rejects.toMatchObject({ status: 429 });
  expect(send).toHaveBeenCalledTimes(1);
  now.mockReturnValue(4000);
  expect(await queue.retry()).toBe('B');
  expect(send.mock.calls[1][0]).toBe('B');
});

it('logout immediately rejects pending writes and drops a late response even when send ignores abort', async () => {
  const lifetime = new AbortController();
  let release!: (result: { revision: number }) => void;
  const send = vi.fn(() => new Promise<{ revision: number }>(resolve => { release = resolve; }));
  const queue = createRevisionQueue<string>({ signal: lifetime.signal, initialRevision: 1, send });
  const save = queue.enqueue('A');
  await Promise.resolve();
  expect(queue.enqueue('B')).toBe(save);
  lifetime.abort();
  await expect(save).rejects.toMatchObject({ name: 'AbortError' });
  release({ revision: 2 });
  await expect(queue.retry()).rejects.toMatchObject({ name: 'AbortError' });
  await expect(queue.enqueue('C')).rejects.toMatchObject({ name: 'AbortError' });
  expect(send).toHaveBeenCalledTimes(1);
  expect(queue.canRetry()).toBe(false);
});

it('cancel before dispatch never calls the sender', async () => {
  const send = vi.fn();
  const queue = createRevisionQueue<string>({ signal: new AbortController().signal, send });
  const save = queue.enqueue('A');
  queue.cancel();
  await expect(save).rejects.toMatchObject({ name: 'AbortError' });
  expect(send).not.toHaveBeenCalled();
});

it('keeps a newer absolute snapshot queued when the first response is lost', async () => {
  const send = vi.fn()
    .mockRejectedValueOnce(new HttpError(0, 'TIMEOUT'))
    .mockResolvedValue('latest');
  const queue = createRevisionQueue<string, string>({ signal: new AbortController().signal, send });
  const first = queue.enqueue('first');
  expect(queue.enqueue('latest')).toBe(first);
  await expect(first).rejects.toMatchObject({ code: 'TIMEOUT' });
  expect(await queue.retry()).toBe('latest');
  expect(send.mock.calls.map(([draft]) => draft)).toEqual(['first', 'latest']);
});

it('rejects a regressing server revision before dispatching a newer edit', async () => {
  const send = vi.fn().mockResolvedValue({ revision: 6 });
  const queue = createRevisionQueue<string>({ signal: new AbortController().signal, initialRevision: 7, send });
  const first = queue.enqueue('A');
  expect(queue.enqueue('B')).toBe(first);
  await expect(first).rejects.toThrow('Invalid saved revision');
  expect(send).toHaveBeenCalledTimes(1);
  expect(queue.canRetry()).toBe(false);
});
