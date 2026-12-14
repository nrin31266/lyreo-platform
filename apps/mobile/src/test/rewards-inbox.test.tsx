import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import PracticeTabScreen from '../../app/(app)/(tabs)/practice';
import { useApiClient } from '@/api/api-provider';
import type { ApiClient } from '@/api/client';
import { queryKeys } from '@/api/query-keys';
import { useQueryOnline } from '@/api/use-query-online';
import { NotificationsScreen } from '@/features/notifications/notifications-screen';
import { useUnreadNotifications } from '@/features/notifications/use-unread-notifications';
import { MissionList } from '@/features/progress/mission-list';
import { Rewards } from '@/features/progress/rewards';
import { APP_ROUTES } from '@/navigation/routes';

const mockNavigate = jest.fn();
const mockSetParams = jest.fn();
let mockDomain: unknown;
let mockFocused = true;
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('expo-image', () => ({ Image: 'ExpoImageFixture' }));
jest.mock('expo-router', () => ({
  useIsFocused: () => mockFocused,
  useFocusEffect: (effect: () => void) => require('react').useEffect(effect, [effect]),
  useRouter: () => ({ navigate: mockNavigate, setParams: mockSetParams }),
  useLocalSearchParams: () => ({ domain: mockDomain }),
}));
jest.mock('@/features/grammar/practice-hub-screen', () => ({
  PracticeHubScreen: ({ selection }: { selection: { domain: string; onChange: (domain: string) => void } }) => {
    const { Pressable, Text } = require('react-native');
    return <Pressable onPress={() => selection.onChange('grammar')}><Text>{selection.domain}</Text></Pressable>;
  },
}));
jest.mock('@/providers/AppThemeProvider', () => {
  const dark = { mode: 'dark', colors: require('@/theme').getSemanticTheme('dark') };
  return { useAppTheme: () => dark, useOptionalAppTheme: () => dark };
});
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, params?: { title?: string; count?: number }) =>
      params?.title ? key + ': ' + params.title : typeof params?.count === 'number' ? key + ': ' + params.count : key,
    i18n: { resolvedLanguage: 'vi' },
  }),
}));

const summary = {
  currentStreak: 4, longestStreak: 12, studiedToday: true, xpIntoCurrentLevel: 0, xpToNextLevel: 0,
  level: 99, maxLevel: 99, maxLevelReached: true, xp: 12000, diamondBalance: 34, nextMilestoneLevel: 100,
};
const mission = {
  missionId: 'one', periodKey: 'once', recurrence: 'ONE_TIME', title: 'Listen',
  metric: 'LESSON_COMPLETED', progress: 1, target: 1, completed: true, claimed: false,
  xpReward: 10, diamondReward: 5, periodEndsAt: null,
};
const announcement = { id: 'n1', title: 'Great job', category: 'REWARD', read: false, body: 'Review rewards' };
let cache: QueryClient;

beforeEach(() => {
  jest.clearAllMocks();
  mockFocused = true;
  cache = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: 15_000 }, mutations: { gcTime: Infinity } },
  });
});
afterEach(() => {
  cache.clear();
  onlineManager.setOnline(true);
});

async function mount(screen: ReactElement, request: jest.Mock, requestRaw?: ApiClient['requestRaw']) {
  jest.mocked(useApiClient).mockReturnValue({ request: request as ApiClient['request'], requestRaw });
  return render(screen, { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={cache}>
    <SafeAreaProvider initialMetrics={{
      frame: { x: 0, y: 0, width: 320, height: 680 }, insets: { top: 20, left: 0, right: 0, bottom: 18 },
    }}>
      {children}
    </SafeAreaProvider>
  </QueryClientProvider> });
}

function RewardsAndMissions() {
  const online = useQueryOnline();
  return (
    <>
      <Rewards />
      <MissionList online={online} />
    </>
  );
}

