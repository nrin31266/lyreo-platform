import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import type { PropsWithChildren, ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useApiClient } from '@/api/api-provider';
import { LessonActivityScreen } from '@/features/lessons/lesson-activity-screen';
import { LessonLibraryScreen } from '@/features/lessons/lesson-library-screen';
import { clearLessonModeSettings } from '@/features/lessons/lesson-mode-settings-store';
import { defaultLearnerPreferences } from '@/features/preferences/api';
import { APP_ROUTES } from '@/navigation/routes';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockSetParams = jest.fn();
const mockBack = jest.fn();
let mediaPlayerMounts = 0;
let mediaPlayerUnmounts = 0;
let mockRouteParams: { lessonId: string; activityId: string; curriculumContext?: string } = { lessonId: 'l1', activityId: 'act-watch' };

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
    },
  }),
}));
jest.mock('expo-router', () => ({
  useFocusEffect: (fn: () => void) => jest.requireActual('react').useEffect(fn, [fn]),
  useIsFocused: () => true,
  useRouter: () => ({ push: mockPush, replace: mockReplace, setParams: mockSetParams, back: mockBack }),
  useLocalSearchParams: () => mockRouteParams,
}));
jest.mock('expo-image', () => ({
  Image: ({ source }: { source?: { uri?: string } }) => {
    const { Text } = require('react-native');
    return <Text>{`Img:${source?.uri ?? 'none'}`}</Text>;
  },
}));
jest.mock('@shopify/flash-list', () => ({
  FlashList: ({
    data,
    renderItem,
    ListHeaderComponent,
    ListFooterComponent,
    ListEmptyComponent,
  }: {
    data?: unknown[];
    renderItem: (info: { item: unknown; index: number }) => ReactElement;
    ListHeaderComponent?: ReactElement;
    ListFooterComponent?: ReactElement;
    ListEmptyComponent?: ReactElement;
  }) => {
    const { Fragment } = require('react');
    return (
      <>
        {ListHeaderComponent}
        {data?.length
          ? data.map((item, index) => <Fragment key={index}>{renderItem({ item, index })}</Fragment>)
          : ListEmptyComponent}
        {ListFooterComponent}
      </>
    );
  },
}));
jest.mock('@/components/navigation/back-button', () => ({ BackButton: () => null }));
jest.mock('@/components/ui/screen', () => ({ Screen: ({ children }: PropsWithChildren) => children }));
jest.mock('@/components/ui/sheet', () => ({
  Sheet: ({
    open,
    title,
    closeLabel,
    onClose,
    headerAction,
    children,
    footer,
  }: PropsWithChildren<{
    open: boolean;
    title?: string;
    closeLabel?: string;
    onClose?: () => void;
    headerAction?: ReactElement;
    footer?: ReactElement;
  }>) => {
    const { Pressable, Text, View } = require('react-native');
    return open ? (
      <View accessibilityLabel={title}>
        {headerAction}
        {closeLabel ? <Pressable accessibilityLabel={closeLabel} onPress={onClose} /> : null}
        <Text>{title}</Text>
        {children}
        {footer}
      </View>
    ) : null;
  },
}));
jest.mock('@/features/entitlement/upgrade-prompt-sheet', () => ({ UpgradePromptSheet: () => null }));
jest.mock('@/features/lessons/lesson-media-player', () => ({
  LessonMediaPlayer: () => {
    const { useEffect } = require('react');
    useEffect(() => {
      mediaPlayerMounts += 1;
      return () => {
        mediaPlayerUnmounts += 1;
      };
    }, []);
    return null;
  },
}));
jest.mock('@/features/lessons/lesson-word-sheet', () => ({ LessonWordSheet: () => null }));
jest.mock('@/features/lessons/study-display-sheet', () => ({ StudyDisplaySheet: () => null }));
jest.mock('@/features/lessons/shadowing/shadowing-practice', () => ({ ShadowingPractice: () => null }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, params?: Record<string, unknown>) => (params?.count !== undefined ? `${key}:${params.count}` : key), i18n: { language: 'en' } }),
}));

