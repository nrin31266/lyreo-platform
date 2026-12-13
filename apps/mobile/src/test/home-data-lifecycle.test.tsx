import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { HomeScreen } from '@/features/home/home-screen';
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
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/features/account/learner-gate', () => ({ useOptionalLearnerGate: () => undefined }));
jest.mock('@/features/entitlement/use-entitlements', () => ({ useEntitlements: () => ({ isPlus: false }) }));
jest.mock('@/features/entitlement/upgrade-prompt-sheet', () => ({ UpgradePromptSheet: () => null }));
jest.mock('@/providers/AppThemeProvider', () => {
  const theme = { mode: 'light', colors: require('@/theme').getSemanticTheme('light') };
  return { useAppTheme: () => theme, useOptionalAppTheme: () => theme };
});
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: 'vi' } }),
}));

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
    if (url.endsWith('/gamification/summary')) return { level: 7, currentStreak: 2, diamondBalance: 3 };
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
    await fireEvent.press(view.getByRole('button', { name: 'home.allPaths' }));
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
    expect(view.getByRole('button', { name: 'home.allPaths' })).toBeTruthy();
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
  const packId = '3a3cc85f-191e-42d8-a787-bf6c4340696d';
  const calls: string[] = [];
  let level = 7;
  const request = jest.fn().mockImplementation(async (path: string) => {
    const url = path.split('?')[0];
    calls.push(url);
    if (url.endsWith('/gamification/summary')) return { level, currentStreak: 2, diamondBalance: 3 };
    if (url.endsWith('/analytics/overview')) return { hasHistory: false };
    if (url.endsWith('/curriculum/continue')) return { hasNext: false };
    if (url.endsWith('/notifications')) return { unreadCount: 0 };
    if (url.endsWith('/vocabulary/due')) return { total: 10 - level };
    if (url.endsWith('/vocabulary/packs')) return [{ id: packId, entryCount: 10, completedEntries: 2 }];
    if (url.endsWith(`/vocabulary/packs/${packId}`)) return { modeAvailability: { GUESS_WORD: 4 } };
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
    expect(await view.findByText('home.dueTitle · 3')).toBeTruthy();
    await waitFor(() => expect(calls).toContain(`/api/v1/vocabulary/packs/${packId}`));
    mockFocused = false;
    await view.rerender(screen());
    level = 9;
    calls.length = 0;
    await act(async () => {
      for (let i = 0; i < 3; i++) await invalidateFlashcardProgress(cache, packId);
      await cache.invalidateQueries({ queryKey: queryKeys.vocabulary.due() });
      await cache.invalidateQueries({ queryKey: queryKeys.curriculum.all() });
    });
    expect(calls).toEqual([]);
    expect(cache.getQueryState(queryKeys.analytics.overview())?.isInvalidated).toBe(true);
    mockFocused = true;
    await view.rerender(screen());
    expect(await view.findByText('9')).toBeTruthy();
    expect(await view.findByText('home.dueTitle · 1')).toBeTruthy();
    expect(calls.sort()).toEqual([
      '/api/v1/analytics/overview', '/api/v1/curriculum/continue', '/api/v1/gamification/summary',
      '/api/v1/vocabulary/due', '/api/v1/vocabulary/packs', `/api/v1/vocabulary/packs/${packId}`,
    ]);
  } finally {
    mockFocused = true;
    await view.unmount();
    cache.clear();
  }
});