it('offers only real actions, reflects the level cap and opens the ledger from the diamond balance', async () => {
  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/summary')) return summary;
    if (path.endsWith('/missions')) return [
      { ...mission, missionId: 'drill', title: 'Listen and read', completed: false, metric: 'TOEIC_DRILL_COMPLETED' },
      { ...mission, missionId: 'expired', title: 'Last week', recurrence: 'WEEKLY', periodEndsAt: '2000-01-03T00:00:00Z' },
      mission,
    ];
    if (path.includes('/ledger?')) return { page: 0, hasMore: false, balance: 34,
      items: [{ id: 'tx1', type: 'MISSION_REWARD', amount: 5, createdAt: '2026-01-01T00:00:00Z' }] };
    throw new Error('Unexpected request: ' + path);
  });
  const view = await mount(<RewardsAndMissions />, request);
  expect(await view.findByText('rewards.ready: 1')).toBeTruthy();
  expect(view.queryByText('Last week')).toBeNull();
  expect(view.getByText('rewards.periodChanged')).toBeTruthy();
  expect(view.getByText('rewards.maxLevel')).toBeTruthy();
  expect(view.queryByText('rewards.milestone')).toBeNull();
  expect(view.getByRole('progressbar', { name: 'rewards.xpProgress' }).props.accessibilityValue.now).toBe(100);
  await fireEvent.press(view.getByRole('button', { name: 'rewards.goToeic' }));
  expect(mockNavigate).toHaveBeenCalledWith({ pathname: APP_ROUTES.tabs.practice, params: { domain: 'toeic' } });
  await fireEvent.press(view.getByRole('button', { name: 'rewards.balance' }));
  expect(await view.findByText('rewards.transactions.MISSION_REWARD')).toBeTruthy();
  expect(view.queryByText('rewards.noTransactions')).toBeNull();
});

it('shows Levels roadmap by default without duplicating Missions, toggling Milestones vs All levels', async () => {
  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/summary')) {
      return {
        ...summary,
        level: 4,
        maxLevel: 10,
        maxLevelReached: false,
        xpIntoCurrentLevel: 50,
        xpToNextLevel: 100,
        baseXp: 100,
        xpGrowthPerLevel: 15,
        xpLevelMultiplier: 1.02,
        milestoneInterval: 5,
        milestoneDiamondBase: 15,
        milestoneDiamondGrowth: 10,
        nextMilestoneLevel: 5,
        nextMilestoneDiamonds: 15,
      };
    }
    return [];
  });
  const view = await mount(<Rewards />, request);
  expect(await view.findByRole('tab', { name: 'rewards.levels', selected: true })).toBeTruthy();
  expect(view.queryByRole('tab', { name: 'rewards.missions' })).toBeNull();
  expect(await view.findByRole('button', { name: 'rewards.milestonesOnly', selected: true })).toBeTruthy();
  expect(view.getByText('+15')).toBeTruthy();
  expect(view.getByText('+25')).toBeTruthy();
  expect(view.queryByText('rewards.level: 2')).toBeNull();

  await fireEvent.press(view.getByRole('button', { name: 'rewards.allLevels' }));
  expect(view.getByText('+15')).toBeTruthy();
  expect(view.getAllByText('rewards.levelLocked').length).toBeGreaterThanOrEqual(5);
});

it('shares the Home XP step and never announces 100% before the final XP arrives', async () => {
  const almostThere = {
    ...summary, level: 7, maxLevelReached: false, xpIntoCurrentLevel: 999, xpToNextLevel: 1,
    xpPerLevel: 1000, nextMilestoneLevel: 10, nextMilestoneDiamonds: 30,
  };
  const request = jest.fn(async (path: string) => path.endsWith('/summary') ? almostThere : []);
  const view = await mount(<Rewards />, request);
  const bar = await view.findByRole('progressbar', { name: 'rewards.xpProgress' });
  expect(bar.props.accessibilityValue.now).toBe(99);
  expect(view.getByText('rewards.levelXp')).toBeTruthy();
  expect(view.getByText('rewards.milestone')).toBeTruthy();
  await act(async () => {
    cache.setQueryData(queryKeys.gamification.summary(), { ...almostThere, xpToNextLevel: undefined });
  });
  await waitFor(() => expect(view.queryByText('rewards.levelXp')).toBeNull());
  expect(view.queryByRole('progressbar', { name: 'rewards.xpProgress' })).toBeNull();
});

it('accepts only known practice domains and keeps manual selection in the route', async () => {
  mockDomain = 'toeic';
  const view = await render(<PracticeTabScreen />);
  await fireEvent.press(view.getByText('toeic'));
  expect(mockSetParams).toHaveBeenCalledWith({ domain: 'grammar' });
  mockDomain = ['toeic'];
  await view.rerender(<PracticeTabScreen />);
  expect(view.getByText('grammar')).toBeTruthy();
});

