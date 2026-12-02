import type { PropsWithChildren } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PortalHost } from '@rn-primitives/portal';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { VocabularyFlashcardsScreen } from '../vocabulary-flashcards-screen';
import type { FlashcardDeck, FlashcardItem, FlashcardRating } from '../flashcard-types';
import { FLASHCARD_RATINGS } from '../flashcard-types';
import { FlashcardReviewCoordinator, type PendingReview } from '../flashcard-review-coordinator';
import { entry, entryId, pack, packId, unit, unitId, availability } from './study-fixtures';

const mockPush = jest.fn(), mockBack = jest.fn(), mockStop = jest.fn(), mockToggle = jest.fn(), mockDispatch = jest.fn(), mockDismissTo = jest.fn();
let mockGranted = true, mockGuard: { prevent: boolean; callback: (event: unknown) => void };
let mockPending: PendingReview | null = null;
let mockCoordinator: FlashcardReviewCoordinator;
const mockLocale = { language: 'vi' };
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('react-native-reanimated', () => ({ ...jest.requireActual('react-native-reanimated/mock'), useReducedMotion: () => true }));
jest.mock('@/config/env', () => ({ getMobileEnv: () => ({ coreApiUrl: 'http://10.0.2.2:8080' }) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, canGoBack: () => true, back: mockBack, replace: mockPush, dismissTo: mockDismissTo }), useNavigation: () => ({ dispatch: mockDispatch }), useFocusEffect: (fn: () => void) => jest.requireActual('react').useEffect(fn, [fn]) }));
jest.mock('expo-router/react-navigation', () => ({ usePreventRemove: (prevent: boolean, callback: (event: unknown) => void) => { mockGuard = { prevent, callback }; } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, args?: Record<string, unknown>) => args?.days ? `${key}:${args.days}` : key, i18n: mockLocale }) }));
jest.mock('@/components/ui/screen', () => ({ Screen: ({ children }: PropsWithChildren) => children }));
jest.mock('@/providers/AppThemeProvider', () => ({ useAppTheme: () => ({ colors: {} }), useOptionalAppTheme: () => ({ colors: {} }) }));
jest.mock('@/features/account/learner-gate', () => ({ useOptionalLearnerGate: () => ({ status: 'ready', me: { id: 'learner' } }) }));
jest.mock('@/features/entitlement/use-entitlements', () => ({ useEntitlements: () => ({ isLoading: false, isError: false, getFeature: () => ({ granted: mockGranted }) }) }));
jest.mock('@/features/entitlement/upgrade-prompt-sheet', () => ({ UpgradePromptSheet: () => null }));
jest.mock('@/media/auth-image', () => ({ AuthImage: () => null }));
jest.mock('../flashcard-pending-store', () => ({ getFlashcardCoordinator: () => mockCoordinator }));
jest.mock('../use-vocabulary-audio', () => ({ useVocabularyAudio: () => ({ toggle: mockToggle, stop: mockStop, isLoading: false, isPlaying: false, error: null }) }));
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
 jest.clearAllMocks(); mockPending = null; mockGranted = true;
 mockCoordinator = new FlashcardReviewCoordinator('learner', 'local', { read: async () => mockPending, write: async value => { mockPending = value; }, remove: async () => { mockPending = null; } }, () => 'stable-key');
});
afterEach(() => clients.splice(0).forEach(client => client.clear()));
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
 await fireEvent.changeText(view.getByLabelText('vocabularyFlashcards.limitLabel'), '201');
 expect(view.getByText('vocabularyFlashcards.limitError')).toBeTruthy();
 await fireEvent.changeText(view.getByLabelText('vocabularyFlashcards.limitLabel'), '1');
 await waitFor(() => expect(request.mock.calls.some(([path]) => path.includes('limit=1'))).toBe(true));
 await view.unmount();
});
for (const rating of FLASHCARD_RATINGS) it(`${rating}: meaning hidden until flip; previews and immutable review identity; confirmed summary only`, async () => {
 const request = requestHandler(); const { view, client } = await open(request); const invalidate = jest.spyOn(client, 'invalidateQueries');
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
 expect(view.queryByText('quả táo')).toBeNull(); expect(view.queryByRole('button', { name: /vocabularyFlashcards.ratings/ })).toBeNull();
 expect(view.getByRole('button', { name: 'apple. vocabularyFlashcards.flip' })).toBeTruthy();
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
 expect(mockStop).toHaveBeenCalled(); expect(mockGuard.prevent).toBe(true);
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
it('Back intercepts an unfinished queue and leaves only after confirmation', async () => {
 const { view } = await open(); await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.start' }));
 expect(mockGuard.prevent).toBe(true);
 await act(async () => mockGuard.callback({ data: { action: { type: 'GO_BACK' } } }));
 await waitFor(() => expect(view.getByText('vocabularyFlashcards.leaveTitle')).toBeTruthy());
 expect(mockDispatch).not.toHaveBeenCalled();
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.leave' }));
 await waitFor(() => expect(mockDispatch).toHaveBeenCalledWith({ type: 'GO_BACK' })); await view.unmount();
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
