import type { PropsWithChildren } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PortalHost } from '@rn-primitives/portal';
import { useApiClient } from '@/api/api-provider';
import { VocabularyPracticeScreen } from '../vocabulary-practice-screen';
import { VocabularyHistoryScreen } from '../vocabulary-history-screen';
import { PracticeResumeBanner } from '../components/practice-resume-banner';
import { unit, unitId, packId, entryId, availability } from './study-fixtures';
import type { StandardPracticeSession } from '../study-practice-types';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockDismissTo = jest.fn();

const mockStorage = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (k: string) => mockStorage.get(k) ?? null),
  setItem: jest.fn(async (k: string, v: string) => { mockStorage.set(k, v); }),
  removeItem: jest.fn(async (k: string) => { mockStorage.delete(k); }),
  getAllKeys: jest.fn(async () => [...mockStorage.keys()]),
  multiRemove: jest.fn(async (keys: string[]) => { keys.forEach((k) => mockStorage.delete(k)); }),
}));
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('react-native-reanimated/mock'),
  useReducedMotion: () => true,
}));
jest.mock('@/config/env', () => ({ getMobileEnv: () => ({ coreApiUrl: 'http://10.0.2.2:8080' }) }));
jest.mock('@/features/account/learner-gate', () => ({
  useOptionalLearnerGate: () => ({ status: 'ready', me: { id: 'learner-1' } }),
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    dismissTo: mockDismissTo,
    canGoBack: () => false,
    back: jest.fn(),
  }),
  useNavigation: () => ({ dispatch: jest.fn() }),
  useFocusEffect: (fn: () => void) => jest.requireActual('react').useEffect(fn, [fn]),
}));
jest.mock('expo-router/react-navigation', () => ({
  usePreventRemove: jest.fn(),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, args?: Record<string, unknown>) => {
      if (!args) return key;
      const suffix = Object.entries(args)
        .map(([k, v]) => `${k}=${String(v)}`)
        .join(',');
      return `${key}(${suffix})`;
    },
    i18n: { language: 'vi', resolvedLanguage: 'vi' },
  }),
}));
jest.mock('@/components/ui/screen', () => ({ Screen: ({ children }: PropsWithChildren) => children }));
jest.mock('@/providers/AppThemeProvider', () => ({
  useAppTheme: () => ({ colors: {} }),
  useOptionalAppTheme: () => ({ colors: {} }),
}));
jest.mock('@/features/entitlement/use-entitlements', () => ({
  useEntitlements: () => ({
    isLoading: false,
    isError: false,
    getFeature: () => ({ featureKey: 'vocabulary.plus-packs', granted: true, lockReason: null }),
    refetch: jest.fn(),
  }),
}));
jest.mock('../use-vocabulary-audio', () => ({
  useVocabularyAudio: () => ({
    canPlay: true,
    toggle: jest.fn(),
    playPronunciation: jest.fn(),
    stop: jest.fn(),
    isLoading: false,
    isPlaying: false,
    currentSlot: null,
    error: null,
    rate: 1,
    setRate: jest.fn(),
  }),
}));
jest.mock('@/media/auth-image', () => ({
  AuthImage: () => null,
}));

const SESSION_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const Q1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const Q2 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function makeSession(overrides?: Partial<StandardPracticeSession>): StandardPracticeSession {
  return {
    id: SESSION_ID,
    packId,
    unitId,
    unitTitle: 'A1 · 01',
    mode: 'MIXED',
    status: 'OPEN',
    revision: 1,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    submittedAt: null,
    questions: [
      {
        id: Q1,
        entryId,
        unitId,
        mode: 'CHOOSE_MEANING',
        prompt: 'apple',
        secondaryPrompt: '/ˈæp.əl/',
        pos: 'noun',
        ipaUk: '/ˈæp.əl/',
        ipaUs: null,
        audioId: null,
        ukAudioId: null,
        usAudioId: null,
        imageId: null,
        options: [
          { key: 'A', text: 'quả táo' },
          { key: 'B', text: 'quả chuối' },
        ],
        scrambledLetters: null,
        wordLengths: null,
        maskedTerm: '',
        blankPositions: null,
        clozeSentence: null,
        spanStart: null,
        spanEnd: null,
        exampleVi: null,
        checked: false,
        gaveUp: false,
      },
      {
        id: Q2,
        entryId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        unitId,
        mode: 'LETTER_SCRAMBLE',
        prompt: 'màu đỏ',
        secondaryPrompt: null,
        pos: 'adj',
        ipaUk: null,
        ipaUs: null,
        audioId: null,
        ukAudioId: null,
        usAudioId: null,
        imageId: null,
        options: null,
        scrambledLetters: ['d', 'r', 'e'],
        wordLengths: [3],
        maskedTerm: '***',
        blankPositions: null,
        clozeSentence: null,
        spanStart: null,
        spanEnd: null,
        exampleVi: null,
        checked: false,
        gaveUp: false,
      },
    ],
    answers: {},
    result: null,
    checkedFeedback: [],
    ...overrides,
  };
}

const clients: QueryClient[] = [];
function harness() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  clients.push(client);
  function Wrapper({ children }: PropsWithChildren) {
    return (
      <SafeAreaProvider
        initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 24, bottom: 24, left: 0, right: 0 } }}
      >
        <QueryClientProvider client={client}>
          {children}
          <PortalHost />
        </QueryClientProvider>
      </SafeAreaProvider>
    );
  }
  return { Wrapper };
}

beforeEach(() => {
  mockStorage.clear();
  jest.clearAllMocks();
});

afterEach(() => {
  clients.splice(0).forEach((c) => c.clear());
});

