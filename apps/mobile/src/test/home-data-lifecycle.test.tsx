import { PortalHost } from '@rn-primitives/portal';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { DailyWord, HomeInbox, useHomeDay } from '@/features/home/home-highlights';
import { nextMission, dailyUnit, DAY_MS } from '@/features/home/home-model';
import { HomeScreen } from '@/features/home/home-screen';
import { HomeLevel, TodayMinutes } from '@/features/home/home-today';
import { useTodayStudyMinutes } from '@/features/study-time/use-today-study-minutes';
import { availability, pack as samplePack, unit as sampleUnit } from '@/features/vocabulary/__tests__/study-fixtures';
import { invalidateDueReviewProgress } from '@/features/vocabulary/collections-queries';
import { invalidateFlashcardProgress } from '@/features/vocabulary/flashcard-invalidation';
import { APP_ROUTES } from '@/navigation/routes';

let mockFocused = true;
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useIsFocused: () => mockFocused,
  Link: ({ children }: { children: React.ReactNode }) => children,
  useFocusEffect: jest.fn(),
  useRouter: () => ({ push: mockPush, navigate: jest.fn() }),
}));
jest.mock('expo-image', () => ({ Image: 'ExpoImageFixture' }));
jest.mock('@/features/study-time/use-today-study-minutes', () => ({ useTodayStudyMinutes: jest.fn(() => null) }));
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/features/account/learner-gate', () => ({ useOptionalLearnerGate: () => undefined }));
jest.mock('@/features/entitlement/upgrade-prompt-sheet', () => ({ UpgradePromptSheet: () => null }));
jest.mock('@/providers/AppThemeProvider', () => {
  const theme = { mode: 'light', colors: require('@/theme').getSemanticTheme('light') };
  return { useAppTheme: () => theme, useOptionalAppTheme: () => theme };
});
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) => {
      if (key === 'home.reviewCount') return `${key}: ${values?.value}`;
      if (['home.dailyGoal', 'home.timeSpent'].includes(key)) return `${key}: ${values?.minutes}`;
      if (key === 'home.unread') return `${key}: ${values?.count}`;
      if (key === 'home.levelEarned') return `${values?.earned}/${values?.required} XP`;
      if (key === 'home.levelRemaining') return `${values?.remaining} to level ${values?.nextLevel}`;
      return key;
    },
    i18n: { resolvedLanguage: 'vi' },
  }),
}));

const free = { tier: 'FREE', entitlements: [] };
const next = {
  hasNext: true, pathId: 'path-1', pathName: 'Travel', sectionTitle: 'At the airport',
  itemId: 'item-1', contentType: 'LESSON', contentTitle: 'Checking in',
  coverUrl: null, completedRequiredItems: 0, totalRequiredItems: 2,
};

async function renderContinuation(continuation: () => Promise<unknown>, pathDetail?: unknown) {
  mockPush.mockClear();
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity } } });
  const request = jest.fn().mockImplementation(async (path: string) => {
    const url = path.split('?')[0];
    if (url.endsWith('/gamification/missions')) return [{ missionId: 'm', recurrence: 'ONE_TIME', title: 'Claim me',
      completed: true, claimed: false, progress: 1, target: 1, periodEndsAt: null }];
    if (url.endsWith('/gamification/summary')) return { level: 7, currentStreak: 2, diamondBalance: 3 };
    if (url.endsWith('/entitlements')) return free;
    if (url.endsWith('/analytics/overview')) return { hasHistory: true };
    if (url.endsWith('/curriculum/continue')) return continuation();
    if (pathDetail && url.endsWith('/curriculum/paths/path-1')) return pathDetail;
    if (url.endsWith('/notifications')) return { unreadCount: 0 };
    if (url.endsWith('/vocabulary/due')) return { total: 1 };
    if (url.endsWith('/vocabulary/packs')) return [];
    throw new Error('Unexpected path: ' + path);
  });
  jest.mocked(useApiClient).mockReturnValue({ request });
  const view = await render(<QueryClientProvider client={cache}>
    <SafeAreaProvider initialMetrics={{
      frame: { x: 0, y: 0, width: 320, height: 640 }, insets: { top: 24, left: 0, right: 0, bottom: 18 },
    }}>
      <HomeScreen />
      <PortalHost />
    </SafeAreaProvider>
  </QueryClientProvider>);
  return { cache, view };
}

