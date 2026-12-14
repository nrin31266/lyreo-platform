import { useState, type PropsWithChildren } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PortalHost } from '@rn-primitives/portal';
import { useApiClient } from '@/api/api-provider';
import { VocabularyPracticeScreen } from '../vocabulary-practice-screen';
import { VocabularyHistoryScreen } from '../vocabulary-history-screen';
import { PracticeQuestionCard } from '../components/practice-question-card';
import { PracticeModeStrip } from '../components/practice-mode-strip';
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
        secondaryPrompt: 'An English definition that gives away the answer',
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
        correctAnswer: 'A',
        meaningVi: 'quả táo',
        definitionEn: 'An English definition that gives away the answer',
        example: 'I put an apple in my bag.',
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
  expect(view.queryByText('An English definition that gives away the answer')).toBeNull();
  await fireEvent.press(view.getByText('quả táo'));

  await waitFor(() => expect(view.getByText('vocabularyPractice.correctBadge')).toBeTruthy());
  expect(view.getByRole('radio', { name: 'A. quả táo', checked: true, disabled: true })).toBeTruthy();
  expect(view.getAllByText('quả táo')).toHaveLength(1);
  expect(view.getByText('An English definition that gives away the answer')).toBeTruthy();
  expect(view.getByText('I put an apple in my bag.')).toBeTruthy();
  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.save' }));
  await waitFor(() => expect(request.mock.calls.some(([path]) => path.endsWith('/saved-items'))).toBe(true));
  const [, save] = request.mock.calls.find(([path]) => path.endsWith('/saved-items'))!;
  expect(JSON.parse(save!.body as string)).toMatchObject({ term: 'apple', meaningVi: 'quả táo' });

  // Advance to question 2 and finish session (triggers unanswered confirmation dialog since Q2 is unanswered)
  await fireEvent.press(view.getByRole('button', { name: 'vocabularyPractice.next' }));
  await waitFor(() => expect(view.getByText('màu đỏ')).toBeTruthy());
  await fireEvent.press(view.getByRole('button', { name: 'vocabularyPractice.submit' }));
  await waitFor(() => expect(view.getByText('vocabularyPractice.submitConfirmTitle')).toBeTruthy());
  await fireEvent.press(view.getAllByRole('button', { name: 'vocabularyPractice.submit' }).at(-1)!);

  await waitFor(() => expect(view.getByText('vocabularyPractice.summaryTitle')).toBeTruthy());
  expect(view.getByText('vocabularyPractice.retryWrongWords(count=1)')).toBeTruthy();
  expect(view.getByText('vocabularyPractice.modeBreakdown')).toBeTruthy();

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

it('can edit a later missing-letter slot first and then paste the whole word', async () => {
  const request = jest.fn(async () => unit());
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { Wrapper } = harness();
  const question = { ...makeSession().questions[0], mode: 'MISSING_LETTERS' as const,
    prompt: 'quả táo', options: null, maskedTerm: 'a_p_e', blankPositions: [1, 3] };
  function EditableQuestion() {
    const [answer, onChangeAnswer] = useState('');
    return <PracticeQuestionCard question={question} answer={answer} disabled={false} onChangeAnswer={onChangeAnswer} />;
  }
  const screen = await render(<Wrapper><EditableQuestion /></Wrapper>);
  const label = 'vocabularyPractice.missingOnly(count=2)';
  await fireEvent.press(screen.getByLabelText('vocabularyPractice.missingSlot(number=2)'));
  expect(screen.getByLabelText(label)).toHaveProp('selection', { start: 1, end: 2 });
  expect(screen.getByLabelText(label)).toHaveProp('maxLength', 2);
  await fireEvent.changeText(screen.getByLabelText(label), '_l');
  expect(screen.getByLabelText(label)).toHaveProp('value', '_l');
  await fireEvent.press(screen.getByRole('button', { name: 'vocabularyPractice.pasteWholeWord(count=2)' }));
  await fireEvent.changeText(screen.getByLabelText('vocabularyPractice.pasteWholeWord(count=2)'), 'apple');
  expect(screen.getByLabelText(label)).toHaveProp('value', 'pl');
  await screen.unmount();
});

it('locks a resumed practice session at its deadline without waiting for another interaction', async () => {
  jest.useFakeTimers();
  try {
    const session = makeSession({ expiresAt: new Date(Date.now() + 2500).toISOString() });
    const request = jest.fn(async (path: string) => path.endsWith(SESSION_ID) ? session : unit());
    jest.mocked(useApiClient).mockReturnValue({ request: request as never });
    const { Wrapper } = harness();
    const screen = await render(
      <Wrapper><VocabularyPracticeScreen launch={{ kind: 'RESUME', sessionId: SESSION_ID }} /></Wrapper>,
    );
    expect(await screen.findByText('apple')).toBeTruthy();
    await act(async () => { jest.advanceTimersByTime(2500); });
    expect(screen.getByText('vocabularyPractice.expiredTitle')).toBeTruthy();
    expect(screen.queryByText('apple')).toBeNull();
    await screen.unmount();
  } finally {
    jest.useRealTimers();
  }
});