const catalogItems = [
  {
    id: 'lesson-yt',
    title: 'TED-Ed English',
    description: null,
    imageUrl: 'https://i.ytimg.com/vi/abc/hqdefault.jpg',
    sourceType: 'YOUTUBE',
    cefr: 'B2',
    contentType: 'EXPLAINER',
    revision: 1,
    durationMs: 245_000,
    audioReady: true,
    channelId: 'ch-1',
    channelTitle: 'TED-Ed',
    categories: [],
    activities: ['WATCH', 'DICTATION', 'SHADOWING'],
    activityItems: [
      { id: 'act-yt-watch', activityType: 'WATCH', status: 'NOT_STARTED', completedItems: 0, totalItems: 1 },
      { id: 'act-yt-dict', activityType: 'DICTATION', status: 'NOT_STARTED', completedItems: 0, totalItems: 10 },
      { id: 'act-yt-shad', activityType: 'SHADOWING', status: 'NOT_STARTED', completedItems: 0, totalItems: 10 },
    ],
    sentenceCount: 10,
    progress: { status: 'NOT_STARTED', startedAt: null, completedAt: null, lastActivityAt: null, completedActivities: 0, totalPracticeActivities: 2 },
    updatedAt: '2026-12-09T00:00:00Z',
    accessMode: 'PUBLIC',
    requiredFeatureKey: null,
    locked: false,
  },
  {
    id: 'lesson-text',
    title: 'Morning Coffee Rush',
    description: null,
    imageUrl: null,
    sourceType: 'TEXT',
    cefr: 'B1',
    contentType: 'DIALOGUE',
    revision: 1,
    durationMs: 90_000,
    audioReady: true,
    channelId: null,
    channelTitle: null,
    categories: [],
    activities: ['WATCH', 'DICTATION'],
    activityItems: [
      { id: 'act-txt-watch', activityType: 'WATCH', status: 'COMPLETED', completedItems: 1, totalItems: 1 },
      { id: 'act-txt-dict', activityType: 'DICTATION', status: 'IN_PROGRESS', completedItems: 3, totalItems: 8 },
    ],
    sentenceCount: 8,
    progress: { status: 'IN_PROGRESS', startedAt: null, completedAt: null, lastActivityAt: null, completedActivities: 0, totalPracticeActivities: 1 },
    updatedAt: '2026-12-09T00:00:00Z',
    accessMode: 'PUBLIC',
    requiredFeatureKey: null,
    locked: false,
  },
];

async function renderWithClient(node: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const Wrapper = ({ children }: PropsWithChildren) => (
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 24, bottom: 24, left: 0, right: 0 } }}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </SafeAreaProvider>
  );
  return { client, view: await render(<Wrapper>{node}</Wrapper>) };
}

beforeEach(async () => {
  jest.clearAllMocks();
  mediaPlayerMounts = 0;
  mediaPlayerUnmounts = 0;
  mockRouteParams = { lessonId: 'l1', activityId: 'act-watch' };
  await clearLessonModeSettings();
});

it('keeps Learn focused on lessons without preloading curriculum paths', async () => {
  const request = jest.fn(async (path: string) => path === '/api/v1/lessons/categories' || path === '/api/v1/lessons/channels'
    ? [] : { items: [], total: 0, page: 0, size: 12, hasMore: false });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { client, view } = await renderWithClient(<LessonLibraryScreen />);
  expect(await view.findByText('lessons.emptyTitle')).toBeTruthy();
  expect(view.queryByText('lessons.browsePathsHint')).toBeNull();
  expect(request.mock.calls.some(([path]) => path.includes('/curriculum/'))).toBe(false);
  await view.unmount();
  client.clear();
});

it('opens the requested Shadowing mode from a weakness link', async () => {
  const route = { ...mockRouteParams, activity: 'SHADOWING' };
  mockRouteParams = route;
  const request = jest.fn(async (path: string) => path.includes('activity=SHADOWING')
    ? { items: [catalogItems[0]], total: 1, page: 0, size: 12, hasMore: false }
    : []);
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });

  const { client, view } = await renderWithClient(<LessonLibraryScreen />);
  await fireEvent.press(await view.findByText('TED-Ed English'));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/(app)/lessons/[lessonId]/activities/[activityId]',
    params: { lessonId: 'lesson-yt', activityId: 'act-yt-shad' },
  });

  await view.unmount();
  client.clear();
});

