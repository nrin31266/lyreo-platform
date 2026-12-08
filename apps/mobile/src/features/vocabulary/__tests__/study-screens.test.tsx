import type { PropsWithChildren } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PortalHost } from '@rn-primitives/portal';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { VocabularyPacksScreen } from '../vocabulary-packs-screen';
import { VocabularyPackScreen } from '../vocabulary-pack-screen';
import { VocabularyUnitScreen } from '../vocabulary-unit-screen';
import { VocabularyEntryScreen } from '../vocabulary-entry-screen';
import { entry, entryId, pack, packId, unit, unitId, availability } from './study-fixtures';
const mockPush = jest.fn(), mockStop = jest.fn(), mockToggle = jest.fn(), mockImage = jest.fn();
const mockLocale = { language: 'vi', resolvedLanguage: 'vi' };
let mockGranted = true;
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('react-native-reanimated', () => ({ ...jest.requireActual('react-native-reanimated/mock'), useReducedMotion: () => true }));
jest.mock('@/config/env', () => ({ getMobileEnv: () => ({ coreApiUrl: 'http://10.0.2.2:8080' }) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, canGoBack: () => false, replace: jest.fn() }), useFocusEffect: (fn: () => void) => jest.requireActual('react').useEffect(fn, [fn]) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, args?: Record<string, unknown>) => {
 const translated = key.startsWith('vocabularyStudy.a11y.') || key.startsWith('lexicon.pos.') || ['tabs.planFree', 'entitlement.badges.plus', 'vocabularyStudy.progress', 'vocabularyStudy.progressShort', 'vocabularyStudy.completed'].includes(key);
 if (!translated) return key;
 const resources = require('@lyreo/i18n').mobileI18nResources;
 const value = key.split('.').reduce((node: any, part: string) => node?.[part], resources[mockLocale.language].mobile) ?? key;
 return value.replace(/{{(\w+)}}/g, (_: string, name: string) => String(args?.[name] ?? ''));
}, i18n: mockLocale }) }));
jest.mock('@/components/ui/screen', () => ({ Screen: ({ children }: PropsWithChildren) => children }));
jest.mock('@/providers/AppThemeProvider', () => ({ useAppTheme: () => ({ colors: {} }), useOptionalAppTheme: () => ({ colors: {} }) }));
jest.mock('@/features/entitlement/use-entitlements', () => ({ useEntitlements: () => ({ isLoading: false, isError: false, getFeature: () => ({ featureKey: 'vocabulary.plus-packs', granted: mockGranted, lockReason: mockGranted ? null : 'FEATURE_GRANT_REQUIRED' }), refetch: jest.fn() }) }));
jest.mock('../use-vocabulary-audio', () => ({ useVocabularyAudio: () => ({ canPlay: true, toggle: mockToggle, stop: mockStop, isLoading: false, isPlaying: false, error: null }) }));
jest.mock('@/media/auth-image', () => ({ AuthImage: (props: { uri?: string; locked?: boolean; accessibilityLabel?: string }) => { mockImage(props); const { locked, accessibilityLabel } = props; const NativeText = require('react-native').Text; return <NativeText>{locked ? 'locked-cover' : accessibilityLabel}</NativeText>; } }));
const clients: QueryClient[] = [];
function harness() {
 const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } }); clients.push(client);
 function Wrapper({ children }: PropsWithChildren) { return <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 24, bottom: 24, left: 0, right: 0 } }}><QueryClientProvider client={client}>{children}<PortalHost /></QueryClientProvider></SafeAreaProvider>; }
 return { client, Wrapper };
}
beforeEach(() => { jest.clearAllMocks(); mockGranted = true; mockLocale.language = 'vi'; });
afterEach(() => clients.splice(0).forEach(client => client.clear()));
it('keeps Dictionary and locked cover placeholders while opening only accessible pack routes', async () => {
 const locked = { ...pack, id: 'plus', titleVi: 'Plus pack', locked: true, accessMode: 'FEATURE', requiredFeatureKey: 'vocabulary.plus-packs' };
 const request = jest.fn().mockResolvedValue([pack, locked]); jest.mocked(useApiClient).mockReturnValue({ request });
 const { Wrapper } = harness(); const view = await render(<Wrapper><VocabularyPacksScreen /></Wrapper>);
 await waitFor(() => expect(view.getByText('locked-cover')).toBeTruthy());
 expect(view.getByText('lexicon.title')).toBeTruthy();
 await fireEvent.press(view.getByRole('button', { name: /Đời sống/ }));
 expect(mockPush).toHaveBeenCalledWith({ pathname: '/(app)/vocabulary-pack', params: { packId } });
 mockPush.mockClear(); await fireEvent.press(view.getByRole('button', { name: /Plus pack/ })); expect(mockPush).not.toHaveBeenCalled();
 expect(request.mock.calls.every(([path]) => path === '/api/v1/vocabulary/packs' || path.startsWith('/api/v1/vocabulary/due') || path.startsWith('/api/v1/vocabulary/sessions'))).toBe(true);
 await view.unmount();
});
it('shows progress for the active pack and compact completion for the finished pack', async () => {
 const active = { ...pack, id: 'active', titleVi: 'Giáo dục', entryCount: 4, completedEntries: 1 };
 const finished = { ...pack, id: 'finished', titleVi: 'Du lịch', entryCount: 2, completedEntries: 2 };
 jest.mocked(useApiClient).mockReturnValue({ request: jest.fn().mockResolvedValue([pack, active, finished]) });
 const { Wrapper } = harness();
 const view = await render(<Wrapper><VocabularyPacksScreen /></Wrapper>);
 await waitFor(() => expect(view.getByText('1/4')).toBeTruthy());
 expect(view.getByText('Đã hoàn thành')).toBeTruthy();
 expect(view.queryByText('0/2')).toBeNull();
});
it('renders server unit order and availability without fake gameplay or Flashcard buttons', async () => {
 jest.mocked(useApiClient).mockReturnValue({ request: jest.fn().mockResolvedValue({ pack, units: [unit()], modeAvailability: availability, attribution: null }) });
 const { Wrapper } = harness(); const view = await render(<Wrapper><VocabularyPackScreen packId={packId} /></Wrapper>);
 await waitFor(() => expect(view.getByRole('button', { name: /A1 · 01/ })).toBeTruthy());
 expect(view.queryByRole('button', { name: 'vocabularyStudy.flashcardPending' })).toBeNull();
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyHub.chooseMode' }));
 await waitFor(() => expect(view.getByText('vocabularyStudy.modes.LISTEN_WRITE')).toBeTruthy());
 expect(view.getByText('vocabularyStudy.noEligibleQuestions')).toBeTruthy();
 expect(view.getAllByText('vocabularyStudy.questionCount').length).toBeGreaterThan(0);
 await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.cancel' }));
 await fireEvent.press(view.getByRole('button', { name: /A1 · 01/ })); expect(mockPush).toHaveBeenCalledWith({ pathname: '/(app)/vocabulary-unit', params: { unitId } });
 await view.unmount();
});
it('locks a cached Plus cover and stops navigation as soon as entitlement is revoked', async () => {
 const cached = { ...pack, accessMode: 'FEATURE', requiredFeatureKey: 'vocabulary.plus-packs', locked: false };
 jest.mocked(useApiClient).mockReturnValue({ request: jest.fn().mockResolvedValue([cached]) });
 const { Wrapper } = harness(); const view = await render(<Wrapper><VocabularyPacksScreen /></Wrapper>);
 await waitFor(() => expect(view.getByRole('button', { name: /Đời sống/ })).toBeTruthy());
 expect(view.queryByText('locked-cover')).toBeNull(); mockGranted = false;
 await view.rerender(<Wrapper><VocabularyPacksScreen /></Wrapper>);
 expect(view.getByText('locked-cover')).toBeTruthy();
 await fireEvent.press(view.getByRole('button', { name: /Đời sống/ })); expect(mockPush).not.toHaveBeenCalled();
 await view.unmount();
});
it('uses unit content for entry routes and never requests one detail per row', async () => {
 const request = jest.fn().mockResolvedValue(unit()); jest.mocked(useApiClient).mockReturnValue({ request });
 const { Wrapper } = harness(); const view = await render(<Wrapper><VocabularyUnitScreen unitId={unitId} /></Wrapper>);
 await waitFor(() => expect(view.getByRole('button', { name: /apple(?!\. vocabularyFlashcards)/ })).toBeTruthy());
 await fireEvent.press(view.getByRole('button', { name: /apple(?!\. vocabularyFlashcards)/ }));
 expect(mockPush).toHaveBeenCalledWith({ pathname: '/(app)/vocabulary-entry', params: { unitId, entryId } });
 expect(request.mock.calls.every(([path]) => path === `/api/v1/vocabulary/units/${unitId}` || path.startsWith('/api/v1/vocabulary/sessions'))).toBe(true);
 await view.unmount();
});
it('opens an inline card on the unit, flips both ways and swipes without rating', async () => {
 const value = unit();
 value.entries[0].content.senses[0].pos = 'giới';
 value.entries.push(entry({ id: 'second', term: 'banana', imageUrl: null }));
 const request = jest.fn(async (path: string) => path.endsWith('/status') ? { statuses: [] } : value);
 jest.mocked(useApiClient).mockReturnValue({ request: request as never });
 const { Wrapper } = harness();
 const view = await render(<Wrapper><VocabularyUnitScreen unitId={unitId} /></Wrapper>);
 const front = await view.findByRole('button', { name: 'apple. vocabularyFlashcards.flip' });
 expect(view.getAllByText('Giới từ').length).toBeGreaterThan(0);
 await fireEvent.press(front);
 const back = view.getByRole('button', { name: 'apple. vocabularyFlashcards.showFront' });
 await fireEvent.press(back);
 await act(() => fireGestureHandler(getByGestureTestId('study-flashcard-swipe'), [
   { state: State.BEGAN, translationX: 0 }, { state: State.ACTIVE, translationX: -80 },
   { state: State.END, translationX: -80 },
 ]));
 expect(view.getByRole('button', { name: 'banana. vocabularyFlashcards.flip' })).toBeTruthy();
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyFlashcards.previousCard' }));
 expect(view.getByRole('button', { name: 'apple. vocabularyFlashcards.flip' })).toBeTruthy();
 await fireEvent.press(view.getByTestId('preview-front-surface'));
 await fireEvent.press(view.getByTestId('preview-back-surface'));
 expect(view.getByRole('button', { name: 'apple. vocabularyFlashcards.flip' })).toBeTruthy();
 expect(request.mock.calls.some(([path]) => path.includes('/flashcard-review'))).toBe(false);
});
it('saves ENTRY_SENSE, restores saved state on reopen, invalidates shared state and searches Dictionary by term', async () => {
 let saved = false; const value = unit();
 const request = jest.fn(async (path: string, init?: RequestInit) => {
  if (path.endsWith('/status')) { const { targets } = JSON.parse(init?.body as string); return { statuses: targets.map((target: unknown) => ({ target, saved, cardId: saved ? 'card' : null })) }; }
  if (path.endsWith('/saved-items')) { const body = JSON.parse(init?.body as string); expect(body.sourceEntryId).toBe(entryId); expect(body.senseIndex).toBe(0); expect(body.lexiconSenseId).toBeUndefined(); saved = true; return { id: 'card' }; }
  return value;
 });
 jest.mocked(useApiClient).mockReturnValue({ request: request as never });
 const { Wrapper, client } = harness(); const invalidation = jest.spyOn(client, 'invalidateQueries');
 const view = await render(<Wrapper><VocabularyEntryScreen unitId={unitId} entryId={entryId} /></Wrapper>);
 await waitFor(() => expect(view.getByText('quả táo')).toBeTruthy());
 await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.save' }));
 await waitFor(() => expect(view.getByRole('button', { name: 'savedVocabulary.saved' })).toBeTruthy());
 expect(invalidation).toHaveBeenCalledWith({ queryKey: ['vocabulary', 'saved-items'] });
 await fireEvent.press(view.getByRole('button', { name: 'vocabularyStudy.openDictionary' }));
 expect(mockStop).toHaveBeenCalled(); expect(mockPush).toHaveBeenCalledWith({ pathname: '/(app)/lexicon', params: { q: 'apple' } });
 await view.unmount();
 const reopened = await render(<Wrapper><VocabularyEntryScreen unitId={unitId} entryId={entryId} /></Wrapper>);
 await waitFor(() => expect(reopened.getByRole('button', { name: 'savedVocabulary.saved' })).toBeTruthy());
 expect(request.mock.calls.filter(([path]) => path.endsWith('/saved-items'))).toHaveLength(1);
 await reopened.unmount();
});
it('hides cached protected entry/media when entitlement is revoked', async () => {
 const value = { ...unit(), accessMode: 'FEATURE', requiredFeatureKey: 'vocabulary.plus-packs' };
 jest.mocked(useApiClient).mockReturnValue({ request: jest.fn(async (path: string) => path.endsWith('/status') ? { statuses: [{ target: { type: 'ENTRY_SENSE', sourceEntryId: entryId, senseIndex: 0 }, saved: false, cardId: null }] } : value) as never });
 const { Wrapper } = harness(); const view = await render(<Wrapper><VocabularyEntryScreen unitId={unitId} entryId={entryId} /></Wrapper>);
 await waitFor(() => expect(view.getByText('quả táo')).toBeTruthy()); mockGranted = false;
 await view.rerender(<Wrapper><VocabularyEntryScreen unitId={unitId} entryId={entryId} /></Wrapper>);
 expect(view.queryByText('quả táo')).toBeNull(); expect(view.getByText('vocabularyStudy.errors.access')).toBeTruthy();
 await view.unmount();
});
it('does not load malformed routes and treats forbidden cached refetch as an access error', async () => {
 const request = jest.fn().mockRejectedValue(new ApiError({ kind: 'forbidden', status: 403, code: 'FEATURE_ENTITLEMENT_REQUIRED' })); jest.mocked(useApiClient).mockReturnValue({ request });
 const { Wrapper, client } = harness(); const invalid = await render(<Wrapper><VocabularyPackScreen packId={null} /></Wrapper>); expect(request).not.toHaveBeenCalled(); await invalid.unmount();
 client.setQueryData(queryKeys.vocabulary.pack(packId), { pack, units: [], modeAvailability: availability, attribution: null });
 const view = await render(<Wrapper><VocabularyPackScreen packId={packId} /></Wrapper>);
 await waitFor(() => expect(view.getByText('vocabularyStudy.errors.access')).toBeTruthy()); expect(view.queryByText('Đời sống')).toBeNull(); await view.unmount();
});

