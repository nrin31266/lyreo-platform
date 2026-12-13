import { act, fireEvent, render as renderNative, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useApiClient } from '@/api/api-provider';
import type { ApiClient, ApiRequestInit } from '@/api/client';
import { queryKeys } from '@/api/query-keys';
import { useCoreResource } from '@/api/use-core-resource';
import { NotificationsScreen } from '@/features/notifications/notifications-screen';
import { LearnerProgress } from '@/features/progress/learner-progress';
import { APP_ROUTES } from '@/navigation/routes';

jest.mock('@/api/api-provider', () => ({
  useApiClient: jest.fn(),
}));
jest.mock('@/api/use-core-resource', () => ({
  useCoreResource: jest.fn(),
}));
jest.mock('@/providers/AppThemeProvider', () => ({
  useAppTheme: () => ({ colors: {} }),
}));
const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  useFocusEffect: jest.fn(),
  useRouter: () => ({ canGoBack: () => false, replace: jest.fn(), navigate: mockNavigate }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count?: number; severity?: string }) => {
      const value = options?.severity ?? options?.count;
      return value === undefined ? key : `${key}: ${value}`;
    },
    i18n: { resolvedLanguage: 'en' },
  }),
}));

const coreResource = jest.mocked(useCoreResource);
const apiClient = jest.mocked(useApiClient);

function render(element: ReactElement, client = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
})) {
  const initialMetrics = {
    frame: { x: 0, y: 0, width: 390, height: 844 },
    insets: { top: 44, left: 0, right: 0, bottom: 34 },
  };
  return renderNative(element, { wrapper: ({ children }) => (
    <QueryClientProvider client={client}>
      <SafeAreaProvider initialMetrics={initialMetrics}>{children}</SafeAreaProvider>
    </QueryClientProvider>
  ) });
}

const message = (id: string, title: string, read = false) => ({
  id, title, body: 'Keep your streak going.', category: 'STUDY_REMINDER', publishedAt: null, read, readAt: null,
});

it('uses Core pagination and marks an opened notification read before routing by category', async () => {
  let read = false;
  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/msg-1/read')) {
      read = true;
      return undefined;
    }
    if (path.endsWith('?size=1')) return { unreadCount: read ? 0 : 1 };
    const page = path.includes('page=1') ? 1 : 0;
    return {
      items: page ? [message('msg-2', 'Older reminder', true)] : [message('msg-1', 'New practice path', read)],
      page, hasMore: page === 0,
    };
  });
  apiClient.mockReturnValue({ request: request as unknown as ApiClient['request'] });
  const view = await render(<NotificationsScreen />);
  expect(await view.findByText('New practice path')).toBeTruthy();

  await fireEvent.press(view.getByRole('button', { name: 'notifications.loadMore' }));
  expect(await view.findByText('Older reminder')).toBeTruthy();
  expect(request).toHaveBeenCalledWith(
    '/api/v1/notifications?page=1&size=20&unreadOnly=false',
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );

  await fireEvent.press(view.getAllByRole('button', { name: 'notifications.open.STUDY_REMINDER' })[0]);
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(APP_ROUTES.tabs.learn));
  expect(request).toHaveBeenCalledWith('/api/v1/notifications/msg-1/read', { method: 'POST' });
  expect(view.queryByRole('button', { name: 'notifications.markRead' })).toBeNull();
});

it('ignores a late unread page after mark-all resets pagination and synchronizes the shared tab badge', async () => {
  let resolveStalePage!: (value: unknown) => void;
  let staleSignal: AbortSignal | undefined;
  let allRead = false;
  const stalePage = new Promise(resolve => { resolveStalePage = resolve; });
  const request = jest.fn(async (path: string, options?: ApiRequestInit) => {
    if (path.endsWith('/read-all')) {
      allRead = true;
      return undefined;
    }
    if (path.endsWith('?size=1')) return { unreadCount: allRead ? 0 : 2 };
    const unreadOnly = path.endsWith('unreadOnly=true');
    if (unreadOnly && path.includes('page=1')) {
      staleSignal = options?.signal ?? undefined;
      return stalePage;
    }
    return {
      items: unreadOnly && allRead ? [] : [message('msg-1', 'First reminder', allRead)],
      page: 0, hasMore: unreadOnly && !allRead,
    };
  });
  apiClient.mockReturnValue({ request: request as unknown as ApiClient['request'] });
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });

  const view = await render(<NotificationsScreen />, cache);
  await view.findByText('First reminder');
  await fireEvent.press(view.getByRole('tab', { name: 'notifications.unread' }));
  await fireEvent.press(await view.findByRole('button', { name: 'notifications.loadMore' }));
  await waitFor(() => expect(staleSignal).toBeDefined());
  await fireEvent.press(view.getByRole('button', { name: 'notifications.markAllRead' }));
  expect(await view.findByText('notifications.noUnread')).toBeTruthy();
  expect(staleSignal?.aborted).toBe(true);
  await waitFor(() => expect(cache.getQueryData(queryKeys.notifications.unreadCount())).toEqual({ unreadCount: 0 }));

  await act(async () => {
    resolveStalePage({ items: [message('late-2', 'Late unread page')], page: 1, hasMore: false });
  });
  expect(view.queryByText('Late unread page')).toBeNull();
  expect(view.queryByRole('button', { name: 'notifications.markAllRead' })).toBeNull();
  await fireEvent.press(view.getByRole('tab', { name: 'notifications.all' }));
  expect(await view.findByText('First reminder')).toBeTruthy();
  expect(view.queryByRole('button', { name: 'notifications.markRead' })).toBeNull();
});

it('uses the authenticated analytics result instead of showing a sample weakness', async () => {
  coreResource.mockReturnValue({
    resource: { status: 'ready', data: { hasHistory: false, weaknesses: [] } },
    reload: jest.fn(),
  });
  const view = await render(<LearnerProgress summary />);
  expect(coreResource).toHaveBeenCalledWith('/api/v1/analytics/overview');
  expect(view.getByText('common:weakness.empty')).toBeTruthy();
  expect(view.queryByText('Past perfect')).toBeNull();
  await view.unmount();
});

it('compares activity periods and makes weakness severity available as a badge and progress value', async () => {
  coreResource.mockReturnValue({
    resource: {
      status: 'ready',
      data: {
        hasHistory: true,
        today: { activeDays: 1, studySeconds: 0 },
        week: { activeDays: 3, studySeconds: 0 },
        skills: [{ skillCode: 'GENERAL', score: 65 }],
        weaknesses: [{
          weaknessType: 'GRAMMAR_SUBTOPIC',
          weaknessKey: 'past-perfect',
          severity: 72,
          sampleCount: 4,
          labelEn: 'Past perfect',
        }],
      },
    },
    reload: jest.fn(),
  });

  const view = await render(<LearnerProgress />);
  expect(view.getByLabelText('progress.activeDaysLabel, progress.today: 1, progress.week: 3')).toBeTruthy();
  expect(view.queryByText('progress.activitySummary')).toBeNull();
  expect(view.getByText('progress.weaknessSeverity: 72%')).toBeTruthy();
  expect(view.getByRole('progressbar', { name: 'Past perfect', value: { min: 0, max: 100, now: 72 } })).toBeTruthy();
});
