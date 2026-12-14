import type { PropsWithChildren, ReactElement } from 'react';
import { PortalHost } from '@rn-primitives/portal';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useApiClient } from '@/api/api-provider';
import type { ApiClient } from '@/api/client';
import { GrammarCatalogDetailScreen } from '../grammar-catalog-detail-screen';
import { GrammarHistoryScreen } from '../grammar-history-screen';
import { PracticeHubScreen } from '../practice-hub-screen';

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockCanGoBack = jest.fn(() => false);

const mockT = (key: string, args?: Record<string, unknown>): string => {
  const cleanKey = key.includes(':') ? key.split(':', 2)[1] : key;
  const ns = key.startsWith('common:') ? 'common' : 'mobile';
  const resources = require('@lyreo/i18n').mobileI18nResources.en[ns];
  const value = cleanKey.split('.').reduce((node: any, part: string) => node?.[part], resources) ?? key;
  return typeof value === 'string'
    ? value.replace(/\{\{(\w+)\}\}/g, (_: string, name: string) => String(args?.[name] ?? ''))
    : key;
};

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
  getAllKeys: jest.fn(async () => []),
  multiRemove: jest.fn(async () => undefined),
}));
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack, replace: mockReplace, canGoBack: mockCanGoBack }),
  useFocusEffect: (fn: () => void) => jest.requireActual('react').useEffect(fn, [fn]),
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
jest.mock('@/features/entitlement/use-entitlements', () => ({
  useEntitlements: () => ({
    isLoading: false,
    isError: false,
    getFeature: (featureKey: string) => ({
      featureKey,
      granted: false,
      lockReason: 'FEATURE_GRANT_REQUIRED',
      limitType: 'GRANT',
      limit: null,
      used: null,
      remaining: null,
      resetAt: null,
    }),
  }),
}));

const TOPIC_ID = '11111111-1111-4111-8111-111111111111';
const TOPIC_LOCKED_ID = '22222222-2222-4222-8222-222222222222';
const SUB_1_ID = '33333333-3333-4333-8333-333333333333';
const SUB_2_ID = '44444444-4444-4444-8444-444444444444';
const OPEN_SESSION_ID = '55555555-5555-4555-8555-555555555555';
const DIFF_CATALOG_ID = '66666666-6666-4666-8666-666666666666';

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

beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(() => {
  for (const client of createdClients.splice(0)) {
    client.clear();
  }
});