it('refreshes a reordered suggestion without launching the old item or showing its error on the new one', async () => {
  const continuation = jest.fn().mockResolvedValueOnce(next)
    .mockResolvedValueOnce({ ...next, itemId: 'item-2', contentTitle: 'Boarding' });
  const { cache, view } = await renderContinuation(continuation, {
    id: next.pathId, locked: false, enrollmentStatus: 'ACTIVE',
    sections: [{ title: next.sectionTitle, items: ['item-2', 'item-1'].map(id => ({
      id, required: true, progressStatus: 'UNLOCKED', contentType: 'LESSON', contentReferenceId: id, config: {},
    })) }],
  });
  try {
    expect(await view.findByText('Checking in')).toBeTruthy();
    await fireEvent.press(view.getByRole('button', { name: 'home.continueTitle' }));
    expect(await view.findByText('Boarding')).toBeTruthy();
    expect(view.queryByText('curriculum.launchFailed')).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
    expect(continuation).toHaveBeenCalledTimes(2);
  } finally {
    await view.unmount();
    cache.clear();
  }
});

it('keeps paths reachable on failure, marks a stale continuation and recovers without losing the card', async () => {
  let rejectFirstLoad!: (error: Error) => void;
  const continuation = jest.fn()
    .mockImplementationOnce(() => new Promise((_, reject) => { rejectFirstLoad = reject; }))
    .mockResolvedValueOnce(next)
    .mockRejectedValueOnce(new Error('Refresh failed'))
    .mockResolvedValueOnce({ ...next, itemId: 'item-2', contentTitle: 'Boarding' });
  const { cache, view } = await renderContinuation(continuation);
  try {
    await fireEvent.press(view.getByRole('button', { name: 'curriculum.title' }));
    expect(mockPush).toHaveBeenCalledWith(APP_ROUTES.curriculum);
    await act(async () => { rejectFirstLoad(new Error('First load failed')); });
    expect(await view.findByText('home.continueUnavailable')).toBeTruthy();
    expect(view.getByRole('link', { name: 'home.explorePaths' })).toBeTruthy();
    expect(view.queryByText('home.starterTitle')).toBeNull();
    await fireEvent.press(view.getByRole('button', { name: 'common:actions.retry' }));
    expect(await view.findByText('Checking in')).toBeTruthy();
    await act(async () => {
      onlineManager.setOnline(false);
      await cache.invalidateQueries({ queryKey: queryKeys.curriculum.continueLearning() });
    });
    expect(await view.findByText('home.continuePaused')).toBeTruthy();
    expect(view.getByRole('button', { name: 'home.continueTitle' }).props.accessibilityState.disabled).toBe(true);
    expect(continuation).toHaveBeenCalledTimes(2);
    await act(async () => { onlineManager.setOnline(true); });
    expect(await view.findByText('home.continueStale')).toBeTruthy();
    expect(view.getByText('Checking in')).toBeTruthy();
    expect(view.getByRole('button', { name: 'curriculum.title' })).toBeTruthy();
    await fireEvent.press(view.getByRole('button', { name: 'common:actions.retry' }));
    expect(await view.findByText('Boarding')).toBeTruthy();
    expect(view.queryByText('home.continueStale')).toBeNull();
    expect(continuation).toHaveBeenCalledTimes(4);
  } finally {
    await view.unmount();
    cache.clear();
    onlineManager.setOnline(true);
  }
});

