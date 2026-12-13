import { useState, type PropsWithChildren, type ReactElement } from 'react';
import { PortalHost } from '@rn-primitives/portal';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import GrammarSessionRouteScreen from '../../../../app/(app)/grammar-session';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useApiClient } from '@/api/api-provider';
import type { ApiClient } from '@/api/client';
import { ApiError } from '@/api/errors';
import { runRegisteredPurgeHandlers } from '@/api/purge-registry';
import type { AssessmentSessionView } from '@/features/assessment/assessment-types';
import { GrammarSessionScreen } from '../grammar-session-screen';

const mockBack = jest.fn();
const mockCanGoBack = jest.fn(() => false);
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockParams = jest.fn(() => ({ kind: 'difficulty', level: '3', limit: '2' }));

const mockValues = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key: string) => mockValues.get(key) ?? null),
  setItem: jest.fn(async (key: string, value: string) => {
    mockValues.set(key, value);
  }),
  removeItem: jest.fn(async (key: string) => {
    mockValues.delete(key);
  }),
  getAllKeys: jest.fn(async () => [...mockValues.keys()]),
  multiRemove: jest.fn(async (keys: string[]) => {
    for (const key of keys) mockValues.delete(key);
  }),
}));

const mockT = (key: string, args?: Record<string, unknown>): string => {
  const cleanKey = key.includes(':') ? key.split(':', 2)[1] : key;
  const ns = key.startsWith('common:') ? 'common' : 'mobile';
  const resources = require('@lyreo/i18n').mobileI18nResources.en[ns];
  const value = cleanKey.split('.').reduce((node: any, part: string) => node?.[part], resources) ?? key;
  return typeof value === 'string'
    ? value.replace(/\{\{(\w+)\}\}/g, (_: string, name: string) => String(args?.[name] ?? ''))
    : key;
};

jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('react-native-reanimated/mock'),
  useReducedMotion: () => true,
}));
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/config/env', () => ({ getMobileEnv: () => ({ coreApiUrl: 'http://local' }) }));
jest.mock('@/features/account/learner-gate', () => ({
  useOptionalLearnerGate: () => ({
    status: 'ready',
    me: { id: '10000000-0000-4000-8000-000000000001' },
  }),
}));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams(),
  useFocusEffect: (fn: () => void) => jest.requireActual('react').useEffect(fn, [fn]),
  useRouter: () => ({ back: mockBack, canGoBack: mockCanGoBack, push: mockPush, replace: mockReplace }),
}));
jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  NotificationFeedbackType: { Success: 'success' },
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: mockT, i18n: { language: 'en' } }),
}));
jest.mock('@/components/ui/screen', () => ({
  Screen: ({ children }: PropsWithChildren) => children,
}));
jest.mock('@/components/ui/mascot', () => ({
  Mascot: () => null,
}));
jest.mock('@/providers/AppThemeProvider', () => ({
  useAppTheme: () => ({ colors: {} }),
  useOptionalAppTheme: () => ({ colors: {} }),
}));
jest.mock('@/components/ui/dialog', () => ({
  Dialog: ({
    open,
    title,
    children,
    footer,
  }: PropsWithChildren<{ open: boolean; title: string; footer: React.ReactNode }>) => {
    const NativeText = require('react-native').Text;
    return open ? (
      <>
        <NativeText>{title}</NativeText>
        {children}
        {footer}
      </>
    ) : null;
  },
}));

const SESSION_ID = '90000000-0000-4000-8000-000000000001';
const TOPIC_ID = '90000000-0000-4000-8000-000000000002';
const Q1_ID = '90000000-0000-4000-8000-000000000011';
const Q2_ID = '90000000-0000-4000-8000-000000000012';

function makeOpenSession(revision = 1, answers: Record<string, string> = {}): AssessmentSessionView {
  return {
    id: SESSION_ID,
    domain: 'grammar',
    catalogId: TOPIC_ID,
    mode: 'PRACTICE',
    revision,
    status: 'OPEN',
    createdAt: '2026-12-08T00:00:00Z',
    expiresAt: '2026-12-09T00:00:00Z',
    title: 'Part 5 · Intermediate',
    questions: [
      {
        id: Q1_ID,
        itemId: Q1_ID,
        part: 0,
        number: 1,
        groupId: null,
        text: 'She ___ to work every day.',
        options: [
          { key: 'A', text: 'go' },
          { key: 'B', text: 'goes' },
        ],
        media: [],
        gapNumber: null,
        difficultyLevel: 2,
      },
      {
        id: Q2_ID,
        itemId: Q2_ID,
        part: 0,
        number: 2,
        groupId: null,
        text: 'The report ___ yesterday.',
        options: [
          { key: 'A', text: 'arrives' },
          { key: 'B', text: 'arrived' },
        ],
        media: [],
        gapNumber: null,
        difficultyLevel: 4,
      },
    ],
    groups: [],
    answers,
    result: null,
  };
}