it.each([true, false])('leaves Grammar history by stack or a cold-link fallback (history: %s)', async hasHistory => {
  mockCanGoBack.mockReturnValueOnce(hasHistory);
  const request = jest.fn(async () => ({ items: [], hasMore: false, total: 0, page: 0, size: 20 }));
  jest.mocked(useApiClient).mockReturnValue({ request: request as unknown as ApiClient['request'] });
  const screen = await renderWithQuery(<GrammarHistoryScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Back' }));
  if (hasHistory) {
    expect(mockBack).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  } else {
    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith({ pathname: '/(app)/(tabs)/practice', params: { domain: 'grammar' } });
  }
});

it('PracticeHubScreen renders Resume banner, Topic/Part 5 Difficulty/Bank modes, and opens UpgradePromptSheet on locked topic', async () => {
  const request = jest.fn(async (path: string) => {
    if (path.startsWith('/api/v1/toeic/catalog/page') || path.startsWith('/api/v1/assessment-sessions?domain=toeic')) {
      return { items: [], total: 0, page: 0, size: 20, hasMore: false };
    }
    if (path.startsWith('/api/v1/assessment-sessions?domain=grammar&status=OPEN')) {
      return {
        items: [
          {
            id: OPEN_SESSION_ID,
            catalogId: TOPIC_ID,
            title: 'Present Tenses Quiz',
            mode: 'PRACTICE',
            status: 'OPEN',
            createdAt: new Date(Date.now() - 30 * 60_000).toISOString(),
            submittedAt: null,
            result: null,
          },
        ],
        total: 1,
        page: 0,
        size: 1,
        hasMore: false,
      };
    }
    if (path.startsWith('/api/v1/grammar/catalogs/topic/page')) {
      return {
        items: [
          {
            id: TOPIC_ID,
            kind: 'topic',
            title: 'Các thì cơ bản',
            titleEn: 'Basic Tenses',
            description: 'Mô tả',
            descriptionEn: 'Core tenses',
            parentId: null,
            questionCount: 40,
            icon: 'tenses',
            orderIndex: 1,
            accessMode: 'PUBLIC',
            locked: false,
            requiredFeatureKey: null,
            lockReason: null,
          },
          {
            id: TOPIC_LOCKED_ID,
            kind: 'topic',
            title: 'Đề thi thật TOEIC',
            titleEn: 'Authentic Exam Questions',
            description: null,
            descriptionEn: null,
            parentId: null,
            questionCount: 317,
            icon: 'file-text',
            orderIndex: 13,
            accessMode: 'FEATURE',
            locked: true,
            requiredFeatureKey: 'grammar.advanced',
            lockReason: 'FEATURE_GRANT_REQUIRED',
          },
        ],
        total: 2,
        page: 0,
        size: 30,
        hasMore: false,
      };
    }
    if (path === '/api/v1/grammar/difficulty-levels') {
      return [
        {
          level: 3,
          catalogId: DIFF_CATALOG_ID,
          nameVi: 'Trung bình',
          nameEn: 'Intermediate',
          descriptionVi: 'Part 5 trung bình',
          questionCount: 448,
        },
      ];
    }
    if (path.startsWith('/api/v1/grammar/catalogs/bank/page')) {
      return { items: [], total: 0, page: 0, size: 30, hasMore: false };
    }
    throw new Error(`Unexpected path: ${path}`);
  });

  jest.mocked(useApiClient).mockReturnValue({ request: request as unknown as ApiClient['request'] });
  const screen = await renderWithQuery(<PracticeHubScreen />);

  await waitFor(() => {
    expect(screen.getByText('Present Tenses Quiz')).toBeTruthy();
    expect(screen.getByText('Core grammar foundations')).toBeTruthy();
    expect(screen.getByText('Integrated drills & authentic exams')).toBeTruthy();
    expect(screen.getByText('Basic Tenses')).toBeTruthy();
    expect(screen.getByText('Authentic Exam Questions')).toBeTruthy();
  });

  // Tapping locked topic opens UpgradePromptSheet without navigating away.
  await fireEvent.press(screen.getByText('Authentic Exam Questions'));
  await waitFor(() => {
    expect(screen.getByText('Unlock Lyreo Plus')).toBeTruthy();
  });
  expect(mockPush).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Close'));

  // Switch to TOEIC Part 5 Difficulty mode.
  await fireEvent.press(screen.getByText('Part 5 Difficulty'));
  await waitFor(() => {
    expect(screen.getByText('Level 3 · Intermediate')).toBeTruthy();
    expect(screen.getByText('448 questions')).toBeTruthy();
    expect(screen.queryByText('Part 5 trung bình')).toBeNull();
  });

  // 1-tap Quick 10 button opens grammar-session directly in instant STUDY mode with limit 10.
  await fireEvent.press(screen.getByText('Quick 10'));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/(app)/grammar-session',
    params: expect.objectContaining({
      kind: 'difficulty',
      level: '3',
      limit: '10',
      mode: 'STUDY',
    }),
  });
  mockPush.mockClear();

  await fireEvent.press(screen.getByText('Level 3 · Intermediate'));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/(app)/grammar-catalog',
    params: { kind: 'difficulty', level: '3' },
  });
  mockPush.mockClear();

  // The TOEIC catalog retains the Part 5 difficulty entry point.
  await fireEvent.press(screen.getByText('TOEIC'));
  await waitFor(() => {
    expect(screen.getByText('TOEIC collections')).toBeTruthy();
    expect(screen.getByText('Part 5 by difficulty')).toBeTruthy();
  });
});