it('switches mode in-place inside active OPEN session via PUT /mode without creating duplicate sessions', async () => {
  const initialSession = makeSession();
  const switchedSession = makeSession({
    mode: 'CHOOSE_MEANING',
    revision: 2,
    questions: [initialSession.questions[0]!],
  });
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    if (path.endsWith(`/sessions/${SESSION_ID}/mode`) && init?.method === 'PUT') {
      return switchedSession;
    }
    if (path.endsWith(`/sessions/${SESSION_ID}`)) return initialSession;
    if (path.startsWith('/api/v1/vocabulary/units/')) return unit();
    throw new Error(`Unexpected request: ${init?.method ?? 'GET'} ${path}`);
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });

  const { Wrapper } = harness();
  const screen = await render(
    <Wrapper>
      <VocabularyPracticeScreen launch={{ kind: 'RESUME', sessionId: SESSION_ID }} />
    </Wrapper>,
  );

  await waitFor(() => expect(screen.getByText('apple')).toBeTruthy());
  await fireEvent.press(screen.getByLabelText('vocabularyHub.switchModeTitle'));
  await waitFor(() => expect(screen.getByText('vocabularyStudy.modes.CHOOSE_MEANING')).toBeTruthy());
  await fireEvent.press(screen.getByText('vocabularyStudy.modes.CHOOSE_MEANING'));

  await waitFor(() => {
    expect(
      request.mock.calls.some(
        ([path, init]) =>
          path === `/api/v1/vocabulary/sessions/${SESSION_ID}/mode` &&
          (init as RequestInit | undefined)?.method === 'PUT',
      ),
    ).toBe(true);
  });
  expect(request.mock.calls.filter(([path, init]) => path.endsWith('/sessions') && (init as RequestInit | undefined)?.method === 'POST')).toHaveLength(0);
  expect(mockReplace).not.toHaveBeenCalled();
  await screen.unmount();
});

it('PracticeModeStrip on PACK ignores unit OPEN sessions and PracticeResumeBanner can discard drafts', async () => {
  const unitOpenSummary = {
    id: SESSION_ID,
    packId,
    unitId,
    unitTitle: 'A1 · 01',
    mode: 'CHOOSE_WORD' as const,
    status: 'OPEN' as const,
    questionCount: 5,
    answeredCount: 0,
    correctCount: 0,
    accuracyPercent: 0,
    expiresAt: new Date(Date.now() + 7200_000).toISOString(),
    createdAt: new Date().toISOString(),
    submittedAt: null,
  };
  let items = [unitOpenSummary];
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    if (path === `/api/v1/vocabulary/sessions/${SESSION_ID}` && init?.method === 'DELETE') {
      items = [];
      return undefined;
    }
    if (path.startsWith('/api/v1/vocabulary/sessions')) {
      return { items, page: 0, size: 3, total: items.length, hasMore: false };
    }
    return {};
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });

  const { Wrapper } = harness();
  const strip = await render(
    <Wrapper>
      <PracticeModeStrip scope={{ type: 'PACK', id: packId }} availability={availability} />
    </Wrapper>,
  );
  await waitFor(() =>
    expect(request.mock.calls.some(([path]) => path.startsWith('/api/v1/vocabulary/sessions'))).toBe(true),
  );
  await fireEvent.press(strip.getByRole('button', { name: 'vocabularyHub.instantPractice' }));
  expect(request.mock.calls.some(([path, init]) => path.includes('/mode') && (init as RequestInit | undefined)?.method === 'PUT')).toBe(false);
  expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/(app)/vocabulary-practice' }));
  await strip.unmount();

  const banner = await render(
    <Wrapper>
      <PracticeResumeBanner unitId={unitId} />
    </Wrapper>,
  );
  await waitFor(() => expect(banner.getByLabelText('assessment.discardSession')).toBeTruthy());
  await fireEvent.press(banner.getByLabelText('assessment.discardSession'));
  await waitFor(() => expect(banner.getByText('assessment.discardConfirmTitle')).toBeTruthy());
  await fireEvent.press(banner.getByRole('button', { name: 'assessment.discardConfirmCta' }));
  await waitFor(() =>
    expect(
      request.mock.calls.some(
        ([path, init]) =>
          path === `/api/v1/vocabulary/sessions/${SESSION_ID}` &&
          (init as RequestInit | undefined)?.method === 'DELETE',
      ),
    ).toBe(true),
  );
  await banner.unmount();
});

it('returns cold mixed practice to its curriculum path instead of the vocabulary unit', async () => {
  const request = jest.fn(async () => unit());
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { Wrapper } = harness();
  const screen = await render(<Wrapper><VocabularyPracticeScreen launch={{
    kind: 'CREATE', input: { scope: { type: 'UNIT', id: unitId }, mode: 'MIXED', limit: 2 },
    curriculumContext: { pathId: 'path', itemId: 'step', contentType: 'VOCABULARY_REVIEW' },
  }} /></Wrapper>);
  await fireEvent.press(await screen.findByText('lexicon.back'));
  expect(mockReplace).toHaveBeenCalledWith({ pathname: '/(app)/curriculum/[pathId]', params: { pathId: 'path' } });
  await screen.unmount();
});