it('coalesces hidden Home invalidations and shows the new level and due count on return', async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity } } });
  const packId = samplePack.id;
  const unit = sampleUnit();
  const calls: string[] = [];
  let level = 7;
  const request = jest.fn().mockImplementation(async (path: string) => {
    const url = path.split('?')[0];
    calls.push(url);
    if (url.endsWith('/gamification/missions')) return [];
    if (url.endsWith('/gamification/summary')) return { level, currentStreak: 2, diamondBalance: 3 };
    if (url.endsWith('/entitlements')) return free;
    if (url.endsWith('/analytics/overview')) return { hasHistory: false };
    if (url.endsWith('/curriculum/continue')) return { hasNext: false };
    if (url.endsWith('/notifications')) return { unreadCount: 0 };
    if (url.endsWith('/vocabulary/due')) return { total: 10 - level };
    if (url.endsWith('/vocabulary/packs')) return [samplePack];
    if (url.endsWith(`/vocabulary/packs/${packId}`)) return { pack: samplePack, units: [unit], modeAvailability: availability };
    if (url.endsWith(`/vocabulary/units/${unit.id}`)) return unit;
    throw new Error('Unexpected path: ' + path);
  });
  jest.mocked(useApiClient).mockReturnValue({ request });
  const screen = () => <QueryClientProvider client={cache}>
    <SafeAreaProvider initialMetrics={{
      frame: { x: 0, y: 0, width: 360, height: 720 }, insets: { top: 24, left: 0, right: 0, bottom: 18 },
    }}>
      <HomeScreen />
    </SafeAreaProvider>
  </QueryClientProvider>;
  mockFocused = true;
  const view = await render(screen());
  try {
    expect(await view.findByText('7')).toBeTruthy();
    expect(await view.findByText('home.reviewCount: 3')).toBeTruthy();
    expect(await view.findByText('apple')).toBeTruthy();
    expect(await view.findByText('home.weekEmpty')).toBeTruthy();
    calls.length = 0;
    mockFocused = false;
    await view.rerender(screen());
    mockFocused = true;
    await view.rerender(screen());
    expect(view.getByText('apple')).toBeTruthy();
    expect(calls).toEqual([]);
    mockFocused = false;
    await view.rerender(screen());
    level = 9;
    calls.length = 0;
    await act(async () => {
      for (let i = 0; i < 3; i++) {
        await invalidateFlashcardProgress(cache, packId, unit.id);
        await invalidateDueReviewProgress(cache);
      }
      await cache.invalidateQueries({ queryKey: queryKeys.curriculum.all() });
    });
    expect(calls).toEqual([]);
    expect(cache.getQueryState(queryKeys.analytics.overview())?.isInvalidated).toBe(true);
    mockFocused = true;
    await view.rerender(screen());
    expect(await view.findByText('9')).toBeTruthy();
    expect(await view.findByText('home.reviewCount: 1')).toBeTruthy();
    expect(calls.sort()).toEqual([
      '/api/v1/analytics/overview', '/api/v1/curriculum/continue', '/api/v1/entitlements',
      '/api/v1/gamification/missions', '/api/v1/gamification/summary', '/api/v1/vocabulary/due',
      '/api/v1/vocabulary/packs', `/api/v1/vocabulary/packs/${packId}`, `/api/v1/vocabulary/units/${unit.id}`,
    ]);
  } finally {
    mockFocused = true;
    await view.unmount();
    cache.clear();
  }
});

