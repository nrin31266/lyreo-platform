import type { PropsWithChildren } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PortalHost } from '@rn-primitives/portal';
import { useApiClient } from '@/api/api-provider';
import { ToastProvider } from '@/components/ui/toast';
import { LessonWordSheet } from '@/features/lessons/lesson-word-sheet';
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
  useIsFocused: () => true,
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
function harness(gcTime = 0) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime }, mutations: { retry: false } },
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
  return { Wrapper, client };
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
    if (path === `/api/v1/vocabulary/cards/${CARD_ID}/collections`) return { collectionIds: [COL_DEFAULT] };
    if (path === '/api/v1/vocabulary/collections') {
      return [defaultCollection, workCollection];
    }
    if (path === `/api/v1/vocabulary/collections/${COL_WORK}/items` && init?.method === 'POST') {
      return { added: 1 };
    }
    return {};
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });

  const { Wrapper } = harness(Infinity);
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
  expect(request.mock.calls.some(([path]) => path.endsWith(`/cards/${CARD_ID}/collections`))).toBe(false);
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

it.each(['same round', 'another collection', 'reordered queue'])('recovers only the original due review: %s', async mode => {
  const reopen = mode !== 'same round';
  let active = [dueCard];
  const posts: { path: string; key?: string }[] = [];
  const request = jest.fn(async (path: string, init?: RequestInit & { idempotencyKey?: string }) => {
    if (path.startsWith('/api/v1/vocabulary/due')) {
      return { items: active, page: 0, size: 30, total: active.length, hasMore: false };
    }
    if (init?.method === 'POST') {
      posts.push({ path, key: init.idempotencyKey });
      if (posts.length === 1) throw new Error('Lost response');
      active = active.filter(item => item.id !== CARD_ID);
      return { cardId: CARD_ID, reviewCount: 1 };
    }
    return {};
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { Wrapper } = harness();
  let view = await render(<Wrapper><VocabularyDueScreen collectionId={COL_DEFAULT} /></Wrapper>);
  await fireEvent.press(await view.findByTestId('due-front-surface'));
  await fireEvent.press(await view.findByRole('button', { name: /ratings.GOOD/ }));
  await view.findByText('vocabularyDue.pendingFound');

  if (reopen) {
    await view.unmount();
    const other = { ...dueCard, id: '55555555-5555-4555-8555-555555555555', term: 'boarding' };
    active = mode === 'reordered queue' ? [other, dueCard] : [other];
    const { Wrapper: Reopened } = harness();
    const collection = mode === 'reordered queue' ? COL_DEFAULT : COL_WORK;
    view = await render(<Reopened><VocabularyDueScreen collectionId={collection} /></Reopened>);
    await view.findByText('boarding');
  }
  await fireEvent.press(await view.findByText('vocabularyDue.recover(seconds=0)'));
  await waitFor(() => expect(view.queryByText('vocabularyDue.pendingFound')).toBeNull());
  expect(posts).toEqual([
    { path: `/api/v1/vocabulary/cards/${CARD_ID}/review`, key: expect.any(String) },
    posts[0],
  ]);
  if (reopen) {
    expect(view.queryByText('vocabularyDue.summaryTitle')).toBeNull();
    expect(await view.findByText('boarding')).toBeTruthy();
    expect(view.getByTestId('due-front-surface')).toBeTruthy();
    expect(view.getByText('vocabularyDue.progress(completed=0,total=1)')).toBeTruthy();
  } else {
    expect(await view.findByText('vocabularyDue.summaryCount(count=1)')).toBeTruthy();
  }
  await view.unmount();
});

it('skipping the only due card offers another round without a perfect score or a review POST', async () => {
  const request = jest.fn(async (_path: string, _init?: RequestInit) =>
    ({ items: [dueCard], page: 0, size: 30, total: 1, hasMore: false }));
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><VocabularyDueScreen collectionId={null} /></Wrapper>);
  await fireEvent.press(await view.findByTestId('due-front-surface'));
  await fireEvent.press(await view.findByText('vocabularyFlashcards.skipCard'));
  expect(await view.findByText('vocabularyDue.summaryCount(count=0)')).toBeTruthy();
  expect(view.queryByText('100%')).toBeNull();
  await fireEvent.press(view.getByText('vocabularyDue.continueNextBatch(count=1)'));
  expect(await view.findByTestId('due-front-surface')).toBeTruthy();
  expect(request.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  await view.unmount();
});

it('restores actual memberships and moves a saved word atomically without posting another save', async () => {
  let member = COL_WORK;
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/v1/vocabulary/collections') return [defaultCollection, workCollection];
    if (path.endsWith(`/cards/${CARD_ID}/collections`)) return { collectionIds: [member] };
    if (path.endsWith(`/collections/${COL_WORK}/move`) && init?.method === 'POST') {
      member = COL_DEFAULT;
      return { movedCount: 1 };
    }
    throw new Error(path);
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><SaveWordButton saved cardId={CARD_ID} item={{ term: 'resilient' }} /></Wrapper>);
  const manage = () => fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.saved' }));
  await manage();
  expect((await view.findByRole('checkbox', { name: 'IELTS Work' })).props.accessibilityState.checked).toBe(true);
  expect(view.getByRole('checkbox', { name: 'Đã lưu' }).props.accessibilityState.checked).toBe(false);
  await fireEvent.press(view.getByRole('checkbox', { name: 'IELTS Work' }));
  expect(view.getByText('savedVocabulary.chooseAtLeastOne')).toBeTruthy();
  expect(view.getByRole('button', { name: 'savedVocabulary.done' }).props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(view.getByRole('checkbox', { name: 'Đã lưu' }));
  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.saveToCount(count=1)' }));
  expect(await view.findByText('savedVocabulary.updatedToast')).toBeTruthy();
  expect(request).toHaveBeenCalledWith(`/api/v1/vocabulary/collections/${COL_WORK}/move`,
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ targetCollectionId: COL_DEFAULT, cardIds: [CARD_ID] }) }));
  await manage();
  expect((await view.findByRole('checkbox', { name: 'Đã lưu' })).props.accessibilityState.checked).toBe(true);
  expect(view.getByRole('checkbox', { name: 'IELTS Work' }).props.accessibilityState.checked).toBe(false);
  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.done' }));
  expect(request.mock.calls.filter(([, init]) => init?.method)).toHaveLength(1);
  await view.unmount();
});