it('loads earned badge art into the clearable media cache, not locked badge art', async () => {
  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/summary')) return summary;
    if (path.endsWith('/achievements')) return [true, false].map(unlocked => ({
      achievementId: unlocked ? 'earned' : 'next', title: unlocked ? 'Earned badge' : 'Next badge',
      badgeAssetId: 'art', badgeUrl: '/badge', metric: 'STREAK_DAYS', progress: 1, target: 2,
      xpReward: 5, diamondReward: 2, unlocked,
    }));
    return [];
  });
  const requestRaw = jest.fn(async () => ({
    status: 200, ok: true, notModified: false, headers: new Headers({ 'Content-Type': 'image/png' }),
    data: Uint8Array.of(1, 2, 3).buffer, etag: '"badge"',
  }));
  const view = await mount(<Rewards />, request, requestRaw);
  await fireEvent.press(view.getByRole('tab', { name: 'rewards.achievements' }));
  expect(await view.findByText('Next badge')).toBeTruthy();
  const key = [...queryKeys.mediaWarmup(), 'gamification-badge', 'earned', 'art'];
  await waitFor(() => expect(cache.getQueryData(key)).toMatchObject({ uri: 'data:image/png;base64,AQID' }));
  expect(requestRaw).toHaveBeenCalledTimes(1);
  await view.unmount();
  cache.removeQueries({ queryKey: queryKeys.mediaWarmup() });
  expect(cache.getQueryData(key)).toBeUndefined();
});

it('does not queue offline claims for reconnection, even with a cached complete mission', async () => {
  const request = jest.fn(async (path: string) => path.endsWith('/missions') ? [mission] : summary);
  cache.setQueryData(queryKeys.gamification.summary(), { ...summary, studiedToday: false });
  cache.setQueryData(queryKeys.gamification.missions(), [mission]);
  onlineManager.setOnline(false);
  const view = await mount(<RewardsAndMissions />, request);
  expect(view.getByText('rewards.offline')).toBeTruthy();
  const claim = view.getByRole('button', { name: 'rewards.claimMission: Listen' });
  expect(claim.props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(claim);
  expect(request).not.toHaveBeenCalled();
  await act(async () => { onlineManager.setOnline(true); });
  // Wait for the reconnect refresh to settle before checking that no POST was replayed.
  expect(await view.findByText('rewards.studiedToday')).toBeTruthy();
  expect(view.queryByText('rewards.offline')).toBeNull();
  expect(request.mock.calls.some(([path]) => path.endsWith('/claim'))).toBe(false);
});

it('reuses a fresh Home reward snapshot but refreshes both resources when the study result changes', async () => {
  cache.setQueryData(queryKeys.gamification.summary(), summary);
  cache.setQueryData(queryKeys.gamification.missions(), [mission]);
  const request = jest.fn(async (path: string) => path.endsWith('/missions') ? [{ ...mission, title: 'Refreshed' }] : summary);
  const view = await mount(<RewardsAndMissions />, request);
  await view.findByText('Listen');
  expect(request.mock.calls.map(([path]) => path)).toEqual([]);
  await act(async () => { await cache.invalidateQueries({ queryKey: queryKeys.gamification.all() }); });
  expect(await view.findByText('Refreshed')).toBeTruthy();
  expect(request.mock.calls.map(([path]) => path).sort()).toEqual([
    '/api/v1/gamification/missions', '/api/v1/gamification/summary',
  ]);
});

it('refreshes a just-cached reward snapshot at the UTC boundary even when still fresh', async () => {
  jest.useFakeTimers({ now: Date.UTC(2026, 11, 14, 0, 0, 1) });
  try {
    const previousDay = { updatedAt: Date.now() - 2000 };
    cache.setQueryData(queryKeys.gamification.summary(), summary, previousDay);
    cache.setQueryData(queryKeys.gamification.missions(), [mission], previousDay);
    const request = jest.fn(async (path: string) =>
      path.endsWith('/missions') ? [{ ...mission, title: 'New day' }] : { ...summary, studiedToday: false });
    const view = await mount(<RewardsAndMissions />, request);
    expect(await view.findByText('New day')).toBeTruthy();
    expect(await view.findByText('rewards.awaitingStudy')).toBeTruthy();
    expect(request).toHaveBeenCalledTimes(2);
    await view.unmount();
  } finally {
    jest.useRealTimers();
  }
});

it('rejects a mismatched receipt and does not claim another mission by mistake', async () => {
  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/summary')) return summary;
    if (path.endsWith('/claim')) return { missionId: 'other', periodKey: 'once' };
    return [mission, { ...mission, title: 'Different', missionId: 'other' }];
  });
  const view = await mount(<MissionList online />, request);
  await fireEvent.press(await view.findByRole('button', { name: 'rewards.claimMission: Listen' }));
  expect(await view.findByText('rewards.claimFailed')).toBeTruthy();
  expect(view.queryByText('rewards.claimed')).toBeNull();
  expect(view.getByRole('button', { name: 'rewards.claimMission: Different' })).toBeTruthy();
});