it('hides raw Source/Activity rows behind filter bottom sheet, supports channel/category drill-down, and launches activity directly', async () => {
  const request = jest.fn(async (path: string) => {
    if (path === '/api/v1/lessons/categories') {
      return [{ id: 'cat-1', name: 'Travel', translations: { en: 'Travel', vi: 'Du lịch' }, lessonCount: 3 }];
    }
    if (path === '/api/v1/lessons/channels') {
      return [
        { channelId: 'ch-1', title: 'TED-Ed', avatarUrl: null, lessonCount: 4 },
        { channelId: 'ch-2', title: 'BBC Learning English', avatarUrl: null, lessonCount: 2 },
      ];
    }
    if (path.startsWith('/api/v1/lessons')) {
      return { items: catalogItems, total: 2, page: 0, size: 12, hasMore: false };
    }
    throw new Error(`Unexpected path: ${path}`);
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });

  const { client, view } = await renderWithClient(<LessonLibraryScreen />);
  expect(await view.findByText('TED-Ed English')).toBeTruthy();
  expect(view.getByText('Img:https://i.ytimg.com/vi/abc/hqdefault.jpg')).toBeTruthy();
  expect(view.getByText('lessons.sources.YOUTUBE')).toBeTruthy();
  expect(view.getByText('Morning Coffee Rush')).toBeTruthy();

  // Raw debug filter rows must not sit in the main list header.
  expect(view.queryByText('lessons.filters.source')).toBeNull();
  expect(view.queryByText('lessons.filters.activity')).toBeNull();

  // Open filter sheet, choose YouTube + B2 + Category + YouTube Channel via drill-down pickers, and Apply.
  await fireEvent.press(view.getByRole('button', { name: 'lessons.filters.filterButton' }));
  const sheet = await view.findByLabelText('lessons.filters.filterSheetTitle');
  await fireEvent.press(within(sheet).getByText('lessons.filters.formatYoutube'));
  await fireEvent.press(within(sheet).getByText('B2'));

  // Drill into category picker
  await fireEvent.press(within(sheet).getByRole('button', { name: 'lessons.filters.category' }));
  await fireEvent.press(await view.findByText('Travel'));

  // Drill into YouTube channel picker and filter locally
  const updatedSheet = await view.findByLabelText('lessons.filters.filterSheetTitle');
  await fireEvent.press(within(updatedSheet).getByRole('button', { name: 'lessons.filters.channel' }));
  const channelSheet = await view.findByLabelText('lessons.filters.selectChannel');
  await fireEvent.changeText(within(channelSheet).getByPlaceholderText('lessons.filters.searchChannelPlaceholder'), 'TED');
  await fireEvent.press(await within(channelSheet).findByText('TED-Ed'));

  await fireEvent.press(await view.findByText('lessons.filters.applyCount:4'));
  await waitFor(() => {
    expect(
      request.mock.calls.some(
        ([path]) =>
          path.includes('sourceType=YOUTUBE')
          && path.includes('cefr=B2')
          && path.includes('categoryId=cat-1')
          && path.includes('channelId=ch-1'),
      ),
    ).toBe(true);
  });

  // Switching to Audio & text clears active YouTube channel filter cleanly
  await fireEvent.press(view.getByRole('button', { name: 'lessons.filters.filterButton' }));
  const reopened = await view.findByLabelText('lessons.filters.filterSheetTitle');
  await fireEvent.press(within(reopened).getByText('lessons.filters.formatAudioStory'));
  expect(within(reopened).queryByRole('button', { name: 'lessons.filters.channel' })).toBeNull();
  await fireEvent.press(within(reopened).getByText('lessons.filters.applyCount:3'));
  await waitFor(() => {
    expect(
      request.mock.calls.some(
        ([path]) => path.includes('sourceType=AUDIO_TEXT') && !path.includes('channelId='),
      ),
    ).toBe(true);
  });

  // Clicking card opens mode picker bottom sheet, and choosing Dictation launches directly.
  expect(view.queryByText('lessons.activities.DICTATION')).toBeNull();
  await fireEvent.press(await view.findByText('TED-Ed English'));
  const pickerSheet = await view.findByLabelText('lessons.chooseModeTitle');
  await fireEvent.press(within(pickerSheet).getByText('lessons.activities.DICTATION'));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/(app)/lessons/[lessonId]/activities/[activityId]',
    params: { lessonId: 'lesson-yt', activityId: 'act-yt-dict' },
  });

  await view.unmount();
  client.clear();
});

