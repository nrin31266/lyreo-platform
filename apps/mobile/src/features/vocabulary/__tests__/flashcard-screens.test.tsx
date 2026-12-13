import type { PropsWithChildren } from 'react';
import * as Native from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PortalHost } from '@rn-primitives/portal';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { useTodayStudyMinutes } from '@/features/study-time/use-today-study-minutes';
import { VocabularyFlashcardsScreen } from '../vocabulary-flashcards-screen';
import type { FlashcardDeck, FlashcardItem, FlashcardRating } from '../flashcard-types';
import { FLASHCARD_RATINGS } from '../flashcard-types';
import { FlashcardReviewCoordinator, type PendingReview } from '../flashcard-review-coordinator';
import { entry, entryId, pack, packId, unit, unitId, availability } from './study-fixtures';

const mockPush = jest.fn(), mockBack = jest.fn(), mockPronunciation = jest.fn(), mockStop = jest.fn(), mockToggle = jest.fn(), mockDispatch = jest.fn(), mockDismissTo = jest.fn();
const mockPlay = jest.fn(), mockPause = jest.fn(), mockPrepareAudio = jest.fn(), mockImage = jest.fn();
let mockRealAudio = false, mockLocalizedRatings = false;
let mockGranted = true, mockGuard: { prevent: boolean; callback: (event: unknown) => void };
let mockPending: PendingReview | null = null;
let mockCoordinator: FlashcardReviewCoordinator;
const mockLocale = { language: 'vi' };
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('react-native-reanimated', () => ({ ...jest.requireActual('react-native-reanimated/mock'), useReducedMotion: () => true }));
jest.mock('@/config/env', () => ({ getMobileEnv: () => ({ coreApiUrl: 'http://10.0.2.2:8080' }) }));
jest.mock('expo-router', () => ({ useIsFocused: () => true, useRouter: () => ({ push: mockPush, canGoBack: () => true, back: mockBack, replace: mockPush, dismissTo: mockDismissTo }), useNavigation: () => ({ dispatch: mockDispatch }), useFocusEffect: (fn: () => void) => jest.requireActual('react').useEffect(fn, [fn]) }));
jest.mock('expo-router/react-navigation', () => ({ usePreventRemove: (prevent: boolean, callback: (event: unknown) => void) => { mockGuard = { prevent, callback }; } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, args?: Record<string, unknown>) => {
 if (mockLocalizedRatings && (key.startsWith('vocabularyFlashcards.ratings.') || key === 'vocabularyFlashcards.interval' || key === 'vocabularyFlashcards.intervalMinutes' || key === 'vocabularyFlashcards.intervalHours')) {
  const resources = require('@lyreo/i18n').mobileI18nResources;
  const text = key.split('.').reduce((node: any, part: string) => node?.[part], resources[mockLocale.language].mobile);
  return text.replace(/{{(\w+)}}/g, (_: string, name: string) => String(args?.[name] ?? ''));
 }
 if (key === 'vocabularyFlashcards.a11y.newCard') return `${key}:${args?.position}/${args?.total}:${args?.term}`;
 return args?.seconds ? `${key}:${args.seconds}` : args?.days ? `${key}:${args.days}` : key;
}, i18n: mockLocale }) }));
jest.mock('@/components/ui/screen', () => ({ Screen: ({ children }: PropsWithChildren) => children }));
jest.mock('@/providers/AppThemeProvider', () => ({ useAppTheme: () => ({ colors: {} }), useOptionalAppTheme: () => ({ colors: {} }) }));
let mockMeasure = false;
jest.mock('@/features/account/learner-gate', () => ({ useOptionalLearnerGate: () => ({ status: 'ready', onboarded: mockMeasure, me: { id: 'learner' } }) }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/features/entitlement/use-entitlements', () => ({ useEntitlements: () => ({ isLoading: false, isError: false, getFeature: () => ({ granted: mockGranted }) }) }));
jest.mock('@/features/entitlement/upgrade-prompt-sheet', () => ({ UpgradePromptSheet: () => null }));
jest.mock('expo-image', () => {
  const { View } = require('react-native');
  return { Image: (props: object) => <View testID="warm-preview" {...props} /> };
});
jest.mock('@/media/auth-image', () => ({ AuthImage: (props: unknown) => { mockImage(props); return null; } }));
jest.mock('../flashcard-pending-store', () => ({ getFlashcardCoordinator: () => mockCoordinator }));
jest.mock('../use-vocabulary-audio', () => ({ useVocabularyAudio: (...args: unknown[]) => mockRealAudio ? jest.requireActual('../use-vocabulary-audio').useVocabularyAudio(...args) : ({ canPlay: true, playPronunciation: mockPronunciation, toggle: mockToggle, stop: mockStop, isLoading: false, isPlaying: false, error: null }) }));
jest.mock('@/auth/use-session', () => ({ useSession: () => ({ getValidAccessToken: mockToggle, refreshSession: mockToggle, invalidateSession: mockToggle }) }));
jest.mock('@/features/preferences/use-learner-preferences', () => ({ useLearnerPreferences: () => ({ preferences: { defaultPlaybackSpeed: 1 } }) }));
jest.mock('@/media/audio-cache', () => ({ ...jest.requireActual('@/media/audio-cache'), getCachedAudioUri: (...args: unknown[]) => mockPrepareAudio(...args) }));
jest.mock('@/media/use-audio-player', () => ({ useAudioPlayer: ({ sourceUri }: { sourceUri: string | null }) => ({ localUri: sourceUri, isLoading: false, isPlaying: false, error: null, play: mockPlay, pause: mockPause }) }));
jest.mock('../save-word-button', () => ({ SaveWordButton: () => null }));
jest.mock('../use-saved-vocabulary-status', () => ({ useSavedVocabularyStatus: () => ({ savedEntrySenseKeys: new Set(), isError: false }) }));

const previews = Object.fromEntries(FLASHCARD_RATINGS.map((rating, index) => [rating, { intervalDays: index + 2, nextReviewAt: '2026-12-03T00:00:00Z' }])) as FlashcardItem['intervalPreviews'];
function card(id = entryId): FlashcardItem { const source = entry({ id }); return { ...source, entryId: id, unitId, unitLevel: 'A1', reviewCount: 0, lapseCount: 0, stability: 0, difficulty: 0, nextReviewAt: null, srsState: 'NEW', intervalPreviews: previews }; }
function deck(items = [card()]): FlashcardDeck { return { packId, unitId, scope: 'DUE_AND_NEW', counts: { dueAndNewUnit: 29, allUnit: 29, dueAndNewPack: 1828, allPack: 1828, dueCount: 0, newCount: 29, learningCount: 0, masteredCount: 0 }, items }; }
function requestHandler(review?: (path: string, init?: RequestInit) => unknown, items = [card()]) {
  return jest.fn(async (path: string, init?: RequestInit) => {
    if (path.includes('/flashcard-review')) return review ? review(path, init) : { ...card(path.split('/')[5]), packId, reviewCount: 1 };
    if (path.includes('/flashcards?')) return deck(items);
    if (path === `/api/v1/vocabulary/units/${unitId}`) return unit();
    return { pack, units: [unit()], modeAvailability: availability, attribution: null };
  });
}
const clients: QueryClient[] = [];
function harness() {
 const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }); clients.push(client);
 const Wrapper = ({ children }: PropsWithChildren) => <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 24, bottom: 24, left: 0, right: 0 } }}><QueryClientProvider client={client}>{children}<PortalHost /></QueryClientProvider></SafeAreaProvider>;
 return { Wrapper, client };
}
beforeEach(() => {
 jest.clearAllMocks(); mockPending = null; mockGranted = true; mockRealAudio = false; mockLocalizedRatings = false; mockLocale.language = 'vi';
 mockCoordinator = new FlashcardReviewCoordinator('learner', 'local', { read: async () => mockPending, write: async value => { mockPending = value; }, remove: async () => { mockPending = null; } }, () => 'stable-key', () => Date.now());
});
afterEach(() => { clients.splice(0).forEach(client => client.clear()); jest.restoreAllMocks(); });
async function open(request = requestHandler(), packOnly = false) {
 jest.mocked(useApiClient).mockReturnValue({ request: request as never });
 const { Wrapper, client } = harness();
 const view = await render(<Wrapper><VocabularyFlashcardsScreen packId={packOnly ? packId : null} unitId={packOnly ? null : unitId} /></Wrapper>);
 await waitFor(() => expect(view.getByRole('button', { name: 'vocabularyFlashcards.start' })).toBeTruthy());
 return { view, client, Wrapper };
}
it('uses real Unit/Pack scope params, validates 1–200 and leaves server counts intact', async () => {
 const request = requestHandler(); const { view } = await open(request, true);
 expect(request.mock.calls.some(([path]) => path.includes(`packId=${packId}`) && path.includes('scope=DUE_AND_NEW'))).toBe(true);
 await fireEvent.press(view.getByRole('tab', { name: 'vocabularyFlashcards.all' }));
 await waitFor(() => expect(request.mock.calls.some(([path]) => path.includes('scope=ALL'))).toBe(true));
 const sentLimit = (limit: string) => request.mock.calls.some(([path]) =>
  path.includes('/flashcards?') && new URLSearchParams(path.split('?')[1]).get('limit') === limit);
 jest.useFakeTimers();
 try {
  await fireEvent.changeText(view.getByLabelText('vocabularyFlashcards.limitLabel'), '201');
  expect(view.getByText('vocabularyFlashcards.limitError')).toBeTruthy();
  await act(async () => { jest.advanceTimersByTime(350); });
  expect(sentLimit('201')).toBe(false);
  await fireEvent.changeText(view.getByLabelText('vocabularyFlashcards.limitLabel'), '1');
  await act(async () => { jest.advanceTimersByTime(349); });
  expect(sentLimit('1')).toBe(false);
  await act(async () => { jest.advanceTimersByTime(1); });
  await waitFor(() => expect(sentLimit('1')).toBe(true));
 } finally { await view.unmount(); jest.useRealTimers(); }
});
for (const rating of FLASHCARD_RATINGS) it(`${rating}: meaning hidden until flip; previews and immutable review identity; confirmed summary only`, async () => {
 const request = requestHandler(); const { view, client } = await open(request); const invalidate = jest.spyOn(client, 'invalidateQueries');
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
 expect(view.queryByText('quả táo')).toBeNull(); expect(view.queryByRole('button', { name: /vocabularyFlashcards.ratings/ })).toBeNull();
 expect(view.getByRole('button', { name: 'apple. vocabularyFlashcards.flip' })).toBeTruthy();
 expect(view.getByText('vocabularyCollections.srsBadge.NEW')).toBeTruthy();
 await fireEvent.press(view.getAllByRole('button', { name: 'vocabularyFlashcards.flip' })[0]);
 expect(view.getByText('quả táo')).toBeTruthy();
 const days = previews[rating].intervalDays;
 const button = view.getByRole('button', { name: `vocabularyFlashcards.ratings.${rating}, vocabularyFlashcards.interval:${days}` });
 await fireEvent.press(button);
 await waitFor(() => expect(view.getByText('vocabularyFlashcards.summaryTitle')).toBeTruthy());
 const calls = request.mock.calls.filter(([path]) => path.includes('/flashcard-review'));
 expect(calls).toHaveLength(1); expect(JSON.parse(calls[0][1]?.body as string)).toEqual({ rating, expectedReviewCount: 0 });
 expect(calls[0][1]).toMatchObject({ idempotencyKey: 'stable-key' });
 expect(invalidate).toHaveBeenCalledWith({ queryKey: ['vocabulary', 'unit', unitId] });
 expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ['curriculum'] });
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.backToContent' }));
 expect(mockDismissTo).toHaveBeenCalledWith({ pathname: '/(app)/vocabulary-unit', params: { unitId } });
 await view.unmount();
});
it('lost response locks other ratings, retries the same key, and does not count until receipt', async () => {
 let attempts = 0; const request = requestHandler(() => { if (++attempts === 1) throw new ApiError({ kind: 'timeout' }); return { ...card(), packId, reviewCount: 1 }; });
 const { view } = await open(request); await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
 await fireEvent.press(view.getAllByRole('button', { name: 'vocabularyFlashcards.flip' })[0]);
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.ratings.GOOD, vocabularyFlashcards.interval:4' }));
 await waitFor(() => expect(view.getByText('vocabularyFlashcards.errors.uncertain')).toBeTruthy());
 expect(view.queryByText('vocabularyFlashcards.summaryTitle')).toBeNull();
 expect(view.getByRole('button', { name: 'vocabularyFlashcards.ratings.EASY, vocabularyFlashcards.interval:5' })).toBeDisabled();
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.retrySame' }));
 await waitFor(() => expect(view.getByText('vocabularyFlashcards.summaryTitle')).toBeTruthy());
 expect(attempts).toBe(2); const calls = request.mock.calls.filter(([path]) => path.includes('/flashcard-review')); expect(calls[0][1]?.body).toBe(calls[1][1]?.body);
 await view.unmount();
});
it('STALE_REVISION requires explicit reload and another flip, without automatically posting a new rating', async () => {
 const request = requestHandler(() => { throw new ApiError({ kind: 'conflict', status: 409, code: 'STALE_REVISION' }); });
 const { view } = await open(request); await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
 await fireEvent.press(view.getAllByRole('button', { name: 'vocabularyFlashcards.flip' })[0]);
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.ratings.GOOD, vocabularyFlashcards.interval:4' }));
 await waitFor(() => expect(view.getByRole('button', { name: 'vocabularyFlashcards.reload' })).toBeTruthy());
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.reload' }));
 await waitFor(() => expect(view.getByText('vocabularyFlashcards.reloaded')).toBeTruthy());
 expect(view.queryByText('quả táo')).toBeNull(); expect(request.mock.calls.filter(([path]) => path.includes('/flashcard-review'))).toHaveLength(1);
 await view.unmount();
});
it('retains the session queue across cache invalidation, resets flip, and AGAIN is not requeued', async () => {
 const items = [card(), { ...card('second'), term: 'banana' }]; const request = requestHandler((_path) => ({ ...items[0], packId, reviewCount: 1 }), items);
 const { view, client } = await open(request); await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
 client.setQueryData(['vocabulary', 'flashcards', { unitId, scope: 'DUE_AND_NEW', limit: 30 }], deck([]));
 await fireEvent.press(view.getAllByRole('button', { name: 'vocabularyFlashcards.flip' })[0]);
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.ratings.AGAIN, vocabularyFlashcards.interval:2' }));
 await waitFor(() => expect(view.getByText('banana')).toBeTruthy()); expect(view.queryByText('quả táo')).toBeNull();
 expect(mockStop).toHaveBeenCalled(); expect(mockGuard.prevent).toBe(false);
 await view.unmount();
});

