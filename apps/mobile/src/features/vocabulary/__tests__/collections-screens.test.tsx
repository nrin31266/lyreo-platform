import type { PropsWithChildren } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PortalHost } from '@rn-primitives/portal';
import { useApiClient } from '@/api/api-provider';
import { ToastProvider } from '@/components/ui/toast';
import { SaveWordButton } from '../save-word-button';
import { PersonalNotebookPanel } from '../components/personal-notebook-panel';
import { VocabularyCollectionScreen } from '../vocabulary-collection-screen';
import { VocabularyDueScreen } from '../vocabulary-due-screen';

const mockPush = jest.fn();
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
jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(async () => undefined),
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
  NotificationFeedbackType: { Success: 'success' },
}));
jest.mock('@/config/env', () => ({ getMobileEnv: () => ({ coreApiUrl: 'http://10.0.2.2:8080' }) }));
jest.mock('@/features/account/learner-gate', () => ({
  useOptionalLearnerGate: () => ({ status: 'ready', me: { id: 'learner-1' } }),
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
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
    getFeature: (key: string) =>
      key === 'vocabulary.saved-cards'
        ? { featureKey: key, granted: true, used: 18, limit: 20 }
        : { featureKey: key, granted: true, lockReason: null },
    refetch: jest.fn(),
  }),
}));
jest.mock('../use-saved-card-audio', () => ({
  useSavedCardAudio: () => ({
    canPlay: false,
    toggle: jest.fn(),
    playPronunciation: jest.fn(),
    stop: jest.fn(),
    isLoading: false,
    isPlaying: false,
    currentSlot: null,
    isForbidden: false,
    error: null,
  }),
}));
jest.mock('@/media/auth-image', () => ({
  AuthImage: () => null,
}));

const COL_DEFAULT = '11111111-1111-4111-8111-111111111111';
const COL_WORK = '22222222-2222-4222-8222-222222222222';
const CARD_ID = '33333333-3333-4333-8333-333333333333';
const ENTRY_ID = '44444444-4444-4444-8444-444444444444';

const defaultCollection = {
  id: COL_DEFAULT,
  name: 'Đã lưu',
  coverPreset: 'BLUE_BOOK',
  isDefault: true,
  itemCount: 3,
  dueCount: 1,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

const workCollection = {
  id: COL_WORK,
  name: 'IELTS Work',
  coverPreset: 'INDIGO_SPARK',
  isDefault: false,
  itemCount: 1,
  dueCount: 1,
  createdAt: '2026-12-02T00:00:00Z',
  updatedAt: '2026-12-02T00:00:00Z',
};

const dueCard = {
  id: CARD_ID,
  learnerId: 'learner-1',
  headwordId: null,
  term: 'resilient',
  partOfSpeech: 'adjective',
  meaningVi: 'kiên cường',
  definitionEn: 'able to withstand or recover quickly',
  ipa: '/rɪˈzɪl.i.ənt/',
  contextSentence: null,
  contextTranslationVi: null,
  sourceContextType: null,
  sourceContextId: null,
  sourceEntryId: ENTRY_ID,
  senseIndex: 0,
  audioAssetId: null,
  imageAssetId: null,
  audioUrl: null,
  imageUrl: null,
  nextReviewAt: '2026-12-08T00:00:00Z',
  stability: 1,
  difficulty: 5,
  lapseCount: 0,
  reviewCount: 0,
  srsState: 'DUE',
  intervalPreviews: {
    AGAIN: { intervalDays: 1, nextReviewAt: '2026-12-09T00:00:00Z' },
    HARD: { intervalDays: 2, nextReviewAt: '2026-12-10T00:00:00Z' },
    GOOD: { intervalDays: 4, nextReviewAt: '2026-12-12T00:00:00Z' },
    EASY: { intervalDays: 7, nextReviewAt: '2026-12-15T00:00:00Z' },
  },
};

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
          <ToastProvider>
            {children}
            <PortalHost />
          </ToastProvider>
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

it('SaveWordButton saves immediately on 1st tap, shows [Change collection] toast, and opens CollectionPickerSheet', async () => {
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/v1/vocabulary/saved-items' && init?.method === 'POST') {
      return { id: CARD_ID, term: 'resilient', collectionIds: [COL_DEFAULT] };
    }
    if (path === '/api/v1/vocabulary/collections') {
      return [defaultCollection, workCollection];
    }
    if (path === `/api/v1/vocabulary/collections/${COL_WORK}/items` && init?.method === 'POST') {
      return { added: 1 };
    }
    return {};
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });

  const { Wrapper } = harness();
  const view = await render(
    <Wrapper>
      <SaveWordButton
        item={{
          term: 'resilient',
          meaningVi: 'kiên cường',
          definitionEn: 'able to withstand',
        }}
      />
    </Wrapper>,
  );

  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.save' }));
  await waitFor(() => expect(view.getByText('savedVocabulary.savedToDefaultToast')).toBeTruthy());
  expect(view.getByRole('button', { name: 'savedVocabulary.saved' })).toBeTruthy();

  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.changeCollection' }));
  await waitFor(() => expect(view.getByText('IELTS Work')).toBeTruthy());
  await view.unmount();
});