it.each([false, true])('can switch from Watch to Shadowing (curriculum Watch target: %s)', async (scoped) => {
  if (scoped) mockRouteParams.curriculumContext = JSON.stringify({
    pathId: 'path-1',
    itemId: 'item-1',
    contentType: 'LESSON',
    sectionTitle: 'Curriculum Watch',
    config: { activityType: 'WATCH' },
  });
  const activities = [
    { id: 'act-watch', activityType: 'WATCH', position: 0, enabled: true, status: 'NOT_STARTED', completedItems: 0, totalItems: 1, bestScore: null, startedAt: null, completedAt: null, lastPracticedAt: null },
    { id: 'act-dict', activityType: 'DICTATION', position: 1, enabled: true, status: 'NOT_STARTED', completedItems: 0, totalItems: 5, bestScore: null, startedAt: null, completedAt: null, lastPracticedAt: null },
    { id: 'act-shad', activityType: 'SHADOWING', position: 2, enabled: true, status: 'NOT_STARTED', completedItems: 0, totalItems: 5, bestScore: null, startedAt: null, completedAt: null, lastPracticedAt: null },
  ];
  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/preferences')) return defaultLearnerPreferences;
    if (path.includes('/activities/act-watch')) {
      return {
        lessonId: 'l1',
        properNounHints: true,
        activity: activities[0],
        sentences: [
          {
            id: 's1',
            position: 0,
            audioStartMs: 0,
            audioEndMs: 2000,
            text: 'Hello there.',
            expectedText: 'Hello there.',
            attempted: false,
            words: [],
            properNounHints: [],
            vocabulary: [],
            grammar: [],
            notes: [],
            thoughtGroups: [],
            wordPool: [],
          },
        ],
      };
    }
    if (path === '/api/v1/lessons/l1') {
      return {
        id: 'l1',
        title: 'Lesson One',
        description: null,
        imageUrl: null,
        sourceType: 'TEXT',
        revision: 1,
        videoId: null,
        sourceStartMs: null,
        sourceEndMs: null,
        audioReady: true,
        cefr: 'B1',
        contentType: 'DIALOGUE',
        accent: 'US',
        locale: 'vi',
        channelId: null,
        channelTitle: null,
        categories: [],
        progress: { status: 'NOT_STARTED', startedAt: null, completedAt: null, lastActivityAt: null, completedActivities: 0, totalPracticeActivities: 2 },
        activities,
        sentences: [],
        updatedAt: '2026-12-09T00:00:00Z',
        accessMode: 'PUBLIC',
        requiredFeatureKey: null,
        locked: false,
      };
    }
    throw new Error(`Unexpected path: ${path}`);
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });

  const { client, view } = await renderWithClient(<LessonActivityScreen />);
  const switcher = await view.findByRole('button', { name: 'lessons.switchModeTitle' });
  const continuousPlayback = await view.findByRole('button', { name: 'lessons.watch.continuousPlayback' });
  if (scoped) expect(view.getByText('Curriculum Watch')).toBeTruthy();
  // Redundant horizontal mode pill bar is removed; Watch auto-next defaults to selected.
  expect(view.queryByText('lessons.tabs.WATCH')).toBeNull();
  expect(continuousPlayback.props.accessibilityState?.selected).toBe(true);
  await fireEvent.press(switcher);

  expect(await view.findByText('lessons.currentMode')).toBeTruthy();
  expect(Boolean(view.queryByText('curriculumStudy.modeSwitch'))).toBe(scoped);
  expect(view.queryByText('lessons.comingSoon')).toBeNull();
  await fireEvent.press(view.getByText('lessons.activities.SHADOWING'));

  expect(mockSetParams).toHaveBeenCalledWith(
    scoped ? { activityId: 'act-shad', curriculumContext: '' } : { activityId: 'act-shad' },
  );
  expect(mockReplace).not.toHaveBeenCalled();
  expect(mediaPlayerMounts).toBe(1);
  expect(mediaPlayerUnmounts).toBe(0);

  await view.unmount();
  client.clear();
});