function makeSubmittedSession(answers: Record<string, string>): AssessmentSessionView {
  const base = makeOpenSession(3, answers);
  const correctCount =
    (answers[Q1_ID] === 'B' ? 1 : 0) + (answers[Q2_ID] === 'B' ? 1 : 0);
  return {
    ...base,
    status: 'SUBMITTED',
    result: {
      listeningCorrect: 0,
      listeningTotal: 0,
      readingCorrect: 0,
      readingTotal: 0,
      correct: correctCount,
      total: 2,
      accuracyPercent: Math.round((correctCount * 100) / 2),
      listeningScaledScore: null,
      readingScaledScore: null,
      totalScaledScore: null,
      groups: [],
      questions: [
        {
          id: Q1_ID,
          itemId: Q1_ID,
          part: 0,
          number: 1,
          answer: answers[Q1_ID] ?? null,
          correctAnswer: 'B',
          correct: answers[Q1_ID] === 'B',
          explanationVi: 'Chủ ngữ số ít dùng động từ chia -es.',
          translationVi: 'Cô ấy đi làm mỗi ngày.',
          groupId: null,
          gapNumber: null,
          content: {
            title: 'She ___ to work every day.',
            kind: 'MCQ_SINGLE',
            options: [
              { key: 'A', text: 'go' },
              { key: 'B', text: 'goes' },
            ],
            correctOption: 'B',
            difficultyLevel: 2,
            explanationVi: 'Chủ ngữ số ít dùng động từ chia -es.',
            translationVi: 'Cô ấy đi làm mỗi ngày.',
            answerTranslationVi: 'goes = đi',
            vocabularyNote: 'work (n): công việc',
            transcriptEn: null,
            media: [],
            combinedTranslationVi: 'Bản dịch đầy đủ cho câu 1.',
          },
        },
        {
          id: Q2_ID,
          itemId: Q2_ID,
          part: 0,
          number: 2,
          answer: answers[Q2_ID] ?? null,
          correctAnswer: 'B',
          correct: answers[Q2_ID] === 'B',
          explanationVi: 'Có yesterday nên chia quá khứ đơn.',
          translationVi: 'Báo cáo đã đến hôm qua.',
          groupId: null,
          gapNumber: null,
          content: {
            title: 'The report ___ yesterday.',
            kind: 'MCQ_SINGLE',
            options: [
              { key: 'A', text: 'arrives' },
              { key: 'B', text: 'arrived' },
            ],
            correctOption: 'B',
            difficultyLevel: 4,
            explanationVi: 'Có yesterday nên chia quá khứ đơn.',
            translationVi: 'Báo cáo đã đến hôm qua.',
            answerTranslationVi: 'arrived = đã đến',
            vocabularyNote: 'report (n): báo cáo',
            transcriptEn: null,
            media: [],
            combinedTranslationVi: null,
          },
        },
      ],
    },
  };
}

const createdClients: QueryClient[] = [];