it.each([200, 206])('recovers a bad or partial next-card image (%s) without recording a review', async status => {
  const second = { ...card('second'), term: 'banana', imageUrl: '/api/v1/vocabulary/entries/second/media/image',
    usAudioUrl: '/api/v1/vocabulary/entries/second/media/us' };
  const request = requestHandler(undefined, [card(), second]);
  const requestRaw = jest.fn(async () => ({
    ok: true, status, notModified: false, data: new ArrayBuffer(12),
    headers: new Headers({ 'Content-Type': 'image/webp' }),
  }));
  mockPrepareAudio.mockResolvedValue('file:///preview');
  jest.mocked(useApiClient).mockReturnValue({ request: request as never, requestRaw });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><VocabularyFlashcardsScreen unitId={unitId} packId={null} /></Wrapper>);
  try {
    await fireEvent.press(await view.findByRole('button', { name: 'vocabularyFlashcards.start' }));
    await waitFor(() => expect(mockPrepareAudio).toHaveBeenCalledWith(
      'http://10.0.2.2:8080' + second.usAudioUrl, expect.anything(),
      expect.objectContaining({ cacheKey: 'vocabulary:second:7:us' }),
    ), { timeout: 2500 });
    expect(requestRaw).toHaveBeenCalledTimes(1);
    await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.nextCard' }));
    if (status === 200) {
      await fireEvent(await view.findByTestId('warm-preview'), 'error', { error: 'Decode failed' });
    }
    await waitFor(() => expect(mockImage).toHaveBeenCalledWith(expect.objectContaining({
      uri: 'http://10.0.2.2:8080' + second.imageUrl, cacheKey: 'vocabulary-entry:second:7:image',
    })));
    expect(view.queryByTestId('warm-preview')).toBeNull();
    expect(request.mock.calls.some(([path]) => path.includes('/flashcard-review'))).toBe(false);
  } finally {
    await view.unmount();
  }
});

