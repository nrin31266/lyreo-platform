import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import PracticeTabScreen from '../../app/(app)/(tabs)/practice';
import { useApiClient } from '@/api/api-provider';
import type { ApiClient } from '@/api/client';
import { queryKeys } from '@/api/query-keys';
import { NotificationsScreen } from '@/features/notifications/notifications-screen';
import { Rewards } from '@/features/progress/rewards';
import { APP_ROUTES } from '@/navigation/routes';

const mockNavigate = jest.fn();
const mockSetParams = jest.fn();
let mockDomain: unknown;
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('expo-image', () => ({ Image: 'ExpoImageFixture' }));
jest.mock('expo-router', () => ({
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
  return render(<QueryClientProvider client={cache}>
    <SafeAreaProvider initialMetrics={{
      frame: { x: 0, y: 0, width: 320, height: 680 }, insets: { top: 20, left: 0, right: 0, bottom: 18 },
    }}>
      {screen}
    </SafeAreaProvider>
  </QueryClientProvider>);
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
  const view = await mount(<Rewards />, request);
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
  await fireEvent.press(view.getByRole('button', { name: 'rewards.achievements' }));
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
  const view = await mount(<Rewards />, request);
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

it('rejects a mismatched receipt and does not claim another mission by mistake', async () => {
  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/summary')) return summary;
    if (path.endsWith('/claim')) return { missionId: 'other', periodKey: 'once' };
    return [mission, { ...mission, title: 'Different', missionId: 'other' }];
  });
  const view = await mount(<Rewards />, request);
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