it.each(['en', 'vi'])('exposes truthful Pack/Unit/Entry metadata in %s accessibility labels', async language => {
 mockLocale.language = language;
 const locked = { ...pack, id: 'plus', titleVi: 'Plus pack', titleEn: 'Plus pack', locked: true, accessMode: 'FEATURE', requiredFeatureKey: 'vocabulary.plus-packs' };
 jest.mocked(useApiClient).mockReturnValue({ request: jest.fn().mockResolvedValue([pack, locked]) });
 const packs = harness(); const list = await render(<packs.Wrapper><VocabularyPacksScreen /></packs.Wrapper>);
 await waitFor(() => expect(list.getByRole('button', { name: /Plus pack/ })).toBeTruthy());
 const freeLabel = list.getByRole('button', { name: language === 'vi' ? /Đời sống/ : /Daily life/ }).props.accessibilityLabel;
 expect(freeLabel).toContain(language === 'vi' ? 'Miễn phí' : 'Free');
 expect(freeLabel).toContain('1'); expect(freeLabel).toContain('2');
 const plus = list.getByRole('button', { name: /Plus pack/ });
 expect(plus.props.accessibilityLabel).toContain('Plus');
 expect(plus.props.accessibilityLabel).toContain(language === 'vi' ? 'Đã khóa' : 'Locked');
 expect(plus.props.accessibilityHint).toContain(language === 'vi' ? 'nâng cấp' : 'upgrade');
 await list.unmount();
 jest.mocked(useApiClient).mockReturnValue({ request: jest.fn().mockResolvedValue({ pack, units: [unit()], modeAvailability: availability, attribution: null }) });
 const units = harness(); const detail = await render(<units.Wrapper><VocabularyPackScreen packId={packId} /></units.Wrapper>);
 await waitFor(() => expect(detail.getByRole('button', { name: /A1 · 01/ })).toBeTruthy());
 const unitLabel = detail.getByRole('button', { name: /A1 · 01/ }).props.accessibilityLabel;
 expect(unitLabel).toContain('A1'); expect(unitLabel).toContain('0'); expect(unitLabel).toContain('1'); await detail.unmount();
 const value = unit(); value.entries[0].progressStatus = 'COMPLETED';
 value.entries[0].content.senses.push({ pos: 'int', definitionEn: 'an exclamation', meaningVi: 'lời cảm thán' });
 jest.mocked(useApiClient).mockReturnValue({ request: jest.fn().mockResolvedValue(value) });
 const entries = harness(); const words = await render(<entries.Wrapper><VocabularyUnitScreen unitId={unitId} /></entries.Wrapper>);
 await waitFor(() => expect(words.getByRole('button', { name: /apple(?!\. vocabularyFlashcards)/ })).toBeTruthy());
 const label = words.getByRole('button', { name: /apple(?!\. vocabularyFlashcards)/ }).props.accessibilityLabel;
 expect(label).toContain(language === 'vi' ? 'quả táo' : 'a fruit');
 expect(label).toContain(language === 'vi' ? 'Danh từ' : 'Noun');
 expect(label).toContain(language === 'vi' ? 'Thán từ' : 'Interjection');
 expect(label).toContain(language === 'vi' ? 'Đã hoàn thành' : 'Completed'); await words.unmount();
});
it.each([null, 'https://untrusted.test/image'])('does not reserve an Entry image block for an absent/untrusted image URL: %s', async imageUrl => {
 const value = unit(); value.entries = [entry({ imageUrl })];
 const request = jest.fn(async (path: string) => path.endsWith('/status') ? { statuses: [] } : value);
 jest.mocked(useApiClient).mockReturnValue({ request: request as never });
 const { Wrapper } = harness(); const view = await render(<Wrapper><VocabularyEntryScreen unitId={unitId} entryId={entryId} /></Wrapper>);
 await waitFor(() => expect(view.getByText('quả táo')).toBeTruthy());
 expect(mockImage).not.toHaveBeenCalled(); await view.unmount();
});