it('can browse cards in both directions and resets the reveal without recording a review', async () => {
 const items = [card(), { ...card('second'), term: 'banana' }];
 const request = requestHandler(undefined, items);
 const { view } = await open(request);
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.nextCard' }));
 expect(await view.findByText('banana')).toBeTruthy();
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.flip' }));
 expect(view.getByRole('button', { name: 'vocabularyFlashcards.ratings.GOOD, vocabularyFlashcards.interval:4' })).toBeTruthy();
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.previousCard' }));
 expect(await view.findByText('apple')).toBeTruthy();
 expect(view.queryByRole('button', { name: /vocabularyFlashcards.ratings.GOOD/ })).toBeNull();
 expect(request.mock.calls.some(([path]) => path.includes('/flashcard-review'))).toBe(false);
 await view.unmount();
});

it('acknowledges a restored receipt without resending or counting it in a new session', async () => {
 mockPending = { version: 1, learnerId: 'learner', backend: 'local', key: 'saved-key', entryId, unitId, packId, rating: 'HARD', expectedReviewCount: 0, createdAt: 1, receipt: { ...card(), packId, reviewCount: 1 } };
 const request = requestHandler(); const { view } = await open(request);
 expect(view.getByRole('button', { name: 'vocabularyFlashcards.start' })).toBeDisabled();
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.acceptReceipt' }));
 await waitFor(() => expect(view.getByText('vocabularyFlashcards.receiptAccepted')).toBeTruthy());
 expect(view.queryByText('vocabularyFlashcards.summaryTitle')).toBeNull();
 expect(request.mock.calls.filter(([path]) => path.includes('/flashcard-review'))).toHaveLength(0);
 expect(mockPending).toBeNull(); await view.unmount();
});
it.each(['receipt', 'rejected'] as const)('settles a known %s without fetching unavailable old content or posting another rating', async kind => {
 const oldUnitId = '90000000-0000-4000-8000-000000000009';
 mockPending = { version: 1, learnerId: 'learner', backend: 'local', key: 'saved-key', entryId, unitId: oldUnitId, packId, rating: 'HARD', expectedReviewCount: 0, createdAt: 1,
  ...(kind === 'receipt' ? { receipt: { ...card(), unitId: oldUnitId, packId, reviewCount: 1 } } : { blocked: 'REJECTED' as const }) };
 const request = requestHandler(); const { view } = await open(request);
 await fireEvent.press(view.getByRole('button', { name: kind === 'receipt' ? 'vocabularyFlashcards.acceptReceipt' : 'vocabularyFlashcards.dismissRejected' }));
 await waitFor(() => expect(view.getByRole('button', { name: 'vocabularyFlashcards.start' })).toBeEnabled());
 expect(mockPending).toBeNull();
 expect(request.mock.calls.some(([path]) => path.includes(oldUnitId) || path.includes('/flashcard-review'))).toBe(false);
 expect(view.queryByText('vocabularyFlashcards.summaryTitle')).toBeNull();
 await view.unmount();
});
it('can acknowledge a receipt even when its Unit is now hidden, without exposing content', async () => {
 mockPending = { version: 1, learnerId: 'learner', backend: 'local', key: 'saved-key', entryId, unitId, packId, rating: 'HARD', expectedReviewCount: 0, createdAt: 1, receipt: { ...card(), packId, reviewCount: 1 } };
 const request = jest.fn(async (_path: string) => { throw new ApiError({ kind: 'notFound', status: 404 }); });
 jest.mocked(useApiClient).mockReturnValue({ request }); const { Wrapper } = harness();
 const view = await render(<Wrapper><VocabularyFlashcardsScreen unitId={unitId} packId={null} /></Wrapper>);
 await waitFor(() => expect(view.getByRole('button', { name: 'vocabularyFlashcards.acceptReceipt' })).toBeTruthy());
 expect(view.queryByText('apple')).toBeNull();
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.acceptReceipt' }));
 await waitFor(() => expect(mockPending).toBeNull());
 expect(request.mock.calls.every(([path]) => !path.includes('/flashcard-review'))).toBe(true);
 await view.unmount();
});
it('never offers to discard an unresolved review after restart', async () => {
 mockPending = { version: 1, learnerId: 'learner', backend: 'local', key: 'saved-key', entryId, unitId, packId, rating: 'HARD', expectedReviewCount: 0, createdAt: 1 };
 const request = requestHandler(); const { view } = await open(request);
 expect(view.queryByRole('button', { name: 'vocabularyFlashcards.dismissRejected' })).toBeNull();
 expect(view.queryByRole('button', { name: 'vocabularyFlashcards.acceptReceipt' })).toBeNull();
 expect(view.getByRole('button', { name: 'vocabularyFlashcards.start' })).toBeDisabled();
 expect(request.mock.calls.some(([path]) => path.includes('/flashcard-review'))).toBe(false);
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.recover' }));
 await waitFor(() => expect(view.getByText('vocabularyFlashcards.receiptAccepted')).toBeTruthy());
 const calls = request.mock.calls.filter(([path]) => path.includes('/flashcard-review'));
 expect(calls).toHaveLength(1); expect(calls[0][1]).toMatchObject({ idempotencyKey: 'saved-key', body: JSON.stringify({ rating: 'HARD', expectedReviewCount: 0 }) });
 expect(view.queryByText('vocabularyFlashcards.summaryTitle')).toBeNull();
 await view.unmount();
});
it('resolves an uncertain request against Core even if its Unit is hidden; a definitive 404 can then be cleared', async () => {
 mockPending = { version: 1, learnerId: 'learner', backend: 'local', key: 'saved-key', entryId, unitId, packId, rating: 'GOOD', expectedReviewCount: 0, createdAt: 1 };
 const request = jest.fn(async (_path: string) => { throw new ApiError({ kind: 'notFound', status: 404 }); });
 jest.mocked(useApiClient).mockReturnValue({ request }); const { Wrapper } = harness();
 const view = await render(<Wrapper><VocabularyFlashcardsScreen unitId={unitId} packId={null} /></Wrapper>);
 await waitFor(() => expect(view.getByRole('button', { name: 'vocabularyFlashcards.recover' })).toBeTruthy());
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.recover' }));
 await waitFor(() => expect(view.getByRole('button', { name: 'vocabularyFlashcards.dismissRejected' })).toBeTruthy());
 expect(request.mock.calls.filter(([path]) => path.includes('/flashcard-review'))).toHaveLength(1);
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.dismissRejected' }));
 await waitFor(() => expect(mockPending).toBeNull());
 expect(view.queryByText('apple')).toBeNull(); await view.unmount();
});
it('Back leaves freely during idle browsing and intercepts only when a review write is in-flight or pending', async () => {
 const { view } = await open(); await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
 expect(mockGuard.prevent).toBe(false);
 await view.unmount();

 mockPending = { version: 1, learnerId: 'learner', backend: 'local', key: 'saved-key', entryId, unitId, packId, rating: 'HARD', expectedReviewCount: 0, createdAt: 1 };
 const pendingView = await open();
 expect(mockGuard.prevent).toBe(true);
 await act(async () => mockGuard.callback({ data: { action: { type: 'GO_BACK' } } }));
 await waitFor(() => expect(pendingView.view.getByText('vocabularyFlashcards.leaveTitle')).toBeTruthy());
 expect(mockDispatch).not.toHaveBeenCalled();
 await fireEvent.press(pendingView.view.getByRole('button', { name: 'vocabularyFlashcards.leave' }));
 await waitFor(() => expect(mockDispatch).toHaveBeenCalledWith({ type: 'GO_BACK' })); await pendingView.view.unmount();
});
it('empty deck has no start action and server denial never exposes cached protected cards', async () => {
 const request = requestHandler(undefined, []); jest.mocked(useApiClient).mockReturnValue({ request: request as never });
 const { Wrapper } = harness(); const view = await render(<Wrapper><VocabularyFlashcardsScreen unitId={unitId} packId={null} /></Wrapper>);
 await waitFor(() => expect(view.getByText('vocabularyFlashcards.empty')).toBeTruthy()); expect(view.queryByRole('button', { name: 'vocabularyFlashcards.start' })).toBeNull();
 await view.unmount();
 const denied = jest.fn(async (path: string) => { if (path.includes('/units/')) throw new ApiError({ kind: 'forbidden', status: 403 }); return { pack, units: [], modeAvailability: availability, attribution: null }; });
 jest.mocked(useApiClient).mockReturnValue({ request: denied as never }); const h = harness();
 const locked = await render(<h.Wrapper><VocabularyFlashcardsScreen unitId={unitId} packId={null} /></h.Wrapper>);
 await waitFor(() => expect(locked.getByText('vocabularyStudy.errors.access')).toBeTruthy());
 expect(locked.queryByText('apple')).toBeNull(); expect(denied.mock.calls.some(([path]) => path.includes('/flashcards?'))).toBe(false); await locked.unmount();
});