it('updates the shared tab badge from the first refreshed page without extra count polling', async () => {
  let unreadCount = 1;
  const request = jest.fn(async (path: string) => path.endsWith('?size=1') ? { unreadCount }
    : { page: 0, items: [announcement], unreadCount, hasMore: false });
  const view = await mount(<NotificationsScreen />, request);
  await view.findByText(announcement.title);
  const countRequests = () => request.mock.calls.filter(([path]) => path.endsWith('?size=1')).length;
  const initial = countRequests();
  unreadCount = 4;
  await act(async () => { await cache.invalidateQueries({ queryKey: queryKeys.notifications.feed(false) }); });
  expect(await view.findByText('notifications.remaining: 4')).toBeTruthy();
  expect(cache.getQueryData(queryKeys.notifications.unreadCount())).toEqual({ unreadCount: 4 });
  expect(countRequests()).toBe(initial);
});

function TabBadge() {
  useUnreadNotifications();
  return null;
}

it('keeps the newer first-page count when an older tab count arrives last', async () => {
  let resolveOld!: (value: { unreadCount: number }) => void;
  const old = new Promise<{ unreadCount: number }>(resolve => { resolveOld = resolve; });
  const request = jest.fn(async (path: string) => path.endsWith('?size=1') ? old
    : { page: 0, unreadCount: 4, hasMore: false, items: [announcement] });
  const tab = await mount(<TabBadge />, request);
  const inbox = await mount(<NotificationsScreen />, request);
  await inbox.findByText('notifications.remaining: 4');
  await act(async () => { resolveOld({ unreadCount: 1 }); });
  await waitFor(() => expect(cache.isFetching()).toBe(0));
  expect(cache.getQueryData(queryKeys.notifications.unreadCount())).toEqual({ unreadCount: 4 });
  expect(request.mock.calls.filter(([path]) => path.endsWith('?size=1'))).toHaveLength(1);
  await inbox.unmount();
  await tab.unmount();
});

it('returns to a fresh two-page inbox without another count or page request, but refreshes when invalidated', async () => {
  const request = jest.fn(async (path: string) => {
    if (path.endsWith('?size=1')) return { unreadCount: 2 };
    const page = path.includes('page=1') ? 1 : 0;
    return { page, items: [{ ...announcement, id: 'n' + page, title: 'Notice ' + page }],
      hasMore: !page, unreadCount: 2 };
  });
  const tab = await mount(<TabBadge />, request);
  await waitFor(() => expect(cache.getQueryData(queryKeys.notifications.unreadCount())).toEqual({ unreadCount: 2 }));
  const before = request.mock.calls.length;
  const first = await mount(<NotificationsScreen />, request);
  await first.findByText('Notice 0');
  await fireEvent.press(first.getByRole('button', { name: 'notifications.loadMore' }));
  await first.findByText('Notice 1');
  await first.unmount();
  const second = await mount(<NotificationsScreen />, request);
  await second.findByText('Notice 1');
  await waitFor(() => expect(cache.isFetching()).toBe(0));
  expect(request.mock.calls.slice(before).map(([path]) => path)).toEqual([
    '/api/v1/notifications?page=0&size=20&unreadOnly=false',
    '/api/v1/notifications?page=1&size=20&unreadOnly=false',
  ]);
  mockFocused = false;
  await second.rerender(<NotificationsScreen />);
  await act(async () => {
    await cache.invalidateQueries({ queryKey: queryKeys.notifications.feed(false) });
  });
  expect(request.mock.calls).toHaveLength(before + 2);
  mockFocused = true;
  await second.rerender(<NotificationsScreen />);
  await waitFor(() => expect(cache.isFetching()).toBe(0));
  expect(request.mock.calls.filter(([path]) => path.includes('page=0'))).toHaveLength(2);
  expect(second.getByText('Notice 1')).toBeTruthy();
  await second.unmount();
  await tab.unmount();
});

