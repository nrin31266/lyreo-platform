import AsyncStorage from '@react-native-async-storage/async-storage';
import { PortalHost } from '@rn-primitives/portal';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { State, type PanGesture } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { Sheet } from '@/components/ui/sheet';
import { entry, hit } from '@/features/lexicon/__tests__/fixtures';
import { APP_ROUTES, buildTutorConversationRoute } from '@/navigation/routes';
import CatalogRoute from '../../../../app/(app)/curriculum';
import { AskAiTrigger } from '../ask-ai-trigger';
import { dockPreferenceKey } from '../study-tools';
import { tutorLastConversationKey } from '../tutor-api';
import { TutorConversationScreen } from '../tutor-conversation-screen';
import { TutorHistoryScreen } from '../tutor-history-screen';
import { TutorProvider } from '../tutor-provider';

let mockPath = '/learn';
let mockSegments = ['(app)', '(tabs)', 'learn'];
let mockOwner: string | undefined = 'learner';
const mockConversationId = '30000000-0000-4000-8000-000000000001';
const mockRouter = { dismissTo: jest.fn(), navigate: jest.fn(), push: jest.fn(), replace: jest.fn(), canGoBack: () => false };
const cacheList: QueryClient[] = [];

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined), removeItem: jest.fn(async () => undefined),
}));
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/features/account/learner-gate', () => ({
  useOptionalLearnerGate: () => mockOwner
    ? { status: 'ready', onboarded: true, me: { id: mockOwner }, profile: {} }
    : { status: 'loading', onboarded: false },
}));
jest.mock('@/components/navigation/modern-tab-bar', () => ({ getTabBarSizing: () => ({ height: 100 }) }));
jest.mock('@/features/entitlement/upgrade-prompt-sheet', () => ({ UpgradePromptSheet: () => null }));
jest.mock('@/components/ui/screen', () => ({ Screen: ({ children }: PropsWithChildren) => children }));
jest.mock('expo-image', () => ({ Image: 'ImageFixture' }));
jest.mock('@/features/lexicon/use-pronunciation-playback', () => ({
  usePronunciationPlayback: () => ({
    currentId: null,
    isLoading: false,
    isPlaying: false,
    error: null,
    selected: null,
    toggle: jest.fn(),
  }),
}));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ conversationId: mockConversationId }),
  usePathname: () => mockPath, useSegments: () => mockSegments, useRouter: () => mockRouter,
  useFocusEffect: (fn: () => void) => jest.requireActual('react').useEffect(fn, [fn]),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({
  i18n: { resolvedLanguage: 'vi', language: 'vi' }, t: (key: string) => key,
}) }));
jest.mock('@/providers/AppThemeProvider', () => {
  const { getSemanticTheme } = require('@/theme');
  const theme = { mode: 'dark', colors: getSemanticTheme('dark') };
  return { useAppTheme: () => theme, useOptionalAppTheme: () => theme };
});

function wrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false, gcTime: 0 } },
  });
  cacheList.push(client);
  return function Wrapper({ children }: PropsWithChildren) {
    return <SafeAreaProvider initialMetrics={{
      frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 42, bottom: 24, left: 0, right: 0 },
    }}>
      <QueryClientProvider client={client}>{children}<PortalHost /></QueryClientProvider>
    </SafeAreaProvider>;
  };
}

beforeEach(() => {
  mockPath = '/learn';
  mockSegments = ['(app)', '(tabs)', 'learn'];
  mockOwner = 'learner';
  jest.clearAllMocks();
  jest.mocked(useKeyboardState).mockReturnValue(false as never);
  jest.mocked(useApiClient).mockReturnValue({ request: jest.fn() });
});
afterEach(() => cacheList.splice(0).forEach(cache => cache.clear()));