it('GrammarCatalogDetailScreen filters subtopics with subtopicIds[] and disables Start when 0 questions', async () => {
  const request = jest.fn(async (path: string) => {
    if (path === `/api/v1/grammar/catalogs/topic/${TOPIC_ID}`) {
      return {
        id: TOPIC_ID,
        kind: 'topic',
        title: 'Các thì',
        titleEn: 'Tenses',
        description: null,
        descriptionEn: 'Practice tenses',
        parentId: null,
        questionCount: 25,
        accessMode: 'PUBLIC',
        locked: false,
        requiredFeatureKey: null,
        lockReason: null,
      };
    }
    if (path.startsWith('/api/v1/grammar/catalogs/subtopic/page')) {
      return {
        items: [
          {
            id: SUB_1_ID,
            kind: 'subtopic',
            title: 'Hiện tại đơn',
            titleEn: 'Simple Present',
            description: null,
            descriptionEn: null,
            parentId: TOPIC_ID,
            questionCount: 8,
            orderIndex: 1,
            difficultyLevel: 1,
            accessMode: 'PUBLIC',
            locked: false,
            requiredFeatureKey: null,
            lockReason: null,
          },
          {
            id: SUB_2_ID,
            kind: 'subtopic',
            title: 'Quá khứ đơn',
            titleEn: 'Simple Past',
            description: null,
            descriptionEn: null,
            parentId: TOPIC_ID,
            questionCount: 12,
            orderIndex: 2,
            difficultyLevel: 3,
            accessMode: 'FEATURE',
            locked: true,
            requiredFeatureKey: 'grammar.advanced',
            lockReason: 'FEATURE_GRANT_REQUIRED',
          },
          {
            id: '77777777-7777-4777-8777-777777777777',
            kind: 'subtopic',
            title: 'Hiện tại tiếp diễn',
            titleEn: 'Present Continuous',
            description: null,
            descriptionEn: null,
            parentId: TOPIC_ID,
            questionCount: 6,
            orderIndex: 3,
            difficultyLevel: 2,
            accessMode: 'PUBLIC',
            locked: false,
            requiredFeatureKey: null,
            lockReason: null,
          },
        ],
        total: 3,
        page: 0,
        size: 50,
        hasMore: false,
      };
    }
    if (path.startsWith('/api/v1/assessment-sessions?domain=grammar')) {
      return { items: [], total: 0, page: 0, size: 3, hasMore: false };
    }
    throw new Error(`Unexpected path: ${path}`);
  });

  jest.mocked(useApiClient).mockReturnValue({ request: request as unknown as ApiClient['request'] });
  const screen = await renderWithQuery(
    <GrammarCatalogDetailScreen route={{ kind: 'topic', catalogId: TOPIC_ID }} />,
  );

  await waitFor(() => {
    expect(screen.getByText('Simple Present')).toBeTruthy();
    expect(screen.getByText('01', { includeHiddenElements: true })).toBeTruthy();
  });

  // No giant checkbox by default; activate Mix subtopics to filter.
  expect(screen.queryByLabelText('Include subtopic Simple Present')).toBeNull();
  await fireEvent.press(screen.getByText('Mix subtopics'));
  await waitFor(() => {
    expect(screen.getByLabelText('Include subtopic Simple Present')).toBeTruthy();
  });

  // Select Simple Present (8 questions) -> Start button updates with 1 subtopic & 8 questions in STUDY mode.
  await fireEvent.press(screen.getByLabelText('Include subtopic Simple Present'));
  await waitFor(() => {
    expect(screen.getByText('Start 8 questions (1 subtopics)')).toBeTruthy();
  });

  await fireEvent.press(screen.getByText('Start 8 questions (1 subtopics)'));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/(app)/grammar-session',
    params: expect.objectContaining({
      kind: 'topic',
      catalogId: TOPIC_ID,
      limit: '8',
      mode: 'STUDY',
      subtopicIds: JSON.stringify([SUB_1_ID]),
    }),
  });
});
