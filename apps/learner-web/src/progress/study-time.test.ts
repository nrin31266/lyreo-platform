import '@testing-library/jest-dom/vitest';
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isStudyRoute, useStudyTimeTracker } from './study-time';

const request = vi.fn().mockResolvedValue({ activityDate: '2026-12-21', todayStudySeconds: 12 });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-21T10:00:00Z'));
  request.mockClear();
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

it('counts only actual learning routes', () => {
  expect(isStudyRoute('/lessons/abc/activities/def')).toBe(true);
  expect(isStudyRoute('/vocabulary')).toBe(true);
  expect(isStudyRoute('/vocabulary/practice')).toBe(true);
  expect(isStudyRoute('/grammar')).toBe(true);
  expect(isStudyRoute('/toeic/test')).toBe(true);
  expect(isStudyRoute('/lessons/create')).toBe(false);
  expect(isStudyRoute('/vocabulary/collections')).toBe(false);
  expect(isStudyRoute('/dictionary')).toBe(false);
});

it('flushes foreground seconds with an idempotency key when the route closes', async () => {
  const api = { request } as never;
  const hook = renderHook(() => useStudyTimeTracker(api, 'learner-a', true));
  vi.advanceTimersByTime(12_000);
  hook.unmount();
  await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(request).toHaveBeenCalledWith('/api/v1/analytics/study-time', expect.objectContaining({
    method: 'POST',
    idempotencyKey: expect.any(String),
    body: JSON.stringify({ deltaSeconds: 12 }),
  }));
});