function renderWithQuery(node: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  createdClients.push(client);
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <QueryClientProvider client={client}>
        {node}
        <PortalHost />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

beforeEach(async () => {
  await runRegisteredPurgeHandlers();
  mockValues.clear();
  jest.clearAllMocks();
});

afterEach(() => {
  for (const client of createdClients.splice(0)) {
    client.clear();
  }
});

it('keeps a grammar attempt and its answer on an equivalent route render, but starts a new setup', async () => {
  const starts: string[] = [];
  const request = jest.fn(async (path: string, init?: { headers?: Record<string, string> }) => {
    if (path.includes('/grammar/difficulty-levels/')) {
      starts.push(init?.headers?.['Idempotency-Key'] ?? '');
      return { ...makeOpenSession(), id: starts.length === 1 ? SESSION_ID : TOPIC_ID };
    }
    if (path.endsWith('/answers')) return makeOpenSession(2, { [Q1_ID]: 'B' });
    throw new Error('Unexpected request: ' + path);
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as unknown as ApiClient['request'] });
  let refresh!: () => void;
  function RouteHost() {
    const [, setVersion] = useState(0);
    refresh = () => setVersion(version => version + 1);
    return <GrammarSessionRouteScreen />;
  }
  const screen = await renderWithQuery(<RouteHost />);
  await fireEvent.press(await screen.findByText('goes'));
  expect(await screen.findByText(/She goes to work every day\./)).toBeTruthy();
  expect(starts).toHaveLength(1);
  await act(async () => { refresh(); });
  expect(starts).toHaveLength(1);
  expect(screen.getByText(/She goes to work every day\./)).toBeTruthy();
  mockParams.mockReturnValue({ kind: 'difficulty', level: '4', limit: '2' });
  await act(async () => { refresh(); });
  expect(starts).toHaveLength(2);
  expect(starts[1]).not.toEqual(starts[0]);
  expect(request).toHaveBeenCalledWith('/api/v1/grammar/difficulty-levels/4/sessions', expect.anything());
});

it('creates a quiz, serializes answers via revision queue, flushes before submit, and shows full Review annotations', async () => {
  let serverRevision = 1;
  let serverAnswers: Record<string, string> = {};
  const putPayloads: Array<{ revision: number; answers: Record<string, string> }> = [];

  const request = jest.fn(async (path: string, init?: { method?: string; body?: string }) => {
    if (path === `/api/v1/grammar/difficulty-levels/3/sessions`) {
      return makeOpenSession(serverRevision, serverAnswers);
    }
    if (path === `/api/v1/assessment-sessions/${SESSION_ID}/answers` && init?.method === 'PUT') {
      const parsed = JSON.parse(init.body!) as { revision: number; answers: Record<string, string> };
      putPayloads.push(parsed);
      if (parsed.revision !== serverRevision) {
        throw new ApiError({
          kind: 'conflict',
          status: 409,
          code: 'STALE_REVISION',
          currentRevision: serverRevision,
        });
      }
      serverRevision += 1;
      serverAnswers = parsed.answers;
      return makeOpenSession(serverRevision, serverAnswers);
    }
    if (path === `/api/v1/assessment-sessions/${SESSION_ID}/submit` && init?.method === 'POST') {
      const parsed = JSON.parse(init.body!) as { revision: number };
      expect(parsed.revision).toBe(serverRevision);
      return makeSubmittedSession(serverAnswers);
    }
    throw new Error(`Unexpected request: ${init?.method ?? 'GET'} ${path}`);
  });

  jest.mocked(useApiClient).mockReturnValue({ request: request as unknown as ApiClient['request'] });
  const screen = await renderWithQuery(
    <GrammarSessionScreen
      launch={{ kind: 'CREATE_DIFFICULTY', level: 3, limit: 2, title: 'Part 5 · Intermediate' }}
    />,
  );

  await waitFor(() => {
    expect(screen.getByText(/She .* to work every day\./)).toBeTruthy();
    expect(screen.getByText('Level 2 · Basic')).toBeTruthy();
  });

  // Rapidly switch selection A -> B, then move to question 2 and submit immediately (with Q2 unanswered -> confirmation dialog).
  await fireEvent.press(screen.getByText('go'));
  await fireEvent.press(screen.getByText('goes'));
  await waitFor(() => {
    expect(screen.getByText(/She goes to work every day\./)).toBeTruthy();
  });
  await fireEvent.press(screen.getByText('Next'));

  await waitFor(() => {
    expect(screen.getByText(/The report .* yesterday\./)).toBeTruthy();
  });

  await fireEvent.press(screen.getByText('Submit'));
  await waitFor(() => {
    expect(screen.getByText('Submit with unanswered items?')).toBeTruthy();
  });

  await fireEvent.press(screen.getAllByText('Submit').at(-1)!);

  // Ensure queue flushed with latest choice B before submit.
  await waitFor(() => {
    expect(screen.getByText('1 / 2')).toBeTruthy();
    expect(screen.getByText('Accuracy 50%')).toBeTruthy();
  });
  expect(putPayloads.length).toBeGreaterThanOrEqual(1);
  expect(putPayloads[putPayloads.length - 1].answers).toEqual({ [Q1_ID]: 'B' });

  // Verify all 5 Vietnamese review fields are rendered cleanly.
  expect(screen.getByText('Chủ ngữ số ít dùng động từ chia -es.')).toBeTruthy();
  expect(screen.getByText('Cô ấy đi làm mỗi ngày.')).toBeTruthy();
  expect(screen.getByText('Bản dịch đầy đủ cho câu 1.')).toBeTruthy();
  expect(screen.getByText('goes = đi')).toBeTruthy();
  expect(screen.getByText('work (n): công việc')).toBeTruthy();

  // Filter to skipped only -> Q2 shows, Q1 hides.
  await fireEvent.press(screen.getByText('Skipped (1)'));
  await waitFor(() => {
    expect(screen.queryByText('Bản dịch đầy đủ cho câu 1.')).toBeNull();
    expect(screen.getByText('Có yesterday nên chia quá khứ đơn.')).toBeTruthy();
  });
});

it('renders 403 UpgradePromptSheet when grammar session start is forbidden', async () => {
  const forbiddenRequest = jest.fn(async () => {
    throw new ApiError({
      kind: 'forbidden',
      status: 403,
      code: 'FEATURE_ENTITLEMENT_REQUIRED',
      featureKey: 'grammar.advanced',
    });
  });
  jest.mocked(useApiClient).mockReturnValue({ request: forbiddenRequest as unknown as ApiClient['request'] });

  const screen = await renderWithQuery(
    <GrammarSessionScreen
      launch={{ kind: 'CREATE', catalogKind: 'topic', catalogId: TOPIC_ID, limit: 10, title: 'Inversion' }}
    />,
  );
  await waitFor(() => {
    expect(screen.getByText('Unlock Lyreo Plus')).toBeTruthy();
  });
});

it('recovers from 409 STALE_REVISION and renders EXPIRED screen cleanly on SESSION_EXPIRED', async () => {
  let fetchedFresh = false;
  const staleThenExpiredRequest = jest.fn(async (path: string, init?: { method?: string; body?: string }) => {
    if (path === `/api/v1/grammar/catalogs/topic/${TOPIC_ID}/sessions`) {
      return makeOpenSession(1, {});
    }
    if (path === `/api/v1/assessment-sessions/${SESSION_ID}` && !init?.method) {
      fetchedFresh = true;
      return makeOpenSession(2, {});
    }
    if (path === `/api/v1/assessment-sessions/${SESSION_ID}/answers` && init?.method === 'PUT') {
      const parsed = JSON.parse(init.body!) as { revision: number; answers: Record<string, string> };
      if (parsed.revision === 1) {
        throw new ApiError({
          kind: 'conflict',
          status: 409,
          code: 'STALE_REVISION',
          currentRevision: 2,
        });
      }
      return makeOpenSession(3, parsed.answers);
    }
    if (path === `/api/v1/assessment-sessions/${SESSION_ID}/submit`) {
      throw new ApiError({
        kind: 'conflict',
        status: 409,
        code: 'SESSION_EXPIRED',
      });
    }
    throw new Error(`Unexpected: ${path}`);
  });

  jest.mocked(useApiClient).mockReturnValue({ request: staleThenExpiredRequest as unknown as ApiClient['request'] });
  const screen = await renderWithQuery(
    <GrammarSessionScreen
      launch={{ kind: 'CREATE', catalogKind: 'topic', catalogId: TOPIC_ID, limit: 2 }}
    />,
  );

  await waitFor(() => {
    expect(screen.getByText(/She .* to work every day\./)).toBeTruthy();
  });

  await fireEvent.press(screen.getByText('goes'));
  await fireEvent.press(screen.getByText('Submit early'));

  await waitFor(() => {
    expect(screen.getByText('Submit with unanswered items?')).toBeTruthy();
  });

  await fireEvent.press(screen.getByText('Submit'));

  await waitFor(() => {
    expect(fetchedFresh).toBe(true);
    expect(screen.getByText('24-hour draft expired')).toBeTruthy();
  });
});

it('supports STUDY instant-check mode with immediate explanation, translation, and finish flow', async () => {
  const studySession = (revision = 1, answers: Record<string, string> = {}): AssessmentSessionView => ({
    ...makeOpenSession(revision, answers),
    mode: 'STUDY',
    checkedFeedback: [],
  });
  const submitted = makeSubmittedSession({ [Q1_ID]: 'A', [Q2_ID]: 'B' });

  const request = jest.fn(async (path: string, init?: { method?: string; body?: string }) => {
    if (path === `/api/v1/grammar/difficulty-levels/3/sessions`) {
      expect(JSON.parse(init!.body!)).toEqual(expect.objectContaining({ mode: 'STUDY', limit: 2 }));
      return studySession(1, {});
    }
    if (path === `/api/v1/assessment-sessions/${SESSION_ID}/questions/${Q1_ID}/check`) {
      const parsed = JSON.parse(init!.body!) as { revision: number; answer: string };
      expect(parsed).toEqual({ revision: 1, answer: 'A' });
      return {
        revision: 2,
        feedback: submitted.result!.questions[0],
      };
    }
    if (path === `/api/v1/assessment-sessions/${SESSION_ID}/questions/${Q2_ID}/check`) {
      const parsed = JSON.parse(init!.body!) as { revision: number; answer: string };
      expect(parsed).toEqual({ revision: 2, answer: 'B' });
      return {
        revision: 3,
        feedback: submitted.result!.questions[1],
      };
    }
    if (path === `/api/v1/assessment-sessions/${SESSION_ID}/submit`) {
      expect(JSON.parse(init!.body!)).toEqual({ revision: 3 });
      return { ...submitted, mode: 'STUDY' };
    }
    throw new Error(`Unexpected STUDY request: ${init?.method ?? 'GET'} ${path}`);
  });

  jest.mocked(useApiClient).mockReturnValue({ request: request as unknown as ApiClient['request'] });
  const screen = await renderWithQuery(
    <GrammarSessionScreen
      launch={{
        kind: 'CREATE_DIFFICULTY',
        level: 3,
        limit: 2,
        mode: 'STUDY',
        title: 'Part 5 · Intermediate',
      }}
    />,
  );

  await waitFor(() => {
    expect(screen.getByText('Instant check')).toBeTruthy();
    expect(screen.getByText(/She .* to work every day\./)).toBeTruthy();
  });

  // Choosing option A immediately checks with server and reveals explanation + translation.
  await fireEvent.press(screen.getByText('go'));
  await waitFor(() => {
    expect(screen.getByText('Not quite · Correct answer: B')).toBeTruthy();
    expect(screen.getByText('Chủ ngữ số ít dùng động từ chia -es.')).toBeTruthy();
    expect(screen.getByText('Cô ấy đi làm mỗi ngày.')).toBeTruthy();
    expect(screen.getByText(/She goes to work every day\./)).toBeTruthy();
  });

  // Expand vocabulary & full translation drawer.
  await fireEvent.press(screen.getByText('Vocabulary & full translation'));
  expect(screen.getByText('goes = đi')).toBeTruthy();
  expect(screen.getByText('work (n): công việc')).toBeTruthy();

  // Move to Q2, pick correct option B -> Spot on!, then finish without unanswered dialog.
  await fireEvent.press(screen.getByText('Next'));
  await waitFor(() => {
    expect(screen.getByText(/The report .* yesterday\./)).toBeTruthy();
  });

  await fireEvent.press(screen.getByText('arrived'));
  await waitFor(() => {
    expect(screen.getByText('Spot on!')).toBeTruthy();
  });

  await fireEvent.press(screen.getByText('Finish & Review'));
  await waitFor(() => {
    expect(screen.getByText('Accuracy 50%')).toBeTruthy();
  });
});

it.each([true, false])('keeps grammar back after flush and only falls back to the path without history (history: %s)', async hasHistory => {
  mockCanGoBack.mockReturnValueOnce(hasHistory);
  const request = jest.fn(async () => makeOpenSession());
  jest.mocked(useApiClient).mockReturnValue({ request: request as unknown as ApiClient['request'] });
  const screen = await renderWithQuery(<GrammarSessionScreen launch={{
    kind: 'CREATE', catalogKind: 'topic', catalogId: TOPIC_ID, limit: 2,
    curriculumContext: { pathId: 'path', itemId: 'step', contentType: 'GRAMMAR_PRACTICE' },
  }} />);
  await screen.findByText(/She .* to work every day\./);
  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  if (hasHistory) {
    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockReplace).not.toHaveBeenCalled();
  } else {
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({
      pathname: '/(app)/curriculum/[pathId]', params: { pathId: 'path' },
    }));
    expect(mockBack).not.toHaveBeenCalled();
  }
  await screen.unmount();
});