it('snaps a fast drag to the nearest safe edge without also opening the menu', async () => {
  const screen = await render(<TutorProvider />, { wrapper: wrapper() });
  await act(async () => {
    fireGestureHandler<PanGesture>(getByGestureTestId('study-tools-handle'), [
      { state: State.BEGAN, translationX: 0, translationY: 0 },
      { state: State.ACTIVE, translationX: -12, translationY: -4 },
      { state: State.END, translationX: -2000, translationY: -2000 },
    ]);
  });
  await waitFor(() => expect(AsyncStorage.setItem).toHaveBeenCalledWith(dockPreferenceKey, JSON.stringify({
    side: 'left', fraction: 0,
  })));
  expect(screen.queryByTestId('study-tools-menu')).toBeNull();
  expect(screen.queryByTestId('study-tools-edge')).toBeNull();
  expect(screen.getByTestId('study-tools-tab')).toHaveStyle({ width: 18, height: 38 });
  expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
  await screen.unmount();
});

it('lets the OS cancel a swipe without saving the provisional position or opening a menu', async () => {
  const screen = await render(<TutorProvider />, { wrapper: wrapper() });
  await act(async () => {
    fireGestureHandler<PanGesture>(getByGestureTestId('study-tools-handle'), [
      { state: State.BEGAN, translationX: 0, translationY: 0 },
      { state: State.ACTIVE, translationX: -180, translationY: 10 },
      { state: State.CANCELLED, translationX: -2000, translationY: 120 },
    ]);
  });
  expect(screen.getByLabelText('studyTools.open')).toBeTruthy();
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  expect(screen.queryByTestId('study-tools-menu')).toBeNull();
  await screen.unmount();
});

it('opens as a compact translucent icon rail, keeps open across tool usage and route hops, and bridges cutout insets', async () => {
  const screen = await render(<TutorProvider />, { wrapper: wrapper() });
  expect(screen.queryByTestId('study-tools-edge')).toBeNull();
  expect(screen.getByTestId('study-tools-tab')).toHaveStyle({ width: 18, height: 38 });
  expect(screen.getAllByRole('button', { name: 'studyTools.open' })).toHaveLength(1);
  await fireEvent(screen.getByLabelText('studyTools.open'), 'accessibilityAction', { nativeEvent: { actionName: 'flip' } });
  await fireEvent.press(screen.getByLabelText('studyTools.open'));
  expect(screen.getByTestId('study-tools-menu')).toHaveStyle({ left: 6, width: 40 });
  expect(screen.queryByText('chat.askAi')).toBeNull();
  expect(screen.queryByText('studyTools.lookup')).toBeNull();
  expect(screen.getByRole('button', { name: 'chat.askAi' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'studyTools.lookup' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'rewards.missions' })).toBeTruthy();
  // Navigating to a dock-less route and returning keeps both side and expanded state intact.
  mockSegments = ['(app)', 'settings'];
  mockPath = '/settings';
  await screen.rerender(<TutorProvider />);
  expect(screen.queryByTestId('study-tools-menu')).toBeNull();
  mockSegments = ['(app)', '(tabs)', 'learn'];
  mockPath = '/learn';
  await screen.rerender(<TutorProvider />);
  expect(screen.getByTestId('study-tools-menu')).toHaveStyle({ left: 6, width: 40 });
  await fireEvent.press(screen.getByRole('button', { name: 'studyTools.close' }));
  expect(screen.queryByTestId('study-tools-menu')).toBeNull();
  expect(screen.getByLabelText('studyTools.open')).toBeTruthy();
  await screen.unmount();

  jest.mocked(AsyncStorage.getItem).mockResolvedValueOnce(JSON.stringify({ side: 'left', fraction: 0.5 }));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false, gcTime: 0 } },
  });
  cacheList.push(client);
  const cutoutScreen = await render(
    <SafeAreaProvider initialMetrics={{
      frame: { x: 0, y: 0, width: 844, height: 390 }, insets: { top: 0, bottom: 21, left: 47, right: 0 },
    }}>
      <QueryClientProvider client={client}><TutorProvider /><PortalHost /></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await waitFor(() => expect(cutoutScreen.getByTestId('study-tools-edge')).toHaveStyle({ left: 0, height: 38, width: 49 }));
  const lip = cutoutScreen.getByTestId('study-tools-edge-tap');
  expect(lip.props.accessible).toBe(false);
  expect(cutoutScreen.getAllByRole('button', { name: 'studyTools.open' })).toHaveLength(1);
  await fireEvent.press(lip);
  expect(cutoutScreen.queryByTestId('study-tools-edge')).toBeNull();
  expect(cutoutScreen.getByTestId('study-tools-menu')).toHaveStyle({ left: 47, width: 40 });
  await cutoutScreen.unmount();
});

