import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren, ReactElement } from 'react';
import { Alert } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import type { PersonalLibrary } from '@/features/lessons/personal-api';
import { PersonalCreateScreen } from '@/features/lessons/personal-create-screen';
import { PersonalLessons } from '@/features/lessons/personal-lessons';
import { PersonalProgressScreen } from '@/features/lessons/personal-progress-screen';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
let mockRouteParams: Record<string, string> = {};

jest.mock('@/media/youtube-player', () => ({ YouTubePlayer: () => null }));
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/providers/AppThemeProvider', () => ({
  useOptionalAppTheme: () => ({
    mode: 'light',
    colors: {
      foreground: 'black',
      mutedForeground: 'gray',
      primary: 'blue',
      primaryForeground: 'white',
      destructive: 'red',
      destructiveForeground: 'white',
      success: 'green',
      warning: 'orange',
      info: 'cyan',
    },
  }),
}));
jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: mockBack }),
  useLocalSearchParams: () => mockRouteParams,
}));
jest.mock('expo-image', () => ({
  Image: () => null,
}));
jest.mock('@/components/navigation/back-button', () => ({ BackButton: () => null }));
jest.mock('@/components/ui/screen', () => ({ Screen: ({ children }: PropsWithChildren) => children }));
jest.mock('@/components/ui/sheet', () => ({
  Sheet: ({ open, title, headerAction, children, footer }: PropsWithChildren<{ open: boolean; title?: string; headerAction?: ReactElement; footer?: ReactElement }>) => {
    const { Text, View } = require('react-native');
    return open ? <View accessibilityLabel={title}>{headerAction}<Text>{title}</Text>{children}{footer}</View> : null;
  },
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, params?: Record<string, unknown>) => (params?.duration ? `${key}:${params.duration}` : key), i18n: { language: 'en' } }),
}));

async function renderWithClient(node: ReactElement, gcTime = 0) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime } } });
  const Wrapper = ({ children }: PropsWithChildren) => (
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 24, bottom: 24, left: 0, right: 0 } }}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </SafeAreaProvider>
  );
  return { client, view: await render(<Wrapper>{node}</Wrapper>) };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRouteParams = {};
});

describe('PersonalCreateScreen', () => {
  it('inspects a YouTube video, renders range controls, creates a lesson, and navigates to live progress', async () => {
    const link = 'https://youtu.be/abcdefghijk';
    mockRouteParams = { link };
    const request = jest.fn(async (path: string) => {
      if (path.endsWith('/inspect')) {
        return { videoId: 'abcdefghijk', title: 'YouTube sample', durationMs: 800000, embedAllowed: true };
      }
      if (path.includes('/mine?')) {
        return { items: [], remaining: 2, dailyLimit: 2 };
      }
      if (path.endsWith('/mine')) {
        return { id: 'new-lesson-id' };
      }
      throw new Error(`Unexpected path: ${path}`);
    });
    jest.mocked(useApiClient).mockReturnValue({ request: request as never });

    const { client, view } = await renderWithClient(<PersonalCreateScreen />, 60_000);
    client.setQueryData<PersonalLibrary>(queryKeys.lessons.personal(''), { items: [], remaining: 2, dailyLimit: 2 });
    expect(await view.findByText('YouTube sample')).toBeTruthy();
    expect(view.getByLabelText('personal.checkVideo')).toBeTruthy();
    expect(view.getByLabelText('range-window')).toBeTruthy();
    expect(view.getByLabelText('range-start')).toBeTruthy();
    expect(view.getByLabelText('range-end')).toBeTruthy();

    await fireEvent.press(view.getByText('personal.create'));
    await waitFor(() => expect(request).toHaveBeenCalledWith('/api/v1/lessons/mine', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ link, startMs: 0, endMs: 720000 }),
    })));
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/(app)/lessons/personal/[lessonId]',
      params: { lessonId: 'new-lesson-id' },
    });
    expect(client.getQueryData<PersonalLibrary>(queryKeys.lessons.personal(''))?.items.map((item) => item.id)).toContain('new-lesson-id');

    await view.unmount();
    client.clear();
  });

  it('allows saving an existing ready segment and returns to My lessons tab', async () => {
    const link = 'https://youtu.be/abcdefghijk';
    mockRouteParams = { link };
    const request = jest.fn(async (path: string) => {
      if (path.endsWith('/inspect')) {
        return { videoId: 'abcdefghijk', title: 'YouTube sample', durationMs: 800000, embedAllowed: true };
      }
      if (path.includes('/mine?')) {
        return {
          items: [{ id: 'public-1', videoId: 'abcdefghijk', title: 'Existing', startMs: 0, endMs: 720000, saved: false, state: 'READY' }],
          remaining: 0, dailyLimit: 2,
        };
      }
      if (path.endsWith('/save')) return { id: 'public-1' };
      throw new Error(`Unexpected path: ${path}`);
    });
    jest.mocked(useApiClient).mockReturnValue({ request: request as never });

    const { client, view } = await renderWithClient(<PersonalCreateScreen />);
    await fireEvent.press(await view.findByText('personal.save'));
    await waitFor(() => expect(request).toHaveBeenCalledWith('/api/v1/lessons/mine/public-1/save', { method: 'POST' }));
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/(app)/(tabs)/learn', params: { tab: 'mine' } });

    await view.unmount();
    client.clear();
  });
});