it('creates a MIXED session, lets learner answer MCQ and check, then submits to summary with retry wrong', async () => {
  const server = makeSession();
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    if (path === `/api/v1/vocabulary/units/${unitId}`) {
      return {
        ...unit(),
        modeAvailability: { ...availability, CHOOSE_MEANING: 5, MIXED: 5 },
      };
    }
    if (path.endsWith('/sessions') && init?.method === 'POST') {
      return server;
    }
    if (path.endsWith('/answers') && init?.method === 'PUT') {
      const body = JSON.parse(init.body as string);
      server.answers = { ...body.answers };
      server.revision += 1;
      return { ...server };
    }
    if (path.endsWith(`/questions/${Q1}/check`)) {
      server.questions[0].checked = true;
      server.revision += 1;
      const fb = {
        questionId: Q1,
        entryId,
        unitId,
        prompt: 'apple',
        baseTerm: 'apple',
        learnerAnswer: 'A',
        correctAnswer: 'quả táo',
        correct: true,
        hintsUsed: 0,
        gaveUp: false,
      };
      server.checkedFeedback = [fb];
      return { ...fb, revision: server.revision };
    }
    if (path.endsWith('/submit')) {
      server.status = 'SUBMITTED';
      server.submittedAt = new Date().toISOString();
      server.result = {
        correctCount: 1,
        totalCount: 2,
        accuracyPercent: 50,
        questions: [
          server.checkedFeedback[0],
          {
            questionId: Q2,
            entryId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
            unitId,
            prompt: 'màu đỏ',
            baseTerm: 'red',
            learnerAnswer: null,
            correctAnswer: 'red',
            correct: false,
            hintsUsed: 0,
            gaveUp: false,
          },
        ],
      };
      return { ...server };
    }
    return server;
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });

  const { Wrapper } = harness();
  const view = await render(
    <Wrapper>
      <VocabularyPracticeScreen
        launch={{
          kind: 'CREATE',
          input: {
            scope: { type: 'UNIT', id: unitId },
            mode: 'MIXED',
            limit: 2,
          },
        }}
      />
    </Wrapper>,
  );

  await waitFor(() => expect(view.getByRole('button', { name: 'vocabularyPractice.start' })).toBeTruthy());
  await fireEvent.press(view.getByRole('button', { name: 'vocabularyPractice.start' }));

  await waitFor(() => expect(view.getByText('apple')).toBeTruthy());
  await fireEvent.press(view.getByText('quả táo'));
  await fireEvent.press(view.getByRole('button', { name: 'vocabularyPractice.checkNow' }));

  await waitFor(() => expect(view.getByText('vocabularyPractice.correctBadge')).toBeTruthy());

  // Advance to question 2 and finish session (triggers unanswered confirmation dialog since Q2 is unanswered)
  await fireEvent.press(view.getByRole('button', { name: 'vocabularyPractice.next' }));
  await waitFor(() => expect(view.getByText('màu đỏ')).toBeTruthy());
  await fireEvent.press(view.getByRole('button', { name: 'vocabularyPractice.submit' }));
  await waitFor(() => expect(view.getByText('vocabularyPractice.submitConfirmTitle')).toBeTruthy());
  await fireEvent.press(view.getAllByRole('button', { name: 'vocabularyPractice.submit' }).at(-1)!);

  await waitFor(() => expect(view.getByText('vocabularyPractice.summaryTitle')).toBeTruthy());
  expect(view.getByText('vocabularyPractice.retryWrongWords(count=1)')).toBeTruthy();

  await fireEvent.press(view.getByRole('button', { name: 'vocabularyPractice.retryWrongWords(count=1)' }));
  expect(mockReplace).toHaveBeenCalledWith(
    expect.objectContaining({
      pathname: '/(app)/vocabulary-practice',
      params: expect.objectContaining({
        entryIds: JSON.stringify(['dddddddd-dddd-4ddd-8ddd-dddddddddddd']),
      }),
    }),
  );
  await view.unmount();
});

it('renders PracticeResumeBanner for open sessions and VocabularyHistoryScreen list', async () => {
  const openSummary = {
    id: SESSION_ID,
    packId,
    unitId,
    unitTitle: 'A1 · 01',
    mode: 'LISTEN_WRITE',
    status: 'OPEN',
    questionCount: 5,
    answeredCount: 2,
    correctCount: 1,
    accuracyPercent: 50,
    expiresAt: new Date(Date.now() + 7200_000).toISOString(),
    createdAt: new Date().toISOString(),
    submittedAt: null,
  };
  const request = jest.fn(async (path: string) => {
    if (path.startsWith('/api/v1/vocabulary/sessions')) {
      return {
        items: [openSummary],
        page: 0,
        size: 20,
        total: 1,
        hasMore: false,
      };
    }
    return {};
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });

  const { Wrapper } = harness();
  const banner = await render(
    <Wrapper>
      <PracticeResumeBanner unitId={unitId} />
    </Wrapper>,
  );
  await waitFor(() =>
    expect(banner.getByRole('button', { name: 'vocabularyPractice.resumeBannerCta' })).toBeTruthy(),
  );
  await fireEvent.press(banner.getByRole('button', { name: 'vocabularyPractice.resumeBannerCta' }));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/(app)/vocabulary-practice',
    params: { sessionId: SESSION_ID, unitId },
  });
  await banner.unmount();

  const history = await render(
    <Wrapper>
      <VocabularyHistoryScreen unitId={unitId} />
    </Wrapper>,
  );
  await waitFor(() => expect(history.getByText(/A1 · 01/)).toBeTruthy());
  await history.unmount();
});
