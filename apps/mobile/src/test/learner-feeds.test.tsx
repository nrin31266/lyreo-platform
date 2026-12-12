import { fireEvent, render as renderNative } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useApiClient } from '@/api/api-provider';
import { useCoreResource } from '@/api/use-core-resource';
import { NotificationsScreen } from '@/features/notifications/notifications-screen';
import { LearnerProgress } from '@/features/progress/learner-progress';

jest.mock('@/api/api-provider', () => ({
  useApiClient: jest.fn(),
}));
jest.mock('@/api/use-core-resource', () => ({
  useCoreResource: jest.fn(),
}));
jest.mock('@/providers/AppThemeProvider', () => ({
  useAppTheme: () => ({ colors: {} }),
}));
jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
  useRouter: () => ({ canGoBack: () => false, replace: jest.fn() }),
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

function render(element: ReactElement) {
  const initialMetrics = {
    frame: { x: 0, y: 0, width: 390, height: 844 },
    insets: { top: 44, left: 0, right: 0, bottom: 34 },
  };
  return renderNative(element, { wrapper: ({ children }) => (
    <SafeAreaProvider initialMetrics={initialMetrics}>{children}</SafeAreaProvider>
  ) });
}

it('shows the learner announcements returned by Core and loads subsequent pages when hasMore is true', async () => {
  const request = jest.fn().mockResolvedValueOnce({
    items: [{ id: 'msg-2', title: 'Older reminder', body: 'Keep your streak going.', category: 'STUDY_REMINDER', publishedAt: null, read: true, readAt: null }],
    total: 2,
    page: 1,
    size: 1,
    hasMore: false,
    unreadCount: 1,
  });
  apiClient.mockReturnValue({ request });
  coreResource.mockReturnValue({
    resource: {
      status: 'ready',
      data: {
        items: [{ id: 'message', title: 'New practice path', body: 'Open the new listening unit.', category: 'SYSTEM', publishedAt: null, read: false, readAt: null }],
        total: 2,
        page: 0,
        size: 1,
        hasMore: true,
        unreadCount: 1,
      },
    },
    reload: jest.fn(),
  });
  const view = await render(<NotificationsScreen />);
  expect(coreResource).toHaveBeenCalledWith('/api/v1/notifications');
  expect(view.getByText('New practice path')).toBeTruthy();
  expect(view.getByText('Open the new listening unit.')).toBeTruthy();

  await fireEvent.press(view.getByRole('button', { name: 'notifications.loadMore' }));
  expect(await view.findByText('Older reminder')).toBeTruthy();
  expect(request).toHaveBeenCalledWith(
    '/api/v1/notifications?page=1&size=1',
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );
  await view.unmount();
});

it('ignores a stale loadMore response that resolves after pull-to-refresh resets the notification feed', async () => {
  let resolveStalePage!: (value: unknown) => void;
  const stalePagePromise = new Promise((resolve) => {
    resolveStalePage = resolve;
  });
  const request = jest.fn().mockReturnValueOnce(stalePagePromise);
  apiClient.mockReturnValue({ request });

  let currentResource: {
    status: 'ready';
    data: {
      items: Array<{ id: string; title: string; body: string; category: 'SYSTEM'; publishedAt: null }>;
      total: number;
      page: number;
      size: number;
      hasMore: boolean;
      unreadCount: number;
    };
  } = {
    status: 'ready',
    data: {
      items: [{ id: 'old-1', title: 'Old page 1', body: 'Initial item.', category: 'SYSTEM', publishedAt: null }],
      total: 2,
      page: 0,
      size: 1,
      hasMore: true,
      unreadCount: 1,
    },
  };
  const reload = jest.fn();
  coreResource.mockImplementation(() => ({ resource: currentResource, reload }));

  const view = await render(<NotificationsScreen />);
  await fireEvent.press(view.getByRole('button', { name: 'notifications.loadMore' }));
  expect(request).toHaveBeenCalledTimes(1);

  currentResource = {
    status: 'ready',
    data: {
      items: [{ id: 'fresh-1', title: 'Fresh page 1', body: 'After refresh.', category: 'SYSTEM', publishedAt: null }],
      total: 3,
      page: 0,
      size: 1,
      hasMore: true,
      unreadCount: 2,
    },
  };
  await view.rerender(<NotificationsScreen />);
  expect(view.getByText('Fresh page 1')).toBeTruthy();

  resolveStalePage({
    items: [{ id: 'stale-2', title: 'Stale page 2', body: 'Should be ignored.', category: 'SYSTEM', publishedAt: null }],
    total: 2,
    page: 1,
    size: 1,
    hasMore: false,
    unreadCount: 0,
  });
  await Promise.resolve();
  await Promise.resolve();

  expect(view.queryByText('Stale page 2')).toBeNull();
  expect(view.getByRole('button', { name: 'notifications.loadMore' })).toBeTruthy();
  await view.unmount();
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