it('surfaces a due review and links a real claimable mission without auto-claiming or starting a lesson', async () => {
  const { cache, view } = await renderContinuation(async () => ({ hasNext: false }));
  try {
    expect(await view.findByText('home.reviewCount: 1')).toBeTruthy();
    expect(await view.findByText('rewards.ready')).toBeTruthy();
    expect(view.getByText('Claim me')).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
    await fireEvent.press(view.getByText('Claim me'));
    await fireEvent.press(await view.findByRole('button', { name: 'home.seeRewards' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: APP_ROUTES.progress, params: { view: 'rewards' } });
    await fireEvent.press(view.getByText('vocabularyHub.dueReminderCta'));
    expect(mockPush).toHaveBeenLastCalledWith(expect.objectContaining({ pathname: APP_ROUTES.vocabulary.due }));
    await fireEvent.press(view.getByRole('link', { name: 'home.explorePaths' }));
    expect(mockPush).toHaveBeenLastCalledWith(APP_ROUTES.curriculum);
  } finally { await view.unmount(); cache.clear(); }
});

it('reveals a real meaning only on demand, opens the exact entry and never writes a review', async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: 30_000 } } });
  cache.setQueryData(queryKeys.entitlements.all(), free);
  const fixture = { id: 'u', packId: 'p', accessMode: 'PUBLIC', requiredFeatureKey: null, entries: [
    { id: 'skip', term: 'draft', content: { needsReview: true, senses: [{ meaningVi: 'draft' }] } },
    { id: 'word', term: 'itinerary', content: { senses: [{ meaningVi: 'lịch trình', definitionEn: 'route' }], examples: ['Check your itinerary.'] } },
  ] };
  const request = jest.fn().mockResolvedValue(fixture);
  jest.mocked(useApiClient).mockReturnValue({ request });
  const pack = { pack: { ...samplePack, id: 'p' }, units: [{ ...sampleUnit(), id: 'u', entryCount: 2 }], modeAvailability: availability, attribution: null };
  const screen = (day: number) => <QueryClientProvider client={cache}><DailyWord pack={pack} day={day} /></QueryClientProvider>;
  const view = await render(screen(1));
  try {
    expect(await view.findByText('itinerary')).toBeTruthy();
    expect(view.queryByText('lịch trình')).toBeNull();
    await fireEvent.press(view.getByText('home.reveal'));
    expect(view.getByText('lịch trình')).toBeTruthy();
    expect(view.getByText('Check your itinerary.')).toBeTruthy();
    await fireEvent.press(view.getByText('home.openWord'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: APP_ROUTES.vocabulary.entry, params: { unitId: 'u', entryId: 'word' } });
    await view.rerender(screen(2));
    expect(view.queryByText('lịch trình')).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe('/api/v1/vocabulary/units/u');
    expect(request.mock.calls[0][1].method).toBeUndefined();
  } finally { await view.unmount(); cache.clear(); }
});

it('does not reveal cached word data once access to the protected unit has been denied', async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: 30_000 } } });
  cache.setQueryData(queryKeys.entitlements.all(), free);
  const unit = { id: 'u', packId: 'p', accessMode: 'FEATURE', requiredFeatureKey: 'vocabulary.plus-packs',
    entries: [{ id: 'w', term: 'private sample', content: { senses: [{ meaningVi: 'sample' }] } }] };
  cache.setQueryData(queryKeys.vocabulary.unit('u'), unit);
  const request = jest.fn().mockResolvedValue(unit);
  jest.mocked(useApiClient).mockReturnValue({ request });
  const pack = { pack: { ...samplePack, id: 'p', accessMode: 'FEATURE' as const, requiredFeatureKey: unit.requiredFeatureKey },
    units: [{ ...sampleUnit(), id: 'u' }], modeAvailability: availability, attribution: null };
  const view = await render(<QueryClientProvider client={cache}><DailyWord pack={pack} day={1} /></QueryClientProvider>);
  try {
    expect(view.queryByText('private sample')).toBeNull();
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(cache.isFetching()).toBe(0));
    expect(view.queryByText('private sample')).toBeNull();
    expect(view.queryByText('home.reveal')).toBeNull();
  } finally { await view.unmount(); cache.clear(); }
});

it('does not reuse a public unit while revalidating a pack that now requires access', async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: 30_000 } } });
  const unit = sampleUnit();
  cache.setQueryData(queryKeys.entitlements.all(), free);
  cache.setQueryData(queryKeys.vocabulary.unit(unit.id), unit);
  const request = jest.fn().mockResolvedValue(unit); // stale unit response still claims public
  jest.mocked(useApiClient).mockReturnValue({ request });
  const pack = { pack: { ...samplePack, accessMode: 'FEATURE' as const, requiredFeatureKey: 'vocabulary.plus-packs' },
    units: [unit], modeAvailability: availability, attribution: null };
  const view = await render(<QueryClientProvider client={cache}><DailyWord pack={pack} day={1} /></QueryClientProvider>);
  try {
    expect(view.queryByText('apple')).toBeNull();
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(cache.isFetching()).toBe(0));
    expect(view.queryByText('apple')).toBeNull();
  } finally { await view.unmount(); cache.clear(); }
});