it('does not guess the default when the membership read fails, and offers retry', async () => {
  let readable = false;
  const request = jest.fn(async (path: string, _init?: RequestInit) => {
    if (path === '/api/v1/vocabulary/collections') return [defaultCollection, workCollection];
    if (path.endsWith(`/cards/${CARD_ID}/collections`)) return readable ? { collectionIds: [COL_WORK] } : {};
    throw new Error(path);
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><SaveWordButton saved cardId={CARD_ID} item={{ term: 'resilient' }} /></Wrapper>);
  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.saved' }));
  expect(await view.findByText('vocabularyCollections.errors.load')).toBeTruthy();
  expect(view.queryAllByRole('checkbox')).toHaveLength(0);
  expect(view.queryByRole('button', { name: 'savedVocabulary.deleteFromNotebook' })).toBeNull();
  readable = true;
  await fireEvent.press(view.getByRole('button', { name: 'common:actions.retry' }));
  expect((await view.findByRole('checkbox', { name: 'IELTS Work' })).props.accessibilityState.checked).toBe(true);
  expect(request.mock.calls.some(([, init]) => init?.method)).toBe(false);
  await view.unmount();
});

it('keeps the source membership if adding another destination fails, and reloads partial progress', async () => {
  const extra = { ...workCollection, id: 'extra', name: 'Extra' };
  const current = [COL_DEFAULT];
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/v1/vocabulary/collections') return [defaultCollection, workCollection, extra];
    if (path.endsWith(`/cards/${CARD_ID}/collections`)) return { collectionIds: [...current] };
    if (path.endsWith(`/collections/${COL_WORK}/items`) && init?.method === 'POST') {
      current.push(COL_WORK);
      return workCollection;
    }
    throw new Error('Destination unavailable');
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><SaveWordButton saved cardId={CARD_ID} item={{ term: 'bank' }} /></Wrapper>);
  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.saved' }));
  for (const name of ['Đã lưu', 'IELTS Work', 'Extra']) {
    await fireEvent.press(await view.findByRole('checkbox', { name }));
  }
  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.saveToCount(count=2)' }));
  expect(await view.findByText('savedVocabulary.updateError')).toBeTruthy();
  await waitFor(() => expect(view.getByRole('checkbox', { name: 'Đã lưu' }).props.accessibilityState.checked).toBe(true));
  expect(view.getByRole('checkbox', { name: 'IELTS Work' }).props.accessibilityState.checked).toBe(true);
  expect(view.getByRole('checkbox', { name: 'Extra' }).props.accessibilityState.checked).toBe(false);
  expect(request.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
  expect(view.queryByText('savedVocabulary.updatedToast')).toBeNull();
  await view.unmount();
});

it('creates and selects a collection on long press and delivers the saved card once', async () => {
  let created = false;
  const onSaved = jest.fn();
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/v1/vocabulary/collections') {
      if (init?.method === 'POST') { created = true; return workCollection; }
      return created ? [defaultCollection, workCollection] : [defaultCollection];
    }
    if (path.endsWith('/saved-items')) return { id: CARD_ID, collectionIds: [COL_WORK] };
    if (path.endsWith('/collections')) return { collectionIds: [COL_WORK] };
    throw new Error(path);
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><SaveWordButton onSaved={onSaved} item={{ term: 'resilient' }} /></Wrapper>);
  await fireEvent(view.getByRole('button', { name: 'savedVocabulary.save' }), 'longPress');
  await fireEvent.press(await view.findByRole('checkbox', { name: 'Đã lưu' }));
  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.createInlineToggle' }));
  await fireEvent.changeText(view.getByLabelText('vocabularyCollections.collectionNameLabel'), ' IELTS Work ');
  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.createAndSelect' }));
  expect((await view.findByRole('checkbox', { name: 'IELTS Work' })).props.accessibilityState.checked).toBe(true);
  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.saveToCount(count=1)' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(request).toHaveBeenCalledWith('/api/v1/vocabulary/saved-items',
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ term: 'resilient', collectionIds: [COL_WORK] }) }));
  await view.unmount();
});