it('retains an unread row and never navigates when the server rejects a read', async () => {
  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/n1/read')) throw new Error('read failed');
    return path.endsWith('?size=1') ? { unreadCount: 1 }
      : { page: 0, items: [announcement], unreadCount: 1, hasMore: false };
  });
  const view = await mount(<NotificationsScreen />, request);
  await fireEvent.press(await view.findByRole('button', { name: 'notifications.open.REWARD' }));
  expect(await view.findByText('notifications.markFailed')).toBeTruthy();
  expect(view.getByRole('button', { name: 'notifications.markRead' })).toBeTruthy();
  expect(cache.getQueryData(queryKeys.notifications.unreadCount())).toEqual({ unreadCount: 1 });
  expect(mockNavigate).not.toHaveBeenCalled();
});

it('defaults missions to Daily, switches to Weekly, and invokes onNavigate before routing', async () => {
  const onNavigate = jest.fn();
  const request = jest.fn(async () => [
    {
      ...mission,
      missionId: 'daily-vocab',
      periodKey: '2026-12-14',
      recurrence: 'DAILY',
      title: 'Daily vocab mission',
      metric: 'VOCABULARY_REVIEW',
      progress: 1,
      target: 10,
      completed: false,
      periodEndsAt: '2099-01-01T00:00:00Z',
    },
    {
      ...mission,
      missionId: 'weekly-toeic',
      periodKey: '2026-W50',
      recurrence: 'WEEKLY',
      title: 'Weekly TOEIC mission',
      metric: 'TOEIC_DRILL_COMPLETED',
      progress: 0,
      target: 3,
      completed: false,
      periodEndsAt: '2099-01-01T00:00:00Z',
    },
  ]);
  const view = await mount(<MissionList online onNavigate={onNavigate} />, request);
  expect(await view.findByRole('tab', { name: 'rewards.periods.DAILY', selected: true })).toBeTruthy();
  expect(view.getByText('Daily vocab mission')).toBeTruthy();
  expect(view.queryByText('Weekly TOEIC mission')).toBeNull();

  await fireEvent.press(view.getByRole('tab', { name: 'rewards.periods.WEEKLY' }));
  expect(view.getByText('Weekly TOEIC mission')).toBeTruthy();
  expect(view.queryByText('Daily vocab mission')).toBeNull();

  await fireEvent.press(view.getByRole('button', { name: 'rewards.goToeic' }));
  expect(onNavigate).toHaveBeenCalledTimes(1);
  expect(mockNavigate).toHaveBeenCalledWith({ pathname: APP_ROUTES.tabs.practice, params: { domain: 'toeic' } });
});

it('opens ready lesson notifications directly in Watch mode instead of Settings', async () => {
  const lessonId = '11111111-2222-4333-8444-555555555555';
  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/read')) return undefined;
    return path.endsWith('?size=1')
      ? { unreadCount: 1 }
      : {
          page: 0,
          unreadCount: 1,
          hasMore: false,
          items: [{
            id: 'n-ready',
            title: 'Bài học đã sẵn sàng',
            body: 'Chạm để mở bài học ở chế độ Xem & nghe.',
            category: 'SYSTEM',
            read: false,
            actionRoute: `/lessons/${lessonId}?mode=WATCH`,
          }],
        };
  });
  const view = await mount(<NotificationsScreen />, request);
  await fireEvent.press(await view.findByRole('button', { name: 'notifications.open.SYSTEM' }));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith({
    pathname: '/(app)/lessons/[lessonId]',
    params: { lessonId, autoMode: 'WATCH' },
  }));
});