it('moves via accessibility actions without dragging, and hides while typing, inside a modal, or on a restricted route', async () => {
  const screen = await render(<TutorProvider />, { wrapper: wrapper() });
  await fireEvent(screen.getByLabelText('studyTools.open'), 'accessibilityAction', { nativeEvent: { actionName: 'flip' } });
  expect(AsyncStorage.setItem).toHaveBeenCalledWith(dockPreferenceKey, JSON.stringify({ side: 'left', fraction: 0.66 }));
  await fireEvent(screen.getByLabelText('studyTools.open'), 'accessibilityAction', { nativeEvent: { actionName: 'up' } });
  expect(AsyncStorage.setItem).toHaveBeenCalledTimes(2);
  jest.mocked(useKeyboardState).mockReturnValue(true as never);
  await screen.rerender(<TutorProvider />);
  expect(screen.queryByTestId('study-tools-menu')).toBeNull();
  expect(screen.queryByLabelText('studyTools.open')).toBeNull();
  jest.mocked(useKeyboardState).mockReturnValue(false as never);
  await screen.rerender(<TutorProvider><Sheet open title="Blocked" onClose={jest.fn()}>{null}</Sheet></TutorProvider>);
  expect(screen.queryByLabelText('studyTools.open')).toBeNull();
  mockSegments = ['(app)', 'toeic-session'];
  mockPath = '/toeic-session';
  await screen.rerender(<TutorProvider />);
  expect(screen.queryByLabelText('studyTools.open')).toBeNull();
  mockSegments = ['(app)', '(tabs)', 'learn'];
  mockOwner = undefined;
  await screen.rerender(<TutorProvider />);
  expect(screen.queryByLabelText('studyTools.open')).toBeNull();
  await screen.unmount();
});