it('skips expired and claimed missions, and rotates non-empty units without marking a review', () => {
  const base = { missionId: 'open', title: 'Open', metric: 'LESSONS', recurrence: 'DAILY' as const, target: 2, progress: 1,
    completed: false, claimed: false, xpReward: 5, diamondReward: 2, periodKey: 'D', periodEndsAt: '2026-01-02T00:00:00Z' };
  const expired = { ...base, missionId: 'expired', completed: true, periodEndsAt: '2026-01-01T00:00:00Z' };
  const ready = { ...base, missionId: 'claim', completed: true, recurrence: 'ONE_TIME' as const, periodEndsAt: null };
  const now = Date.parse('2026-01-01T00:00:00Z');
  expect(nextMission([base, expired, ready], now)?.missionId).toBe('claim');
  expect(nextMission([base, expired, { ...ready, claimed: true }], now)?.missionId).toBe('open');
  const unit = { id: 'a', position: 1, level: 'A1', title: 'A', entryCount: 4, completedEntries: 0, revision: 1 };
  const units = [unit, { ...unit, id: 'skip', entryCount: 0 }, { ...unit, id: 'b' }];
  expect(dailyUnit(units, 1)?.unit.id).toBe('b');
  expect(dailyUnit(units, 2)).toEqual({ unit, round: 1 });
});

it('refreshes time-sensitive data on return after UTC rollover, not on an ordinary focus change', async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const keys = [queryKeys.gamification.summary(), queryKeys.gamification.missions(),
    queryKeys.analytics.overview(), queryKeys.vocabulary.dueList({ page: 0, size: 1 })];
  for (const key of keys) cache.setQueryData(key, {});
  const clock = jest.spyOn(Date, 'now').mockReturnValue(12 * DAY_MS + 10);
  function DayProbe() { useHomeDay(); return null; }
  const screen = () => <QueryClientProvider client={cache}><DayProbe /></QueryClientProvider>;
  const view = await render(screen());
  try {
    for (const offset of [100, DAY_MS]) {
      mockFocused = false;
      await view.rerender(screen());
      clock.mockReturnValue(12 * DAY_MS + offset);
      mockFocused = true;
      await view.rerender(screen());
      for (const key of keys) expect(cache.getQueryState(key)?.isInvalidated).toBe(offset === DAY_MS);
    }
  } finally {
    mockFocused = true;
    clock.mockRestore();
    await view.unmount();
    cache.clear();
  }
});

it('defers the UTC day transition in the background and invalidates just once when active again', async () => {
  jest.useFakeTimers({ now: 13 * DAY_MS - 500 });
  const cache = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const invalidate = jest.spyOn(cache, 'invalidateQueries');
  let onChange!: (state: AppStateStatus) => void;
  const previous = AppState.currentState;
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementationOnce((type, callback) => {
    if (type === 'change') onChange = callback;
    return { remove: jest.fn() };
  });
  function DayProbe() { useHomeDay(); return null; }
  const view = await render(<QueryClientProvider client={cache}><DayProbe /></QueryClientProvider>);
  try {
    await act(async () => {
      AppState.currentState = 'background';
      onChange('background');
      jest.advanceTimersByTime(1000);
    });
    expect(invalidate).not.toHaveBeenCalled();
    await act(async () => { AppState.currentState = 'active'; onChange('active'); onChange('active'); });
    expect(invalidate).toHaveBeenCalledTimes(4);
    await act(async () => { onChange('active'); });
    expect(invalidate).toHaveBeenCalledTimes(4);
  } finally {
    await view.unmount();
    AppState.currentState = previous;
    cache.clear();
    jest.useRealTimers();
  }
});

it('shows measured local practice separately from the target, including sub-minute and unmeasured states', async () => {
  const hook = jest.mocked(useTodayStudyMinutes);
  const view = await render(<TodayMinutes goal={15} />);
  try {
    expect(view.getByText('home.notRecorded')).toBeTruthy();
    expect(view.getByText('home.dailyGoal: 15')).toBeTruthy();
    expect(view.getByText('home.thisDevice')).toBeTruthy();
    hook.mockReturnValue(0);
    await view.rerender(<TodayMinutes goal={15} />);
    expect(view.getByText('home.underMinute')).toBeTruthy();
    expect(view.queryByText('home.timeSpent: 0')).toBeNull();
    hook.mockReturnValue(9);
    await view.rerender(<TodayMinutes goal={15} />);
    expect(view.getByText('home.timeSpent: 9')).toBeTruthy();
    expect(view.queryByText('home.timeSpent: 15')).toBeNull();
  } finally { hook.mockReturnValue(null); await view.unmount(); }
});