it('keeps YouTube media player mounted across mode switches even while the next activity is loading', async () => {
  let resolveShadowing!: (value: unknown) => void;
  const shadowingPromise = new Promise((resolve) => {
    resolveShadowing = resolve;
  });
  const activities = [
    { id: 'act-watch', activityType: 'WATCH', position: 0, enabled: true, status: 'NOT_STARTED', completedItems: 0, totalItems: 1, bestScore: null, startedAt: null, completedAt: null, lastPracticedAt: null },
    { id: 'act-shad', activityType: 'SHADOWING', position: 1, enabled: true, status: 'NOT_STARTED', completedItems: 0, totalItems: 1, bestScore: null, startedAt: null, completedAt: null, lastPracticedAt: null },
  ];
  const makeActivityPayload = (activity: (typeof activities)[number]) => ({
    lessonId: 'l1',
    properNounHints: true,
    activity,
    sentences: [
      {
        id: 's1',
        position: 0,
        audioStartMs: 0,
        audioEndMs: 2000,
        text: 'Hello there.',
        expectedText: 'Hello there.',
        attempted: false,
        words: [],
        properNounHints: [],
        vocabulary: [],
        grammar: [],
        notes: [],
        thoughtGroups: [],
        wordPool: [],
      },
    ],
  });
  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/preferences')) return defaultLearnerPreferences;
    if (path.includes('/activities/act-watch')) return makeActivityPayload(activities[0]);
    if (path.includes('/activities/act-shad')) return shadowingPromise;
    if (path === '/api/v1/lessons/l1') {
      return {
        id: 'l1',
        title: 'YouTube Lesson',
        description: null,
        imageUrl: null,
        sourceType: 'YOUTUBE',
        revision: 1,
        videoId: 'yt-12345678',
        sourceStartMs: 0,
        sourceEndMs: 10_000,
        audioReady: true,
        cefr: 'B1',
        contentType: 'MUSIC',
        accent: 'US',
        locale: 'vi',
        channelId: null,
        channelTitle: null,
        categories: [],
        progress: { status: 'NOT_STARTED', startedAt: null, completedAt: null, lastActivityAt: null, completedActivities: 0, totalPracticeActivities: 1 },
        activities,
        sentences: [],
        updatedAt: '2026-12-09T00:00:00Z',
        accessMode: 'PUBLIC',
        requiredFeatureKey: null,
        locked: false,
      };
    }
    throw new Error(`Unexpected path: ${path}`);
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });

  const { client, view } = await renderWithClient(<LessonActivityScreen />);
  const switcher = await view.findByRole('button', { name: 'lessons.switchModeTitle' });
  await view.findByRole('button', { name: 'lessons.watch.continuousPlayback' });
  expect(mediaPlayerMounts).toBe(1);
  expect(mediaPlayerUnmounts).toBe(0);

  await fireEvent.press(switcher);
  await fireEvent.press(view.getByText('lessons.activities.SHADOWING'));

  expect(await view.findByText('lessons.loadingActivity')).toBeTruthy();
  expect(mediaPlayerMounts).toBe(1);
  expect(mediaPlayerUnmounts).toBe(0);

  resolveShadowing(makeActivityPayload(activities[1]));
  await waitFor(() => expect(view.queryByText('lessons.loadingActivity')).toBeNull());
  expect(mediaPlayerMounts).toBe(1);
  expect(mediaPlayerUnmounts).toBe(0);

  await view.unmount();
  client.clear();
});

it('shows matching lessons and routes to dedicated YouTube creator without inline inspect on link search', async () => {
  const link = 'https://youtu.be/abcdefghijk';
  const request = jest.fn(async (path: string) => {
    if (path.includes('/mine?')) return { items: [], remaining: 2, dailyLimit: 2 };
    return path.includes('?') ? { items: [], hasMore: false } : [];
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { client, view } = await renderWithClient(<LessonLibraryScreen />);
  await fireEvent.changeText(view.getByPlaceholderText('lessons.searchPlaceholder'), link);
  expect(view.getByRole('tab', { name: 'personal.explore' }).props.accessibilityState.selected).toBe(true);
  expect(view.getByRole('tab', { name: 'personal.mine' }).props.accessibilityState.selected).toBe(false);
  await fireEvent.press(await view.findByText('personal.createFromVideo'));
  expect(request.mock.calls.some(([path]) => path.endsWith('/inspect'))).toBe(false);
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/(app)/lessons/create',
    params: { link },
  });

  await fireEvent.press(view.getByRole('tab', { name: 'personal.mine' }));
  expect(view.queryByPlaceholderText('lessons.searchPlaceholder')).toBeNull();
  expect(view.getByLabelText('personal.createFromYoutube')).toBeTruthy();

  await view.unmount();
  client.clear();
});