describe('PersonalProgressScreen', () => {
  it('displays 5-stage live progress, syncs shelf cache, and returns to My lessons on cancel', async () => {
    mockRouteParams = { lessonId: 'build-1' };
    const request = jest.fn(async (path: string) => {
      if (path === '/api/v1/lessons/mine/build-1') {
        return {
          id: 'build-1',
          videoId: 'abcdefghijk',
          title: 'Active Build',
          startMs: 0,
          endMs: 120000,
          state: 'RUNNING',
          operation: 'ALIGN',
          step: 'ALIGNING',
          progress: 60,
          saved: true,
        };
      }
      if (path === '/api/v1/lessons/mine/build-1/cancel') return undefined;
      throw new Error(`Unexpected path: ${path}`);
    });
    jest.mocked(useApiClient).mockReturnValue({ request: request as never });

    const { client, view } = await renderWithClient(<PersonalProgressScreen />, 60_000);
    client.setQueryData<PersonalLibrary>(queryKeys.lessons.personal(''), { items: [], remaining: 1, dailyLimit: 2 });
    expect(await view.findByText('Active Build')).toBeTruthy();
    expect(view.getByText('personal.stages.AUDIO')).toBeTruthy();
    expect(view.getByText('personal.stages.TRANSCRIPT')).toBeTruthy();
    expect(view.getByText('personal.stages.ALIGN')).toBeTruthy();
    expect(view.getByText('personal.stages.CONTENT')).toBeTruthy();
    expect(view.getByText('personal.stages.FINALIZE')).toBeTruthy();
    expect(view.getByText('personal.steps.ALIGNING')).toBeTruthy();
    await waitFor(() => {
      expect(client.getQueryData<PersonalLibrary>(queryKeys.lessons.personal(''))?.items.map((item) => item.id)).toContain('build-1');
    });

    await fireEvent.press(view.getByText('personal.cancel'));
    await waitFor(() => expect(request).toHaveBeenCalledWith('/api/v1/lessons/mine/build-1/cancel', { method: 'POST' }));
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/(app)/(tabs)/learn', params: { tab: 'mine' } });

    await view.unmount();
    client.clear();
  });

  it('opens the mode picker directly when READY without linking to LessonOverviewScreen', async () => {
    mockRouteParams = { lessonId: 'ready-1' };
    const request = jest.fn(async (path: string) => {
      if (path === '/api/v1/lessons/mine/ready-1') {
        return {
          id: 'ready-1',
          videoId: 'abcdefghijk',
          title: 'Ready Lesson',
          startMs: 0,
          endMs: 120000,
          state: 'READY',
          saved: true,
          activityItems: [
            { id: 'act-watch', activityType: 'WATCH', status: 'NOT_STARTED', completedItems: 0, totalItems: 10 },
          ],
        };
      }
      if (path === '/api/v1/lessons/ready-1') {
        return {
          id: 'ready-1',
          title: 'Ready Lesson',
          sourceType: 'YOUTUBE',
          cefr: 'B1',
          activities: [{ id: 'act-watch', activityType: 'WATCH', status: 'NOT_STARTED', completedItems: 0, totalItems: 10, enabled: true }],
        };
      }
      throw new Error(`Unexpected path: ${path}`);
    });
    jest.mocked(useApiClient).mockReturnValue({ request: request as never });

    const { client, view } = await renderWithClient(<PersonalProgressScreen />);
    expect(await view.findByText('personal.readyTitle')).toBeTruthy();
    expect(view.queryByText('personal.viewOverview')).toBeNull();
    await fireEvent.press(view.getByText('personal.open'));
    expect(await view.findByText('lessons.activities.WATCH')).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();

    await view.unmount();
    client.clear();
  });

  it('offers choosing another segment when processing fails due to non-English audio', async () => {
    mockRouteParams = { lessonId: 'failed-1' };
    const request = jest.fn(async (path: string) => {
      if (path === '/api/v1/lessons/mine/failed-1') {
        return {
          id: 'failed-1',
          videoId: 'abcdefghijk',
          title: 'Failed Build',
          startMs: 0,
          endMs: 120000,
          state: 'FAILED',
          error: 'NOT_ENGLISH',
          saved: true,
        };
      }
      throw new Error(`Unexpected path: ${path}`);
    });
    jest.mocked(useApiClient).mockReturnValue({ request: request as never });

    const { client, view } = await renderWithClient(<PersonalProgressScreen />);
    expect(await view.findByText('personal.english')).toBeTruthy();
    await fireEvent.press(view.getByText('personal.chooseAnotherSegment'));
    expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/(app)/lessons/create',
      params: { link: 'https://youtu.be/abcdefghijk' },
    });

    await view.unmount();
    client.clear();
  });

  it('confirms and removes a failed personal lesson from the progress screen', async () => {
    mockRouteParams = { lessonId: 'failed-1' };
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      const destructive = buttons?.find((button) => button.style === 'destructive');
      destructive?.onPress?.();
    });
    const request = jest.fn(async (path: string, init?: RequestInit) => {
      if (path === '/api/v1/lessons/mine/failed-1' && !init?.method) {
        return {
          id: 'failed-1',
          videoId: 'abcdefghijk',
          title: 'Failed Build',
          startMs: 0,
          endMs: 120000,
          state: 'FAILED',
          saved: true,
        };
      }
      if (path === '/api/v1/lessons/mine/failed-1' && init?.method === 'DELETE') return undefined;
      throw new Error(`Unexpected path: ${path}`);
    });
    jest.mocked(useApiClient).mockReturnValue({ request: request as never });

    const { client, view } = await renderWithClient(<PersonalProgressScreen />);
    await fireEvent.press(await view.findByText('personal.remove'));
    expect(alertSpy).toHaveBeenCalledWith('personal.removeFailedTitle', 'personal.removeFailedBody', expect.any(Array));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/api/v1/lessons/mine/failed-1', { method: 'DELETE' }),
    );
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/(app)/(tabs)/learn', params: { tab: 'mine' } });

    alertSpy.mockRestore();
    await view.unmount();
    client.clear();
  });
});