async function startAndRate(view: Awaited<ReturnType<typeof open>>['view']) {
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
 await fireEvent.press(view.getAllByRole('button', { name: 'vocabularyFlashcards.flip' })[0]);
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.ratings.GOOD, vocabularyFlashcards.interval:4' }));
}
it.each([400, 404, 422])('can end a mid-session %s rejection even if reloading the deck fails', async status => {
 let removed = false;
 const base = requestHandler(() => { removed = true; throw new ApiError({ kind: 'notFound', status }); });
 const request = jest.fn(async (path: string, init?: RequestInit) => {
  if (removed && path.includes('/flashcards?')) throw new ApiError({ kind: 'notFound', status: 404 });
  return base(path, init);
 });
 const { view } = await open(request); await startAndRate(view);
 await waitFor(() => expect(mockPending?.blocked).toBe('REJECTED'));
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.reload' }));
 await waitFor(() => expect(request.mock.calls.filter(([path]) => path.includes('/flashcards?'))).toHaveLength(2));
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.endRejectedSession' }));
 await waitFor(() => expect(view.getByText('vocabularyFlashcards.summaryTitle')).toBeTruthy());
 expect(mockPending).toBeNull();
 expect(view.getAllByText('0')).toHaveLength(4);
 expect(base.mock.calls.filter(([path]) => path.includes('/flashcard-review'))).toHaveLength(1);
 await view.unmount();
});
it('resolves a rejected review when reload succeeds but the old entry is absent', async () => {
 let removed = false; const base = requestHandler(() => { removed = true; throw new ApiError({ kind: 'notFound', status: 404 }); });
 const request = jest.fn(async (path: string, init?: RequestInit) => removed && path.includes('/flashcards?') ? deck([]) : base(path, init));
 const { view } = await open(request); await startAndRate(view);
 await waitFor(() => expect(mockPending?.blocked).toBe('REJECTED'));
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.reload' }));
 await waitFor(() => expect(view.getByRole('button', { name: 'vocabularyFlashcards.endRejectedSession' })).toBeEnabled());
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.endRejectedSession' }));
 await waitFor(() => expect(mockPending).toBeNull());
 expect(view.getAllByText('0')).toHaveLength(4); await view.unmount();
});
it('does not discard a known rejection or advance the session if storage acknowledgement fails', async () => {
 const request = requestHandler(() => { throw new ApiError({ kind: 'notFound', status: 404 }); });
 const { view } = await open(request); await startAndRate(view);
 await waitFor(() => expect(mockPending?.blocked).toBe('REJECTED'));
 const acknowledge = jest.spyOn(mockCoordinator, 'acknowledge').mockRejectedValue(new Error('disk unavailable'));
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.endRejectedSession' }));
 await waitFor(() => expect(acknowledge).toHaveBeenCalled());
 expect(mockPending?.blocked).toBe('REJECTED'); expect(view.queryByText('vocabularyFlashcards.summaryTitle')).toBeNull();
 await view.unmount();
});
it('uncertain network failures cannot use the terminal rejection exit', async () => {
 const { view } = await open(requestHandler(() => { throw new ApiError({ kind: 'network' }); })); await startAndRate(view);
 await waitFor(() => expect(view.getByText('vocabularyFlashcards.errors.uncertain')).toBeTruthy());
 expect(mockPending?.blocked).toBeUndefined(); expect(mockPending?.key).toBe('stable-key');
 expect(view.queryByRole('button', { name: 'vocabularyFlashcards.endRejectedSession' })).toBeNull();
 await view.unmount();
});
it('fails closed on storage restore failure and allows explicitly retrying restore', async () => {
 const restore = jest.spyOn(mockCoordinator, 'restore').mockRejectedValueOnce(new Error('disk unavailable'));
 const request = requestHandler(); const { view } = await open(request);
 expect(view.getByRole('button', { name: 'vocabularyFlashcards.start' })).toBeDisabled();
 expect(view.getByText('vocabularyFlashcards.errors.storage')).toBeTruthy();
 expect(request.mock.calls.some(([path]) => path.includes('/flashcard-review'))).toBe(false);
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.restorePending' }));
 await waitFor(() => expect(view.getByRole('button', { name: 'vocabularyFlashcards.start' })).toBeEnabled());
 expect(restore).toHaveBeenCalledTimes(2); expect(mockPending).toBeNull(); await view.unmount();
});
it('never overwrites an existing unknown intent while storage restoration is failing', async () => {
 mockPending = { version: 1, learnerId: 'learner', backend: 'local', key: 'older-key', entryId, unitId, packId, rating: 'HARD', expectedReviewCount: 0, createdAt: 1 };
 const original = { ...mockPending };
 jest.spyOn(mockCoordinator, 'restore').mockRejectedValueOnce(new Error('storage read failed'));
 const request = requestHandler(); const { view } = await open(request);
 expect(view.getByRole('button', { name: 'vocabularyFlashcards.start' })).toBeDisabled();
 expect(mockPending).toEqual(original);
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.restorePending' }));
 await waitFor(() => expect(view.getByRole('button', { name: 'vocabularyFlashcards.recover' })).toBeTruthy());
 expect(view.getByRole('button', { name: 'vocabularyFlashcards.start' })).toBeDisabled();
 expect(mockPending).toEqual(original); expect(request.mock.calls.some(([path]) => path.includes('/flashcard-review'))).toBe(false);
 await view.unmount();
});
it('honors 429 Retry-After at screen level and retries the frozen review only after cooldown', async () => {
 let attempts = 0; const request = requestHandler(() => { if (++attempts === 1) throw new ApiError({ kind: 'rateLimited', status: 429, retryAfterSeconds: 3 }); return { ...card(), packId, reviewCount: 1 }; });
 const { view } = await open(request);
 jest.useFakeTimers();
 try {
  await startAndRate(view);
  await waitFor(() => expect(mockPending?.retryAt).toBe(mockPending!.createdAt + 3000));
  const retry = view.getByRole('button', { name: 'lexicon.retryIn:3' }); expect(retry).toBeDisabled();
  await fireEvent.press(retry); expect(attempts).toBe(1);
  await act(async () => { jest.advanceTimersByTime(2000); });
  expect(view.getByRole('button', { name: 'lexicon.retryIn:1' })).toBeDisabled();
  await act(async () => { jest.advanceTimersByTime(1000); });
  await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.retrySame' }));
  await waitFor(() => expect(view.getByText('vocabularyFlashcards.summaryTitle')).toBeTruthy());
  const calls = request.mock.calls.filter(([path]) => path.includes('/flashcard-review'));
  expect(calls).toHaveLength(2); expect(calls[1][1]).toMatchObject({ idempotencyKey: 'stable-key', body: calls[0][1]?.body });
  expect(mockPending).toBeNull();
 } finally { await view.unmount(); jest.useRealTimers(); }
});
it('revoking Plus mid-session unmounts the protected card/player and preserves an uncertain pending review', async () => {
 const base = requestHandler(() => { throw new ApiError({ kind: 'timeout' }); });
 const request = jest.fn(async (path: string, init?: RequestInit) => path === `/api/v1/vocabulary/units/${unitId}` ? { ...unit(), accessMode: 'FEATURE', requiredFeatureKey: 'vocabulary.plus-packs' } : base(path, init));
 const { view, Wrapper } = await open(request); await startAndRate(view);
 await waitFor(() => expect(mockPending?.key).toBe('stable-key'));
 mockStop.mockClear(); mockGranted = false;
 await view.rerender(<Wrapper><VocabularyFlashcardsScreen unitId={unitId} packId={null} /></Wrapper>);
 expect(view.getByText('vocabularyStudy.errors.access')).toBeTruthy();
 expect(view.queryByText('apple')).toBeNull(); expect(view.queryByText('quả táo')).toBeNull();
 expect(view.queryByRole('button', { name: /vocabularyFlashcards.ratings/ })).toBeNull();
 expect(view.queryByRole('button', { name: /vocabularyStudy.listen/ })).toBeNull(); expect(mockStop).toHaveBeenCalled();
 expect(mockPending?.key).toBe('stable-key'); expect(mockPending?.blocked).toBeUndefined();
 expect(base.mock.calls.filter(([path]) => path.includes('/flashcard-review'))).toHaveLength(1); await view.unmount();
});
it('revoking Plus prevents an old in-flight audio download from playing at the actual screen boundary', async () => {
 mockRealAudio = true;
 let resolve!: (uri: string) => void;
 mockPrepareAudio.mockReturnValue(new Promise<string>(done => { resolve = done; }));
 const base = requestHandler();
 const request = jest.fn(async (path: string, init?: RequestInit) => path === `/api/v1/vocabulary/units/${unitId}` ? { ...unit(), accessMode: 'FEATURE', requiredFeatureKey: 'vocabulary.plus-packs' } : base(path, init));
 const { view, Wrapper } = await open(request);
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
 await fireEvent.press(view.getAllByRole('button', { name: 'vocabularyStudy.listen' })[0]);
 expect(mockPrepareAudio).toHaveBeenCalledTimes(1);
 mockGranted = false;
 await view.rerender(<Wrapper><VocabularyFlashcardsScreen unitId={unitId} packId={null} /></Wrapper>);
 expect(mockPause).toHaveBeenCalled(); expect(view.queryByText('apple')).toBeNull();
 await act(async () => { resolve('file:///cache/old.mp3'); });
 expect(mockPlay).not.toHaveBeenCalled();
 expect(view.queryByRole('button', { name: /vocabularyFlashcards.ratings/ })).toBeNull();
 expect(request.mock.calls.some(([path]) => path.includes('/flashcard-review'))).toBe(false); await view.unmount();
});