it('shows remaining XP from the current level, announces both figures and never fakes a cap or missing bar', async () => {
  const data = {
    level: 7, xp: 1021, xpIntoCurrentLevel: 149, xpToNextLevel: 65, maxLevelReached: false, maxLevel: 99,
    currentStreak: 6, longestStreak: 8, diamondBalance: 246, nextMilestoneLevel: 10,
    nextMilestoneDiamonds: 30, studiedToday: true,
  };
  const view = await render(<HomeLevel summary={data} />);
  try {
    expect(view.getByText('149/214 XP')).toBeTruthy();
    expect(view.getByText('65 to level 8')).toBeTruthy();
    const action = view.getByRole('button', { name: /149\/214 XP, 65 to level 8/ });
    await fireEvent.press(action);
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: APP_ROUTES.progress, params: { view: 'rewards' } });
    await view.rerender(<HomeLevel summary={{ ...data, level: 99, xpIntoCurrentLevel: 0, xpToNextLevel: 0, maxLevelReached: true }} />);
    expect(view.getByText('home.levelCap')).toBeTruthy();
    expect(view.queryByText('0/0 XP')).toBeNull();
    await view.rerender(<HomeLevel summary={{ ...data, xpToNextLevel: -1 }} />);
    expect(view.getByText('home.levelUnknown')).toBeTruthy();
    expect(view.queryByText('65 to level 8')).toBeNull();
  } finally { await view.unmount(); }
});

it('caps only the visual unread badge and clears it after reading the inbox', async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: Infinity } } });
  jest.mocked(useApiClient).mockReturnValue({
    request: jest.fn(async () => ({ unreadCount: 137 })),
  } as unknown as ReturnType<typeof useApiClient>);
  const view = await render(
    <QueryClientProvider client={cache}>
      <SafeAreaProvider initialMetrics={{
        frame: { x: 0, y: 0, width: 320, height: 640 }, insets: { top: 24, left: 0, right: 0, bottom: 18 },
      }}>
        <HomeInbox />
      </SafeAreaProvider>
    </QueryClientProvider>,
  );
  try {
    expect(await view.findByRole('button', { name: 'home.notifications, home.unread: 137' })).toBeTruthy();
    expect(view.getByText('99+', { includeHiddenElements: true })).toBeTruthy();
    await act(async () => { cache.setQueryData(queryKeys.notifications.unreadCount(), { unreadCount: 0 }); });
    await view.findByRole('button', { name: 'home.notifications, home.noUnread' });
    expect(view.queryByText('99+', { includeHiddenElements: true })).toBeNull();
  } finally { await view.unmount(); cache.clear(); }
});

it('never converts weekly activity or a server streak into today’s measured minutes', async () => {
  const { cache, view } = await renderContinuation(async () => next);
  try {
    await view.findByText('Checking in');
    await view.findByText('home.weekEmpty');
    await act(async () => {
      cache.setQueryData(queryKeys.analytics.overview(), { hasHistory: true, week: {
        activeDays: 5, lessonCount: 4, vocabularyReviewCount: 11, grammarAnswerCount: 21, toeicQuestionCount: 37,
      } });
      cache.setQueryData(queryKeys.gamification.summary(), { currentStreak: 2, studiedToday: true, level: 7, diamondBalance: 3 });
    });
    expect(view.getByRole('button', { name: 'home.notRecorded' })).toBeTruthy();
    expect(view.getByText('0m')).toBeTruthy();
    expect(view.queryByText(/home.timeSpent/)).toBeNull();
    expect(await view.findByText('37')).toBeTruthy();
    expect(view.getByText('home.levelUnknown')).toBeTruthy();
  } finally { await view.unmount(); cache.clear(); }
});