describe('PersonalLessons removal', () => {
  it('confirms before removing FAILED cards and CREATED READY lessons from My lessons', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      const destructive = buttons?.find((button) => button.style === 'destructive');
      destructive?.onPress?.();
    });
    let currentItems = [
      {
        id: 'failed-1',
        videoId: 'abcdefghijk',
        title: 'Broken Song',
        startMs: 0,
        endMs: 120000,
        state: 'FAILED',
        saved: true,
        origin: 'CREATED',
        sourceType: 'YOUTUBE',
      },
      {
        id: 'ready-created-1',
        videoId: 'lmnopqrstuv',
        title: 'Ready Created Lesson',
        startMs: 0,
        endMs: 180000,
        state: 'READY',
        saved: true,
        origin: 'CREATED',
        sourceType: 'YOUTUBE',
        sentenceCount: 12,
        activityItems: [
          { id: 'act-watch', activityType: 'WATCH', status: 'NOT_STARTED', completedItems: 0, totalItems: 12 },
        ],
      },
    ];
    const request = jest.fn(async (path: string, init?: RequestInit) => {
      if (path.startsWith('/api/v1/lessons/mine?')) {
        return { items: currentItems, remaining: 1, dailyLimit: 2 };
      }
      if (path === '/api/v1/lessons/mine/failed-1' && init?.method === 'DELETE') {
        currentItems = currentItems.filter((item) => item.id !== 'failed-1');
        return undefined;
      }
      if (path === '/api/v1/lessons/mine/ready-created-1' && init?.method === 'DELETE') {
        currentItems = currentItems.filter((item) => item.id !== 'ready-created-1');
        return undefined;
      }
      if (path === '/api/v1/lessons/ready-created-1') {
        return {
          id: 'ready-created-1',
          title: 'Ready Created Lesson',
          sourceType: 'YOUTUBE',
          cefr: 'B1',
          activities: [{ id: 'act-watch', activityType: 'WATCH', status: 'NOT_STARTED', completedItems: 0, totalItems: 12, enabled: true }],
        };
      }
      throw new Error(`Unexpected path: ${path}`);
    });
    jest.mocked(useApiClient).mockReturnValue({ request: request as never });

    const { client, view } = await renderWithClient(<PersonalLessons />, 60_000);
    expect(await view.findByText('Broken Song')).toBeTruthy();

    await fireEvent.press(view.getByLabelText('personal.remove'));
    expect(alertSpy).toHaveBeenCalledWith('personal.removeFailedTitle', 'personal.removeFailedBody', expect.any(Array));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/api/v1/lessons/mine/failed-1', { method: 'DELETE' }),
    );
    await waitFor(() => expect(view.queryByText('Broken Song')).toBeNull());

    await fireEvent.press(view.getByText('Ready Created Lesson'));
    await fireEvent.press(await view.findByLabelText('personal.remove'));
    expect(alertSpy).toHaveBeenCalledWith('personal.removeReadyTitle', 'personal.removeReadyBody', expect.any(Array));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/api/v1/lessons/mine/ready-created-1', { method: 'DELETE' }),
    );
    await waitFor(() => expect(view.queryByText('Ready Created Lesson')).toBeNull());
    expect(client.getQueryData<PersonalLibrary>(queryKeys.lessons.personal(''))?.remaining).toBe(1);

    alertSpy.mockRestore();
    await view.unmount();
    client.clear();
  });
});