it('keeps path rows clear and opens both tools from the catalog header, then restores the movable dock', async () => {
  mockPath = '/curriculum';
  mockSegments = ['(app)', 'curriculum', 'index'];
  const pathId = '00000000-0000-4000-8000-000000000604';
  const request = jest.fn(async (url: string) => {
    if (url.endsWith('/curriculum/paths')) return [{
      id: pathId, name: 'Chinh phục TOEIC 800+', level: 'B2', requiredItems: 22,
      locked: false, enrollmentStatus: null, coverUrl: null,
    }];
    if (url.endsWith('/entitlements')) return { entitlements: [] };
    throw new Error('Unexpected request: ' + url);
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const screen = await render(<TutorProvider><CatalogRoute /></TutorProvider>, { wrapper: wrapper() });
  try {
    await screen.findByText('Chinh phục TOEIC 800+');
    expect(screen.queryByLabelText('studyTools.open')).toBeNull();
    expect(screen.queryByTestId('study-tools-edge')).toBeNull();
    expect(AsyncStorage.getItem).not.toHaveBeenCalledWith(dockPreferenceKey);
    await fireEvent.press(screen.getByRole('button', { name: 'studyTools.lookup' }));
    await screen.findByLabelText('lexicon.searchLabel');
    await fireEvent.press(screen.getByLabelText('common:actions.close'));
    await waitFor(() => expect(screen.queryByLabelText('lexicon.searchLabel')).toBeNull());
    await fireEvent.press(screen.getByRole('button', { name: 'chat.askAi' }));
    await screen.findByLabelText('chat.question');
    expect(request.mock.calls.some(([url]) => url.endsWith('/ask'))).toBe(false);
    await fireEvent.press(screen.getByLabelText('common:actions.close'));
    await waitFor(() => expect(screen.queryByLabelText('chat.question')).toBeNull());
    await fireEvent.press(screen.getByText('Chinh phục TOEIC 800+'));
    expect(mockRouter.push).toHaveBeenCalledWith(expect.objectContaining({ params: { pathId } }));
    mockPath = '/curriculum/' + pathId;
    mockSegments = ['(app)', 'curriculum', '[pathId]'];
    await screen.rerender(<TutorProvider />);
    expect(await screen.findByLabelText('studyTools.open')).toBeTruthy();
    expect(AsyncStorage.getItem).toHaveBeenCalledWith(dockPreferenceKey);
  } finally {
    await screen.unmount();
  }
});

it('uses the compact dictionary with per-learner recents and opens selected entry inline inside the sheet', async () => {
  const request = jest.fn(async (url: string) => {
    if (url.includes('/lexicon/search')) {
      return { results: [hit({ entryId: 'selected', headword: 'go' })], hasMore: false };
    }
    if (url.includes('/lexicon/selected')) {
      return entry({ id: 'selected' });
    }
    if (url.includes('/vocabulary/saved-items/status')) {
      return { savedKeys: [], cardIdByKey: {} };
    }
    return {};
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const screen = await render(<TutorProvider />, { wrapper: wrapper() });
  await fireEvent.press(screen.getByLabelText('studyTools.open'));
  await fireEvent.press(screen.getByRole('button', { name: 'studyTools.lookup' }));
  const input = await screen.findByLabelText('lexicon.searchLabel');
  expect(screen.queryByText('lexicon.startDescription')).toBeNull();
  expect(AsyncStorage.getItem).toHaveBeenCalledWith('lyreo:lexicon:recent-searches:learner');
  expect(request).not.toHaveBeenCalled();
  await fireEvent.changeText(input, 'went');
  await fireEvent(input, 'submitEditing');
  await fireEvent.press(await screen.findByText('go'));
  expect(mockRouter.push).not.toHaveBeenCalled();
  expect(await screen.findByText('di chuyển')).toBeTruthy();
  expect(AsyncStorage.setItem).toHaveBeenCalledWith('lyreo:lexicon:recent-searches:learner', '["went"]');
  await fireEvent.press(screen.getByRole('button', { name: 'lexicon.back' }));
  expect(await screen.findByDisplayValue('went')).toBeTruthy();
  expect(screen.getByText('go')).toBeTruthy();
  await screen.unmount();
});

it('remembers the previous conversation when reopening Ask AI, switches history inline, and clears on New Conversation', async () => {
  const sent: unknown[] = [];
  const request = jest.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('entitlements')) return { entitlements: [] };
    if (url.endsWith('/ask')) {
      sent.push(JSON.parse(String(init?.body)));
      return { conversationId: 'topic', messageId: 'reply', answer: 'Example', remainingQuota: 3 };
    }
    if (url.includes('/chat/conversations?')) {
      return {
        items: [{
          id: 'history-1',
          title: 'Grammar review',
          updatedAt: new Date().toISOString(),
          lastMessagePreview: 'Past simple vs present perfect',
          messageCount: 2,
        }],
        page: 0,
        hasMore: false,
      };
    }
    if (url.endsWith('/conversations/history-1')) {
      return {
        conversation: { id: 'history-1', title: 'Grammar review' },
        messages: [
          { id: 'h-u1', role: 'USER', content: 'Explain tenses' },
          { id: 'h-a1', role: 'ASSISTANT', content: 'Loaded from inline history' },
        ],
      };
    }
    if (url.endsWith('/conversations/topic')) {
      return {
        conversation: { id: 'topic', title: 'Words' },
        messages: [
          { id: 'u1', role: 'USER', content: 'chat.suggestions.words' },
          { id: 'reply', role: 'ASSISTANT', content: 'Example' },
        ],
      };
    }
    return { messages: [] };
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const screen = await render(<TutorProvider />, { wrapper: wrapper() });
  await fireEvent.press(screen.getByLabelText('studyTools.open'));
  await fireEvent.press(screen.getByRole('button', { name: 'chat.askAi' }));
  await fireEvent.press(await screen.findByText('chat.suggestions.words'));
  expect(sent).toHaveLength(0);
  await fireEvent.press(screen.getByLabelText('chat.send'));
  await screen.findByText('Example');
  expect(sent).toEqual([{ question: 'chat.suggestions.words' }]);
  expect(AsyncStorage.setItem).toHaveBeenCalledWith(tutorLastConversationKey('learner'), 'topic');
  await fireEvent.press(screen.getByLabelText('common:actions.close'));
  // Closing the tool sheet must restore the dock still expanded until explicitly closed.
  expect(await screen.findByTestId('study-tools-menu')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'chat.askAi' }));
  // Reopening Ask AI restores the previous conversation instead of resetting to a blank chat.
  expect(await screen.findByText('Example')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('chat.question'), 'Unsent question');
  await fireEvent.press(screen.getByText('chat.openHistory'));
  await fireEvent.press(await screen.findByText('chat.tutor'));
  expect(screen.getByDisplayValue('Unsent question')).toBeTruthy();
  await fireEvent.press(screen.getByText('chat.openHistory'));
  expect(await screen.findByText('Grammar review')).toBeTruthy();
  await fireEvent.press(screen.getByText('Grammar review'));
  expect(await screen.findByText('Loaded from inline history')).toBeTruthy();
  expect(AsyncStorage.setItem).toHaveBeenCalledWith(tutorLastConversationKey('learner'), 'history-1');
  await fireEvent.press(await screen.findByText('chat.newConversation'));
  expect(AsyncStorage.removeItem).toHaveBeenCalledWith(tutorLastConversationKey('learner'));
  await screen.findByText('chat.welcome');
  await screen.unmount();
});

it('opens quick missions from the dock and auto-closes the missions sheet on action navigation', async () => {
  const request = jest.fn(async (url: string) => {
    if (url.endsWith('/gamification/missions')) {
      return [{
        missionId: 'm-daily',
        periodKey: '2026-12-14',
        recurrence: 'DAILY',
        title: 'Daily lesson',
        metric: 'LESSON_COMPLETED',
        progress: 0,
        target: 1,
        completed: false,
        claimed: false,
        xpReward: 20,
        diamondReward: 5,
        periodEndsAt: '2099-01-01T00:00:00Z',
      }];
    }
    if (url.endsWith('entitlements')) return { entitlements: [] };
    return {};
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const screen = await render(<TutorProvider />, { wrapper: wrapper() });
  await fireEvent.press(screen.getByLabelText('studyTools.open'));
  await fireEvent.press(screen.getByRole('button', { name: 'rewards.missions' }));
  await screen.findByText('Daily lesson');
  await fireEvent.press(screen.getByRole('button', { name: 'rewards.goLessons' }));
  expect(mockRouter.navigate).toHaveBeenCalledWith(APP_ROUTES.tabs.learn);
  await waitFor(() => expect(screen.queryByText('Daily lesson')).toBeNull());
  await screen.unmount();
});

it('keeps scoped review entry without a global dock, and detaches its excerpt before retrying under a fresh key', async () => {
  mockSegments = ['(app)', 'grammar-session'];
  mockPath = '/grammar-session';
  const attempts: { key?: string; payload: unknown }[] = [];
  const request = jest.fn(async (url: string, init?: { idempotencyKey?: string; body?: string }) => {
    if (url.endsWith('entitlements')) return { entitlements: [] };
    if (url.endsWith('/ask')) {
      attempts.push({ key: init?.idempotencyKey, payload: JSON.parse(String(init?.body)) });
      if (attempts.length === 1) throw new ApiError({ kind: 'timeout' });
      return { conversationId: 'topic', messageId: 'reply', answer: 'Explanation', remainingQuota: 2 };
    }
    return { messages: [] };
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const screen = await render(<TutorProvider>
    <AskAiTrigger context={{ sourceType: 'grammar_question', title: 'Question 2',
      excerpt: 'They go to work.', sourceId: 'private', metadata: { hidden: 'never send' } }} />
  </TutorProvider>, { wrapper: wrapper() });
  expect(screen.queryByLabelText('studyTools.open')).toBeNull();
  await fireEvent.press(screen.getByText('chat.askAi'));
  await screen.findByText('They go to work.');
  await fireEvent.changeText(screen.getByLabelText('chat.question'), 'Why?');
  await fireEvent.press(screen.getByLabelText('chat.send'));
  await screen.findByText('chat.timeout');
  expect(attempts[0].payload).toEqual({ question: 'Why?', title: 'Question 2',
    context: { sourceType: 'grammar_question', title: 'Question 2', excerpt: 'They go to work.' } });
  await fireEvent.press(screen.getByLabelText('chat.detach'));
  await fireEvent.press(screen.getByLabelText('chat.send'));
  await screen.findByText('Explanation');
  expect(attempts[1].key).not.toBe(attempts[0].key);
  expect(attempts[1].payload).toEqual({ question: 'Why?' });
  mockPath = '/toeic-session';
  await screen.rerender(<TutorProvider />);
  expect(screen.queryByText('Explanation')).toBeNull();
  await screen.unmount();
});

it('searches loaded history only, de-duplicates pages, and opens the right conversation', async () => {
  const first = { id: 'first', title: 'Word forms', updatedAt: new Date().toISOString(), lastMessagePreview: 'Suffixes', messageCount: 2 };
  const second = { ...first, id: 'second', title: 'Grammar', lastMessagePreview: 'Past participles' };
  const request = jest.fn(async (url: string) => url.includes('page=0') ? { items: [first], page: 0, hasMore: true }
    : { items: [first, second], page: 1, hasMore: false });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const screen = await render(<TutorHistoryScreen />, { wrapper: wrapper() });
  await screen.findByText(first.title);
  await fireEvent.changeText(screen.getByLabelText('chat.historySearch'), 'PARTICIPLE');
  expect(screen.getByText('chat.noMatch')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByText('chat.loadMore'));
  await screen.findByText(second.title);
  await fireEvent.press(screen.getByLabelText('chat.clearSearch'));
  expect(screen.getAllByText(first.title)).toHaveLength(1);
  await fireEvent.press(screen.getByText(second.title));
  expect(mockRouter.push).toHaveBeenCalledWith(buildTutorConversationRoute('second'));
  await screen.unmount();
});

it('renames the selected conversation and only deletes it after confirmation with the updated title', async () => {
  const initial = { id: mockConversationId, title: 'Word forms', updatedAt: new Date().toISOString(), messageCount: 2 };
  const edits: string[] = [];
  const request = jest.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('entitlements')) return { entitlements: [] };
    if (url !== '/api/v1/chat/conversations/' + mockConversationId) throw new Error(url);
    if (init?.method === 'PATCH') {
      edits.push(init.method);
      return { ...initial, ...JSON.parse(String(init.body)) };
    }
    if (init?.method === 'DELETE') {
      edits.push(init.method);
      return undefined;
    }
    return { conversation: initial, messages: [{ id: 'reply', role: 'ASSISTANT', content: 'Reference' }] };
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const screen = await render(<TutorConversationScreen />, { wrapper: wrapper() });
  await fireEvent.press(await screen.findByLabelText('chat.rename'));
  await fireEvent.changeText(await screen.findByLabelText('chat.conversationTitle'), '  Nouns  ');
  await fireEvent.press(screen.getByText('common:actions.save'));
  await screen.findByText('Nouns');
  expect(edits).toEqual(['PATCH']);
  await fireEvent.press(screen.getByLabelText('chat.delete'));
  await screen.findByText('chat.deleteConfirm');
  // A modal hides the underlying conversation title from assistive technology.
  expect(screen.getByText('Nouns')).toBeTruthy();
  expect(edits).toEqual(['PATCH']);
  await fireEvent.press(screen.getByText('chat.delete'));
  await waitFor(() => expect(mockRouter.dismissTo).toHaveBeenCalledWith(APP_ROUTES.tutor));
  expect(edits).toEqual(['PATCH', 'DELETE']);
  await screen.unmount();
});