it('does not transfer a late save or its toast to a new word in the same sheet', async () => {
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  const request = jest.fn(async () => { await pending; return { id: CARD_ID, collectionIds: [COL_DEFAULT] }; });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { Wrapper } = harness();
  const show = (term: string) => <Wrapper><SaveWordButton item={{ term }} /></Wrapper>;
  const view = await render(show('bank'));
  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.save' }));
  await view.rerender(show('river'));
  await act(async () => finish());
  expect(view.getByRole('button', { name: 'savedVocabulary.save' })).toBeTruthy();
  expect(view.queryByText('savedVocabulary.savedToDefaultToast')).toBeNull();
  await view.unmount();
});

it('uses a single batch to restore the exact lesson sense and opens its saved card without re-saving', async () => {
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    if (path.startsWith('/api/v1/lexicon/search?')) return { results: [{ entryId: ENTRY_ID }] };
    if (path.endsWith(`/lexicon/${ENTRY_ID}`)) return {
      headwordId: 'bank', canonicalForm: 'bank', senses: [
        { id: 'sense-finance', translationVi: 'ngân hàng' }, { id: 'sense-river', translationVi: 'bờ sông' },
      ],
    };
    if (path.endsWith('/saved-items/status')) {
      const { targets } = JSON.parse(init?.body as string);
      return { statuses: targets.map((target: { lexiconSenseId: string }) => {
        const saved = target.lexiconSenseId === 'sense-river';
        return { target, saved, cardId: saved ? CARD_ID : null };
      }) };
    }
    if (path.endsWith(`/cards/${CARD_ID}/collections`)) return { collectionIds: [COL_WORK] };
    if (path.endsWith('/collections')) return [defaultCollection, workCollection];
    throw new Error(path);
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { Wrapper, client } = harness(Infinity);
  client.setDefaultOptions({ queries: { retry: false, gcTime: Infinity, staleTime: 30_000 } });
  const sheet = (
    <LessonWordSheet lessonId="lesson" revision={1} onClose={jest.fn()} selection={{
      term: 'bank', sentence: {
        id: 'line', position: 0, text: 'The river bank.', attempted: false, audioStartMs: null, audioEndMs: null,
        words: [], properNounHints: [], vocabulary: [], grammar: [], notes: [], thoughtGroups: [], wordPool: [],
      },
    }} />
  );
  const view = await render(<Wrapper>{sheet}</Wrapper>);
  expect(await view.findByRole('button', { name: 'savedVocabulary.saved' })).toBeTruthy();
  await view.rerender(<Wrapper>{null}</Wrapper>);
  await view.rerender(<Wrapper>{sheet}</Wrapper>);
  await fireEvent.press(await view.findByRole('button', { name: 'savedVocabulary.saved' }));
  expect((await view.findByRole('checkbox', { name: 'IELTS Work' })).props.accessibilityState.checked).toBe(true);
  // Only the foreground picker is accessible, not the lesson sheet underneath.
  expect(view.getByText('bờ sông')).toBeTruthy();
  expect(view.queryByText('ngân hàng')).toBeNull();
  expect(request.mock.calls.filter(([path]) => path.startsWith('/api/v1/lexicon/'))).toHaveLength(2);
  expect(request.mock.calls.filter(([path]) => path.endsWith('/saved-items/status'))).toHaveLength(1);
  expect(request.mock.calls.some(([path]) => path.endsWith('/saved-items'))).toBe(false);
  await view.unmount();
});