it('PersonalNotebookPanel renders due hero, quota bar, and collection cards', async () => {
  const request = jest.fn(async (path: string) => {
    if (path === '/api/v1/vocabulary/collections') {
      return [defaultCollection, workCollection];
    }
    if (path.startsWith('/api/v1/vocabulary/due')) {
      return { items: [dueCard], page: 0, size: 1, total: 2, hasMore: true };
    }
    return {};
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });

  const { Wrapper } = harness();
  const view = await render(
    <Wrapper>
      <PersonalNotebookPanel />
    </Wrapper>,
  );

  await waitFor(() => expect(view.getByText('vocabularyCollections.dueHeroCount(count=2)')).toBeTruthy());
  expect(view.getByText('vocabularyCollections.quotaCount(used=18,limit=20)')).toBeTruthy();
  expect(view.getByText('IELTS Work')).toBeTruthy();

  await fireEvent.press(view.getByRole('button', { name: 'vocabularyCollections.dueHeroCta' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/(app)/vocabulary-due', params: {} });
  await view.unmount();
});

it('VocabularyCollectionScreen supports multi-select and moving cards to another collection', async () => {
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/v1/vocabulary/collections') {
      return [defaultCollection, workCollection];
    }
    if (path.startsWith(`/api/v1/vocabulary/collections/${COL_DEFAULT}/items`)) {
      return {
        items: [
          {
            id: CARD_ID,
            entryId: ENTRY_ID,
            term: 'resilient',
            meaningVi: 'kiên cường',
            definitionEn: 'able to recover',
            ipaUk: '/rɪˈzɪl.i.ənt/',
            ipaUs: null,
            audioUrl: null,
            imageUrl: null,
            srsState: 'DUE',
            dueAt: '2026-12-08T00:00:00Z',
            createdAt: '2026-12-01T00:00:00Z',
          },
        ],
        page: 0,
        size: 20,
        total: 1,
        hasMore: false,
      };
    }
    if (path === `/api/v1/vocabulary/collections/${COL_DEFAULT}/move` && init?.method === 'POST') {
      return { movedCount: 1 };
    }
    return {};
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });

  const { Wrapper } = harness();
  const view = await render(
    <Wrapper>
      <VocabularyCollectionScreen collectionId={COL_DEFAULT} />
    </Wrapper>,
  );

  await waitFor(() => expect(view.getByText('resilient')).toBeTruthy());
  await fireEvent.press(view.getByRole('button', { name: 'vocabularyCollections.multiSelect' }));
  await fireEvent.press(view.getByText('resilient'));
  await fireEvent.press(view.getByRole('button', { name: 'vocabularyCollections.moveSelected(count=1)' }));

  await waitFor(() => expect(view.getByText('IELTS Work')).toBeTruthy());
  await fireEvent.press(view.getByText('IELTS Work'));

  await waitFor(() =>
    expect(
      request.mock.calls.some(([p]) => p === `/api/v1/vocabulary/collections/${COL_DEFAULT}/move`),
    ).toBe(true),
  );
  await view.unmount();
});

it('VocabularyDueScreen flips card, posts GOOD review, and reaches summary', async () => {
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    if (path.startsWith('/api/v1/vocabulary/due')) {
      return { items: [dueCard], page: 0, size: 30, total: 1, hasMore: false };
    }
    if (path === `/api/v1/vocabulary/cards/${CARD_ID}/review` && init?.method === 'POST') {
      return {
        cardId: CARD_ID,
        reviewCount: 1,
        lapseCount: 0,
        stability: 4,
        difficulty: 5,
        srsState: 'LEARNING',
        nextReviewAt: '2026-12-12T00:00:00Z',
        intervalPreviews: dueCard.intervalPreviews,
      };
    }
    return {};
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });

  const { Wrapper } = harness();
  const view = await render(
    <Wrapper>
      <VocabularyDueScreen collectionId={null} />
    </Wrapper>,
  );

  await waitFor(() => expect(view.getByText('resilient')).toBeTruthy());
  await fireEvent.press(view.getByTestId('due-front-surface'));
  await waitFor(() => expect(view.getByText('kiên cường')).toBeTruthy());

  await fireEvent.press(
    view.getByRole('button', {
      name: 'vocabularyFlashcards.ratings.GOOD, vocabularyFlashcards.interval(days=4,count=4)',
    }),
  );

  await waitFor(() => expect(view.getByText('vocabularyDue.summaryTitle')).toBeTruthy());
  await view.unmount();
});
