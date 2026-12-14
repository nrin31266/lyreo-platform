import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import type { ApiClient } from '@/api/client';
import { runRegisteredPurgeHandlers } from '@/api/purge-registry';
import type { PlaybackController } from '@/media/types';
import { flushPendingStudyTime, practiceWriter, readPracticeMinutes } from './practice-store';
import { localMidnight } from './study-window';
import { usePracticeActivity } from './use-practice-activity';
import { useTodayStudyMinutes } from './use-today-study-minutes';

let mockOwner: string | undefined;
let mockModal = false;
jest.mock('@/features/account/learner-gate', () => ({
  useOptionalLearnerGate: () => mockOwner && ({ status: 'ready', me: { id: mockOwner }, onboarded: true }),
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/components/ui/modal-overlay', () => ({ useModalOverlayActive: () => mockModal }));
jest.mock('expo-router', () => ({
  useFocusEffect: (fn: () => void) => jest.requireActual('react').useEffect(fn, [fn]),
}));
const initialAppState = AppState.currentState;
const listeners = new Map<string, Set<(state: AppStateStatus) => void>>();
const now = new Date(2026, 11, 10, 12).getTime();
const day = localMidnight(now);
function status(event: 'change' | 'blur' | 'focus', state: AppStateStatus = 'active') {
  AppState.currentState = state;
  listeners.get(event)?.forEach(callback => callback(state));
}

beforeEach(async () => {
  mockOwner = 'a';
  mockModal = false;
  jest.useFakeTimers({ now });
  AppState.currentState = 'active';
  await AsyncStorage.clear();
  jest.clearAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((event, fn) => {
    const set = listeners.get(event) ?? new Set();
    listeners.set(event, set);
    set.add(fn);
    return { remove: () => set.delete(fn) };
  });
});

afterEach(() => {
  listeners.clear();
  AppState.currentState = initialAppState;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('does not bridge Android blur, background / lock, modal or another learner, even with short gaps', async () => {
  const hook = await renderHook(() => usePracticeActivity('quiz'));
  const answer = () => { jest.advanceTimersByTime(20_000); hook.result.current(); };
  answer();
  status('blur'); answer();
  status('focus'); answer();
  status('change', 'background'); answer();
  status('change', 'active'); answer();
  mockModal = true; await hook.rerender({}); answer();
  mockModal = false; await hook.rerender({}); answer();
  mockOwner = 'b'; await hook.rerender({}); answer();
  expect(await readPracticeMinutes('a', day)).toBeNull();
  expect(await readPracticeMinutes('b', day)).toBeNull();
  answer(); answer(); answer();
  await hook.unmount();
  expect(await readPracticeMinutes('b', day)).toBe(1);
  expect(await readPracticeMinutes('a', day)).toBeNull();
  expect([...listeners.values()].every(set => !set.size)).toBe(true);
});

it('counts progressing playback but not paused, advertising, loading or hidden intervals', async () => {
  let playing = true, advertising = false, loading = false;
  let onPosition: ((value: number) => void) | undefined;
  const subscribePosition = (callback: (ms: number) => void) => {
    onPosition = callback;
    return () => { onPosition = undefined; };
  };
  const hook = await renderHook(() => usePracticeActivity('watch', {
    isPlaying: playing, isLoading: loading, isAdPlaying: advertising, subscribePosition,
  } as PlaybackController));
  const tick = (position: number) => { jest.advanceTimersByTime(1000); onPosition?.(position); };
  tick(0); tick(1000); tick(2000);
  advertising = true; await hook.rerender({}); tick(3000); tick(4000);
  advertising = false; loading = true; await hook.rerender({}); tick(5000); tick(6000);
  playing = false; loading = false; await hook.rerender({}); tick(7000); tick(8000);
  playing = true; await hook.rerender({}); status('blur'); tick(9000); tick(10000);
  await hook.unmount();
  expect(await readPracticeMinutes('a', day)).toBe(0);
  expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
  expect(AsyncStorage.setItem).toHaveBeenCalledWith(expect.any(String), JSON.stringify({ day, ms: 2000 }));
});

it('keeps the Android drawer pause across a new practice scope while the screen is still blurred', async () => {
  let scope: string | undefined = 'first';
  let onPosition: ((ms: number) => void) | undefined;
  const subscribePosition = (callback: (ms: number) => void) => {
    onPosition = callback;
    return () => { onPosition = undefined; };
  };
  const hook = await renderHook(() => usePracticeActivity(scope, { isPlaying: true, subscribePosition } as PlaybackController));
  status('blur');
  scope = undefined;
  await hook.rerender({});
  scope = 'second';
  await hook.rerender({});
  const tick = (position: number) => { jest.advanceTimersByTime(1000); onPosition?.(position); };
  tick(0); tick(1000); tick(2000);
  status('focus');
  tick(3000); tick(4000);
  await hook.unmount();
  expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
  expect(AsyncStorage.setItem).toHaveBeenCalledWith(expect.any(String), JSON.stringify({ day, ms: 1000 }));
});

it('reads serialized batches, resets at local midnight, and does not leak a stale reply across accounts', async () => {
  const home = await renderHook(useTodayStudyMinutes);
  expect(home.result.current).toBeNull();
  await act(async () => {
    practiceWriter('a')({ day, ms: 29_000 });
    practiceWriter('a')({ day, ms: 32_000 });
    await readPracticeMinutes('a', day);
  });
  await waitFor(() => expect(home.result.current).toBe(1));
  mockOwner = 'b'; await home.rerender({});
  expect(home.result.current).toBeNull();
  mockOwner = 'a'; await home.rerender({});
  await waitFor(() => expect(home.result.current).toBe(1));
  await act(async () => { jest.advanceTimersByTime(localMidnight(now, 1) - now + 100); });
  await waitFor(() => expect(home.result.current).toBeNull());
  await home.unmount();
});

it('purge defeats late writes; broken or unavailable storage never reports a made-up zero', async () => {
  const previous = practiceWriter('a');
  previous({ day, ms: 61_000 });
  await AsyncStorage.setItem('other-feature', 'ok');
  await runRegisteredPurgeHandlers();
  previous({ day, ms: 61_000 });
  expect(await readPracticeMinutes('a', day)).toBeNull();
  expect(await AsyncStorage.getAllKeys()).toEqual(['other-feature']);
  jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce('{');
  expect(await readPracticeMinutes('a', day)).toBeNull();
  jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('unavailable'));
  expect(await readPracticeMinutes('a', day)).toBeNull();
});

it('flushes accumulated study seconds to analytics with stable idempotency across retries', async () => {
  const calls: { path: string; body: unknown; key?: string }[] = [];
  let failOnce = true;
  const client = {
    request: jest.fn(async (path: string, init?: { body?: string; idempotencyKey?: string }) => {
      calls.push({ path, body: JSON.parse(String(init?.body)), key: init?.idempotencyKey });
      if (failOnce) {
        failOnce = false;
        throw new Error('offline');
      }
      return { activityDate: '2026-12-14', todayStudySeconds: 20 };
    }),
  } as unknown as ApiClient;
  const write = practiceWriter('sync-user', client);
  write({ day, ms: 20_000 });
  await readPracticeMinutes('sync-user', day);
  write({ day, ms: 7_000 });
  await flushPendingStudyTime(client, 'sync-user', true);
  expect(calls).toHaveLength(3);
  expect(calls[0].path).toBe('/api/v1/analytics/study-time');
  expect(calls[0].body).toEqual({ deltaSeconds: 20 });
  expect(calls[1].key).toBe(calls[0].key);
  await flushPendingStudyTime(client, 'sync-user', true);
  expect(calls[1].body).toEqual(calls[0].body);
  expect(calls[2].body).toEqual({ deltaSeconds: 7 });
  expect(calls[2].key).not.toBe(calls[0].key);
  expect(calls).toHaveLength(3);
});