it('keeps the same pronunciation control and IPA in place while audio prepares', async () => {
 mockRealAudio = true;
 let resolve!: (uri: string) => void;
 mockPrepareAudio.mockReturnValue(new Promise<string>(done => { resolve = done; }));
 const { view } = await open(requestHandler());
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
 const pronunciation = view.getAllByRole('button', { name: 'vocabularyStudy.listen' })[0];
 const notation = view.getByText('/ˈæpəl/');
 await fireEvent.press(pronunciation);
 expect(view.getAllByRole('button', { name: 'vocabularyStudy.listen' })[0]).toBe(pronunciation);
 expect(pronunciation.props.accessibilityState.busy).toBe(true);
 expect(view.getByText('/ˈæpəl/')).toBe(notation);
 expect(view.queryByText('vocabularyStudy.preparingAudio')).toBeNull();
 await act(async () => { resolve('file:///cache/word.mp3'); });
 await waitFor(() => expect(pronunciation.props.accessibilityState.busy).toBe(false));
 await view.unmount();
});
it.each([false, true])('can settle a definitive rejection after the active %s scope is hidden', async packOnly => {
 let hidden = false;
 const base = requestHandler(() => { hidden = true; throw new ApiError({ kind: 'notFound', status: 404 }); });
 const request = jest.fn(async (path: string, init?: RequestInit) => {
  if (hidden && !path.includes('/flashcard-review')) throw new ApiError({ kind: 'notFound', status: 404 });
  return base(path, init);
 });
 const { view, client } = await open(request, packOnly); await startAndRate(view);
 await waitFor(() => expect(mockPending?.blocked).toBe('REJECTED'));
 await act(async () => { await client.invalidateQueries({ queryKey: ['vocabulary', packOnly ? 'pack' : 'unit', packOnly ? packId : unitId] }); });
 await waitFor(() => expect(view.getByText('vocabularyStudy.errors.notFound')).toBeTruthy());
 expect(view.queryByText('apple')).toBeNull();
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.endRejectedSession' }));
 await waitFor(() => expect(mockPending).toBeNull());
 expect(base.mock.calls.filter(([path]) => path.includes('/flashcard-review'))).toHaveLength(1); await view.unmount();
});
it('keeps the flip target mounted and announces only flips/new cards without leaking the answer', async () => {
 const announce = jest.spyOn(Native.AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
 const items = [card(), { ...card('second'), term: 'banana' }];
 const request = requestHandler(() => ({ ...card(), packId, reviewCount: 1 }), items);
 const { view, Wrapper } = await open(request);
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
 const target = view.getByRole('button', { name: 'vocabularyFlashcards.flip' });
 const cardFace = view.getByRole('button', { name: 'apple. vocabularyFlashcards.flip' });
 expect(view.queryByText('quả táo')).toBeNull(); expect(JSON.stringify(announce.mock.calls)).not.toContain('quả táo');
 expect(announce).toHaveBeenCalledTimes(1);
 expect(announce).toHaveBeenLastCalledWith('vocabularyFlashcards.a11y.newCard:1/2:apple');
 await view.rerender(<Wrapper><VocabularyFlashcardsScreen unitId={unitId} packId={null} /></Wrapper>);
 expect(announce).toHaveBeenCalledTimes(1);
 await fireEvent.press(cardFace);
 expect(view.getByRole('button', { name: 'vocabularyFlashcards.showFront' })).toBe(target);
 expect(announce).toHaveBeenCalledTimes(2);
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.ratings.GOOD, vocabularyFlashcards.interval:4' }));
 await waitFor(() => expect(view.getByText('banana')).toBeTruthy());
 expect(announce).toHaveBeenCalledTimes(3);
 expect(announce).toHaveBeenLastCalledWith('vocabularyFlashcards.a11y.newCard:2/2:banana');
 await view.unmount(); announce.mockRestore();
});
it.each([['en', 1], ['en', 1.3], ['en', 1.5], ['en', 2], ['vi', 1], ['vi', 1.3], ['vi', 1.5], ['vi', 2]] as const)('uses accessible %s rating labels at font scale %s', async (language, fontScale) => {
 mockLocale.language = language; mockLocalizedRatings = true;
 const dimensions = jest.spyOn(Native.Dimensions, 'get').mockReturnValue({ width: 360, height: 640, scale: 2, fontScale });
 const { view } = await open();
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
 await fireEvent.press(view.getAllByRole('button', { name: 'vocabularyFlashcards.flip' })[0]);
 const labels = language === 'vi' ? ['Học lại', 'Khó', 'Nhớ được', 'Dễ'] : ['Again', 'Hard', 'Good', 'Easy'];
 const expectedStyle = fontScale >= 1.5
  ? ({ width: '100%' } as const)
  : fontScale >= 1.3
    ? ({ width: '48%' } as const)
    : ({ flex: 1 } as const);
 for (const label of labels) expect(view.getByRole('button', { name: new RegExp(`^${label},`) })).toHaveStyle(expectedStyle);
 await view.unmount(); dimensions.mockRestore();
});
it('does not fetch on every limit keystroke, keeps counts while empty and starts only the confirmed deck', async () => {
 const request = requestHandler(); const { view } = await open(request);
 const input = view.getByLabelText('vocabularyFlashcards.limitLabel');
 const countDeckRequests = () => request.mock.calls.filter(([path]) => path.includes('/flashcards?')).length;
 const initial = countDeckRequests();
 await fireEvent.changeText(input, '');
 expect(view.getByText('vocabularyFlashcards.counts')).toBeTruthy();
 expect(view.getByRole('button', { name: 'vocabularyFlashcards.start' })).toBeDisabled();
 await fireEvent.changeText(input, '1'); await fireEvent.changeText(input, '12'); await fireEvent.changeText(input, '123');
 expect(countDeckRequests()).toBe(initial);
 await fireEvent(input, 'blur');
 await waitFor(() => expect(request.mock.calls.some(([path]) => path.includes('limit=123'))).toBe(true));
 expect(request.mock.calls.some(([path]) => /limit=(1|12)&/.test(path))).toBe(false);
 await fireEvent.changeText(input, '201'); await fireEvent(input, 'blur');
 expect(view.getByRole('button', { name: 'vocabularyFlashcards.start' })).toBeDisabled();
 expect(request.mock.calls.some(([path]) => path.includes('limit=201'))).toBe(false); await view.unmount();
});
it('cancels the old limit/scope request and never starts that stale deck', async () => {
 let oldSignal: AbortSignal | null | undefined, resolveOld!: (value: FlashcardDeck) => void;
 const old = new Promise<FlashcardDeck>(done => { resolveOld = done; });
 const base = requestHandler();
 const request = jest.fn(async (path: string, init?: RequestInit) => {
  if (path.includes('/flashcards?') && path.includes('limit=1&')) {
   if (path.includes('scope=DUE_AND_NEW')) { oldSignal = init?.signal; return old; }
   return { ...deck([{ ...card('second'), term: 'banana' }]), scope: 'ALL' };
  }
  return base(path, init);
 });
 const { view } = await open(request); const input = view.getByLabelText('vocabularyFlashcards.limitLabel');
 await fireEvent.changeText(input, '1'); await fireEvent(input, 'blur');
 await waitFor(() => expect(oldSignal).toBeTruthy());
 expect(view.queryByRole('button', { name: 'vocabularyFlashcards.start' })).toBeNull();
 await fireEvent.press(view.getByRole('tab', { name: 'vocabularyFlashcards.all' }));
 await waitFor(() => expect(view.getByRole('button', { name: 'vocabularyFlashcards.start' })).toBeEnabled());
 expect(oldSignal?.aborted).toBe(true);
 await act(async () => { resolveOld(deck()); });
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
 expect(view.getByText('banana')).toBeTruthy(); expect(view.queryByText('apple')).toBeNull(); await view.unmount();
});
it('shows one bilingual meaning and example on the back without reserving a missing image block', async () => {
 const item = { ...card(), imageUrl: null };
 item.content.senses.push({ pos: 'n', definitionEn: 'another sense', meaningVi: 'nghĩa khác' });
 const { view } = await open(requestHandler(undefined, [item]));
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
 await fireEvent.press(view.getAllByRole('button', { name: 'vocabularyFlashcards.flip' })[0]);
 expect(view.getByText('quả táo')).toBeTruthy();
 expect(view.getByText('An apple a day.')).toBeTruthy();
 expect(view.getByText('a fruit')).toBeTruthy();
 expect(view.getByText(item.content.examplesVi![0]!)).toBeTruthy();
 expect(view.getByText('/ˈæpəl/')).toBeTruthy();
 expect(view.queryByText('nghĩa khác')).toBeNull();
 expect(view.queryByText('She ate an apple.')).toBeNull();
 expect(mockImage).not.toHaveBeenCalled(); await view.unmount();
});

it('autoplays only a front-to-back flip intent, never a rerender or back-to-front flip', async () => {
 const { view } = await open(requestHandler());
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
 expect(mockPronunciation).not.toHaveBeenCalled();
 await fireEvent.press(view.getAllByRole('button', { name: 'vocabularyFlashcards.flip' })[0]); expect(mockPronunciation).toHaveBeenCalledTimes(1);
 await fireEvent.press(view.getAllByRole('button', { name: 'vocabularyFlashcards.showFront' })[0]); expect(mockPronunciation).toHaveBeenCalledTimes(1);
 await fireEvent.press(view.getAllByRole('button', { name: 'vocabularyFlashcards.flip' })[0]); expect(mockPronunciation).toHaveBeenCalledTimes(2);
 expect(mockStop).toHaveBeenCalled(); await view.unmount();
});

it('skips via skip action and rates the displayed card without losing skipped cards', async () => {
 const secondId = '30000000-0000-4000-8000-000000000009';
 const request = requestHandler(undefined, [card(), { ...card(secondId), term: 'banana' }]);
 const { view } = await open(request);
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
 expect(view.getByText('apple')).toBeTruthy();
 await fireEvent.press(view.getAllByRole('button', { name: 'vocabularyFlashcards.flip' })[0]);
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.skipCard' }));
 expect(view.getByText('banana')).toBeTruthy();
 expect(request.mock.calls.some(([path]) => path.includes('/flashcard-review'))).toBe(false);
 await fireEvent.press(view.getByRole('button', { name: 'banana. vocabularyFlashcards.flip' }));
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.ratings.GOOD, vocabularyFlashcards.interval:4' }));
 await waitFor(() => expect(view.getByText('apple')).toBeTruthy());
 expect(request.mock.calls.find(([path]) => path.includes('/flashcard-review'))?.[0]).toContain(secondId);
 await view.unmount();
});

it('flips reliably across full card surface and rapid consecutive taps', async () => {
 const secondId = '30000000-0000-4000-8000-000000000009';
 const request = requestHandler(undefined, [card(), { ...card(secondId), term: 'banana' }]);
 const { view } = await open(request);
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));

 await fireEvent.press(view.getByTestId('flashcard-front-surface'));
 expect(view.getByTestId('flashcard-back-surface')).toBeTruthy();

 await fireEvent.press(view.getByTestId('flashcard-back-surface'));
 await fireEvent.press(view.getByTestId('flashcard-front-surface'));
 expect(view.getByText('quả táo')).toBeTruthy();

 expect(view.getByText('apple')).toBeTruthy();
 expect(view.queryByText('banana')).toBeNull();
 await view.unmount();
});

