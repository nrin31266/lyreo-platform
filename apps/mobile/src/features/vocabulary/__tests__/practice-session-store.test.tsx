import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ApiClient } from '@/api/client';
import { runRegisteredPurgeHandlers } from '@/api/purge-registry';
import { getPracticeCoordinator } from '../practice-session-store';
import { practiceIds as ids, practiceSession, practiceStart, practiceFeedback } from './practice-fixtures';

const mockValues = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key: string) => mockValues.get(key) ?? null),
  setItem: jest.fn(async (key: string, value: string) => { mockValues.set(key, value); }),
  getAllKeys: jest.fn(async () => [...mockValues.keys()]),
  multiRemove: jest.fn(async (keys: string[]) => { keys.forEach(key => mockValues.delete(key)); }),
}));
jest.mock('@/api/client', () => ({ generateIdempotencyKey: () => '70000000-0000-4000-8000-000000000007' }));
const session = () => {
  const value = practiceSession();
  value.expiresAt = new Date(Date.now() + 3600000).toISOString();
  return value;
};
beforeEach(async () => { await runRegisteredPurgeHandlers(); mockValues.clear(); jest.clearAllMocks(); });

it('isolates learner/backend journals, stores a pointer only after confirmation and purges only its own keys', async () => {
  const request = jest.fn().mockImplementation(async () => session());
  const client = { request } as ApiClient;
  const c = getPracticeCoordinator(ids.learner, 'http://local/', client);
  expect(getPracticeCoordinator(ids.learner, 'http://local', client)).toBe(c);
  await c.start(practiceStart);
  const value = [...mockValues.values()][0];
  expect(value).not.toMatch(/token|authorization|password|correctAnswer|meaning|prompt|questions/i);
  expect(JSON.parse(value).sessionId).toBe(ids.session);
  expect(JSON.parse(value).pending).toBeNull();
  expect(await getPracticeCoordinator(ids.other, 'http://local', client).restore()).toBeNull();
  expect(await getPracticeCoordinator(ids.learner, 'http://other', client).restore()).toBeNull();
  mockValues.set('another-feature', 'keep');
  await runRegisteredPurgeHandlers();
  expect([...mockValues]).toEqual([['another-feature', 'keep']]);
  await expect(c.restore()).rejects.toThrow();
});
it('logout during POST aborts the request and prevents late response/pointer resurrection', async () => {
  let finish!: (value: ReturnType<typeof session>) => void, signal: AbortSignal | undefined;
  const request = jest.fn((_path, init) => { signal = init.signal; return new Promise(resolve => { finish = resolve; }); });
  const client = { request } as ApiClient;
  const c = getPracticeCoordinator(ids.learner, 'http://local', client);
  const operation = c.start(practiceStart);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(mockValues.size).toBe(1);
  await runRegisteredPurgeHandlers();
  expect(signal?.aborted).toBe(true);
  finish(session()); await expect(operation).rejects.toThrow();
  expect(mockValues.size).toBe(0); expect(c.current()).toBeNull();
});
it('serialized storage cannot recreate a journal after purge races with an in-flight disk write', async () => {
  let finish!: () => void;
  jest.mocked(AsyncStorage.setItem).mockImplementationOnce((key, value) => new Promise<void>(resolve => {
    finish = () => { mockValues.set(key, value); resolve(); };
  }));
  const request = jest.fn().mockResolvedValue(session()), client = { request } as ApiClient;
  const operation = getPracticeCoordinator(ids.learner, 'http://local', client).start(practiceStart);
  await new Promise(resolve => setTimeout(resolve, 0));
  const purge = runRegisteredPurgeHandlers();
  await Promise.resolve(); finish();
  await expect(operation).rejects.toThrow(); await purge;
  expect(mockValues.size).toBe(0); expect(request).not.toHaveBeenCalled();
});
it('corrupt/mismatched disk data and read failure fail closed without erasing or replaying an intent', async () => {
  const request = jest.fn().mockRejectedValue(new Error('offline')), client = { request } as ApiClient;
  const c = getPracticeCoordinator(ids.learner, 'http://local', client);
  await expect(c.start(practiceStart)).rejects.toThrow();
  const key = [...mockValues.keys()][0]; mockValues.set(key, '{broken'); request.mockClear();
  await expect(c.restore()).rejects.toThrow('INVALID_PENDING_STORE');
  await expect(c.start(practiceStart)).rejects.toThrow();
  expect(request).not.toHaveBeenCalled(); expect(mockValues.get(key)).toBe('{broken');
  jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('disk unavailable'));
  await expect(c.restore()).rejects.toThrow('disk unavailable');
});
it('loads checked feedback from GET after a runtime is recreated without persisting answer keys', async () => {
  const value = session();
  const request = jest.fn().mockResolvedValue(value), client = { request } as ApiClient;
  const c = getPracticeCoordinator(ids.learner, 'http://local', client);
  await c.start(practiceStart); c.suspend();
  expect(c.current()).toBeNull();
  value.questions[0].checked = true;
  value.answers[ids.question] = 'apple';
  value.checkedFeedback = [practiceFeedback()];
  const restored = await c.restore();
  expect(restored?.session?.id).toBe(ids.session);
  expect(restored?.session?.checkedFeedback[0].correctAnswer).toBe('apple');
  expect(JSON.stringify([...mockValues.values()])).not.toMatch(/correctAnswer/);
});

it('rebinds the cached coordinator to the live auth client after provider recreation', async () => {
  const oldRequest = jest.fn().mockResolvedValue(session());
  const c = getPracticeCoordinator(ids.learner, 'http://local', { request: oldRequest } as ApiClient);
  await c.start(practiceStart);
  const liveRequest = jest.fn().mockResolvedValue(session());
  expect(getPracticeCoordinator(ids.learner, 'http://local', { request: liveRequest } as ApiClient)).toBe(c);
  oldRequest.mockRejectedValue(new Error('old auth provider ended'));
  c.suspend(); await expect(c.restore()).resolves.toBeTruthy();
  expect(liveRequest).toHaveBeenCalledTimes(1);
});