it('allows saving an existing public YouTube segment from link search and jumping to active progress', async () => {
  const request = jest.fn(async (path: string) => {
    if (path.includes('/mine?link=https')) {
      return {
        items: [{ id: 'public', videoId: 'abcdefghijk', title: 'Existing', startMs: 0, endMs: 60000, saved: false, state: 'READY' }],
        remaining: 0, dailyLimit: 2,
      };
    }
    if (path.includes('/mine?link=')) {
      return {
        items: [{ id: 'active-1', videoId: 'abcdefghijk', title: 'In flight', startMs: 0, endMs: 60000, saved: true, state: 'RUNNING', operation: 'ALIGN', step: 'ALIGNING', progress: 50 }],
        remaining: 0, dailyLimit: 2,
      };
    }
    if (path.endsWith('/save')) return { id: 'public' };
    return path.includes('?') ? { items: [], hasMore: false } : [];
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { client, view } = await renderWithClient(<LessonLibraryScreen />);
  await fireEvent.press(await view.findByText('In flight'));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/(app)/lessons/personal/[lessonId]',
    params: { lessonId: 'active-1' },
  });
  await fireEvent.changeText(view.getByPlaceholderText('lessons.searchPlaceholder'), 'https://youtu.be/abcdefghijk');
  await fireEvent.press(await view.findByText('personal.save'));
  await waitFor(() => expect(request).toHaveBeenCalledWith('/api/v1/lessons/mine/public/save', { method: 'POST' }));
  await view.unmount();
  client.clear();
});

it('toggles bookmark save/unsave inside LessonModePickerSheet and shows origin badges in My lessons', async () => {
  let ytSaved = false;
  const request = jest.fn(async (path: string, init?: { method?: string }) => {
    if (path.startsWith('/api/v1/lessons/mine/lesson-yt/save')) {
      ytSaved = init?.method !== 'DELETE';
      return ytSaved ? { id: 'lesson-yt' } : undefined;
    }
    if (path.startsWith('/api/v1/lessons/mine?')) {
      const base = [
        {
          id: 'created-1',
          videoId: 'abcdefghijk',
          title: 'Created Lesson',
          startMs: 0,
          endMs: 90000,
          saved: true,
          state: 'READY',
          sourceType: 'YOUTUBE',
          origin: 'CREATED',
          activityItems: [{ id: 'a1', activityType: 'WATCH', status: 'NOT_STARTED', completedItems: 0, totalItems: 8 }],
        },
        {
          id: 'saved-1',
          videoId: null,
          title: 'Saved Story',
          startMs: 0,
          endMs: 0,
          saved: true,
          state: 'READY',
          sourceType: 'TEXT',
          origin: 'SAVED',
          sentenceCount: 12,
          activityItems: [{ id: 'a2', activityType: 'WATCH', status: 'NOT_STARTED', completedItems: 0, totalItems: 12 }],
        },
      ];
      if (ytSaved) {
        base.push({
          id: 'lesson-yt',
          videoId: 'abc',
          title: 'TED-Ed English',
          startMs: 0,
          endMs: 245000,
          saved: true,
          state: 'READY',
          sourceType: 'YOUTUBE',
          origin: 'SAVED',
          activityItems: [{ id: 'a3', activityType: 'WATCH', status: 'NOT_STARTED', completedItems: 0, totalItems: 10 }],
        });
      }
      return { items: base, remaining: 2, dailyLimit: 2 };
    }
    if (path.startsWith('/api/v1/lessons?')) {
      return {
        items: [catalogItems[0]],
        total: 1,
        page: 0,
        size: 12,
        hasMore: false,
      };
    }
    return [];
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });

  const { client, view } = await renderWithClient(<LessonLibraryScreen />);
  await fireEvent.press(await view.findByText('TED-Ed English'));
  const bookmarkButton = await view.findByLabelText('personal.bookmarkSave');
  await fireEvent.press(bookmarkButton);
  await waitFor(() => expect(request).toHaveBeenCalledWith('/api/v1/lessons/mine/lesson-yt/save', { method: 'POST' }));

  const removeButton = await view.findByLabelText('personal.bookmarkRemove');
  await fireEvent.press(removeButton);
  await waitFor(() => expect(request).toHaveBeenCalledWith('/api/v1/lessons/mine/lesson-yt/save', { method: 'DELETE' }));

  await fireEvent.press(view.getByLabelText('common:actions.close'));
  await fireEvent.press(view.getByText('personal.mine'));
  expect(await view.findByText('personal.originCreated')).toBeTruthy();
  expect(view.getByText('personal.originSaved')).toBeTruthy();

  await fireEvent.press(view.getByText('Created Lesson'));
  expect(await view.findByText('lessons.chooseModeTitle')).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();

  await view.unmount();
  client.clear();
});