it('displays 1m/6h/1d/3d interval labels, skips a card without submitting a review, and marks a card mastered', async () => {
  mockLocalizedRatings = true;
  const secondId = '30000000-0000-4000-8000-000000000009';
  const starterPreviews: FlashcardItem['intervalPreviews'] = {
    AGAIN: { intervalDays: 0, intervalMinutes: 1, nextReviewAt: '2026-12-09T14:01:00Z' },
    HARD: { intervalDays: 0, intervalMinutes: 360, nextReviewAt: '2026-12-09T20:00:00Z' },
    GOOD: { intervalDays: 1, intervalMinutes: 1440, nextReviewAt: '2026-12-10T14:00:00Z' },
    EASY: { intervalDays: 3, intervalMinutes: 4320, nextReviewAt: '2026-12-12T14:00:00Z' },
  };
  const items: FlashcardItem[] = [
    { ...card(), intervalPreviews: starterPreviews },
    { ...card(secondId), term: 'banana', intervalPreviews: starterPreviews },
  ];
  const request = requestHandler(undefined, items);
  const { view } = await open(request);
  await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
  await fireEvent.press(view.getAllByRole('button', { name: 'vocabularyFlashcards.flip' })[0]);

  expect(view.getByRole('button', { name: 'Học lại, 1m' })).toBeTruthy();
  expect(view.getByRole('button', { name: 'Khó, 6h' })).toBeTruthy();
  expect(view.getByRole('button', { name: 'Nhớ được, 1d' })).toBeTruthy();
  expect(view.getByRole('button', { name: 'Dễ, 3d' })).toBeTruthy();

  await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.skipCard' }));
  await waitFor(() => expect(view.getByText('banana')).toBeTruthy());
  expect(request.mock.calls.filter(([path]) => path.includes('/flashcard-review'))).toHaveLength(0);

  await fireEvent.press(view.getAllByRole('button', { name: 'vocabularyFlashcards.flip' })[0]);
  await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.markMastered' }));
  await waitFor(() => expect(request.mock.calls.filter(([path]) => path.includes('/flashcard-review'))).toHaveLength(1));
  const reviewCall = request.mock.calls.find(([path]) => path.includes('/flashcard-review'))!;
  expect(reviewCall[0]).toContain(secondId);
  expect(JSON.parse(reviewCall[1]?.body as string)).toEqual({ rating: 'EASY', mastered: true, expectedReviewCount: 0 });
  await view.unmount();
});

it('counts a focused flashcard flip-to-rating interval for Home, not setup time or idle time after it', async () => {
 const previous = Native.AppState.currentState;
 Native.AppState.currentState = 'active';
 mockMeasure = true;
 try {
  const { view } = await open();
  await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
  jest.useFakeTimers({ now: new Date(2026, 11, 10, 12) });
  await act(async () => { jest.advanceTimersByTime(70_000); });
  await fireEvent.press(view.getAllByRole('button', { name: 'vocabularyFlashcards.flip' })[0]);
  await act(async () => { jest.advanceTimersByTime(5_000); });
  await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.ratings.GOOD, vocabularyFlashcards.interval:4' }));
  await waitFor(() => expect(view.getByText('vocabularyFlashcards.summaryTitle')).toBeTruthy());
  await act(async () => { jest.advanceTimersByTime(60_000); });
  await view.unmount();
  const home = await renderHook(useTodayStudyMinutes);
  await waitFor(() => expect(home.result.current).toBe(0)); // positive time below a full minute
  await home.unmount();
 } finally {
  mockMeasure = false;
  Native.AppState.currentState = previous;
  jest.useRealTimers();
 }
});
