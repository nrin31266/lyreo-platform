import AsyncStorage from '@react-native-async-storage/async-storage';
import { PortalHost } from '@rn-primitives/portal';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { LexiconEntryScreen } from '../lexicon-entry-screen';
import { LexiconSearchScreen } from '../lexicon-search-screen';
import { LexiconErrorState } from '../components/lexicon-error-state';
import { LexiconSenseSection } from '../components/lexicon-sense-section';
import { enSense, entry, entryId, hit, viSense } from './fixtures';

const mockPush = jest.fn();
const mockToggleRecording = jest.fn();
const mockLocale = { resolvedLanguage: 'vi', language: 'vi' };
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/features/vocabulary/use-saved-vocabulary-status', () => ({ useSavedVocabularyStatus: () => ({ savedLexiconSenseIds: new Set(), isLoading: false, isError: false }) }));
jest.mock('../use-pronunciation-playback', () => ({ usePronunciationPlayback: () => ({ currentId: null, isLoading: false, isPlaying: false, error: null, selected: null, toggle: mockToggleRecording }) }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, canGoBack: () => false, replace: jest.fn() }),
  useFocusEffect: (effect: () => void | (() => void)) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('@/components/ui/screen', () => ({ Screen: ({ children }: PropsWithChildren) => children }));
jest.mock('@/components/ui/mascot', () => ({ Mascot: () => null }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: mockLocale }) }));
jest.mock('@/providers/AppThemeProvider', () => ({
  useAppTheme: () => ({ colors: {} }), useOptionalAppTheme: () => ({ colors: {} }),
}));

const clients: QueryClient[] = [];
function harness(client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false, gcTime: 0 } } })) {
  clients.push(client);
  function Wrapper({ children }: PropsWithChildren) {
    return <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 24, bottom: 24, left: 0, right: 0 } }}>
      <QueryClientProvider client={client}>{children}<PortalHost /></QueryClientProvider>
    </SafeAreaProvider>;
  }
  return { Wrapper, client };
}
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(AsyncStorage.getItem).mockResolvedValue(null);
  mockLocale.resolvedLanguage = 'vi';
});
afterEach(() => { clients.splice(0).forEach(client => client.clear()); jest.useRealTimers(); });

it('debounces new input, aborts the previous search, keeps server ranking, and opens the entry route', async () => {
  let oldSignal: AbortSignal | undefined;
  const request = jest.fn((path: string, init?: RequestInit) => {
    if (path.includes('q=went')) {
      oldSignal = init?.signal as AbortSignal;
      return new Promise(() => undefined);
    }
    return Promise.resolve({ results: [hit({ headword: 'running' }), hit({ entryId: 'second', headword: 'run' })], hasMore: true, licenseText: null, sourceMetadataJson: null });
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><LexiconSearchScreen initialQuery="went" /></Wrapper>);
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  await fireEvent.changeText(view.getByLabelText('lexicon.searchLabel'), 'running');
  expect(oldSignal?.aborted).toBe(true);
  expect(request).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(view.getByText('run')).toBeTruthy());
  expect(request).toHaveBeenCalledTimes(2);
  const buttons = view.getAllByRole('button', { name: 'lexicon.openEntry' });
  expect(within(buttons[0]).getByText('running')).toBeTruthy();
  expect(view.getByText('lexicon.refineSearch')).toBeTruthy();
  await fireEvent.press(buttons[1]);
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/(app)/lexicon-entry', params: { entryId: 'second', surface: 'running' } });
  await view.unmount();
});

it('does not search an empty input and separates no results from a failed request', async () => {
  const request = jest.fn().mockResolvedValueOnce({ results: [], hasMore: false, licenseText: null, sourceMetadataJson: null }).mockRejectedValue(new ApiError({ kind: 'network' }));
  jest.mocked(useApiClient).mockReturnValue({ request });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><LexiconSearchScreen /></Wrapper>);
  expect(request).not.toHaveBeenCalled();
  expect(view.getByText('lexicon.startTitle')).toBeTruthy();
  await fireEvent.changeText(view.getByLabelText('lexicon.searchLabel'), 'missing');
  await fireEvent(view.getByLabelText('lexicon.searchLabel'), 'submitEditing');
  await waitFor(() => expect(view.getByText('lexicon.noResultsTitle')).toBeTruthy());
  await fireEvent.changeText(view.getByLabelText('lexicon.searchLabel'), 'failed');
  await fireEvent(view.getByLabelText('lexicon.searchLabel'), 'submitEditing');
  await waitFor(() => expect(view.getByText('lexicon.errors.network')).toBeTruthy());
  expect(view.queryByText('lexicon.noResultsTitle')).toBeNull();
  await view.unmount();
});

it('accepts a new query link on the mounted search screen while preserving input on an ordinary rerender', async () => {
  const request = jest.fn().mockResolvedValue({ results: [], hasMore: false, licenseText: null, sourceMetadataJson: null });
  jest.mocked(useApiClient).mockReturnValue({ request });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><LexiconSearchScreen initialQuery="went" /></Wrapper>);
  await fireEvent.changeText(view.getByLabelText('lexicon.searchLabel'), 'typed input');
  await view.rerender(<Wrapper><LexiconSearchScreen initialQuery="went" /></Wrapper>);
  expect(view.getByDisplayValue('typed input')).toBeTruthy();
  await view.rerender(<Wrapper><LexiconSearchScreen initialQuery="running" /></Wrapper>);
  await waitFor(() => expect(view.getByDisplayValue('running')).toBeTruthy());
  await waitFor(() => expect(request).toHaveBeenCalledWith('/api/v1/lexicon/search?q=running&limit=20', expect.anything()));
  await view.unmount();
});

it('keeps an accessible search field while replacing the introduction only for a nonempty query', async () => {
  const request = jest.fn().mockResolvedValue({ results: [hit()], hasMore: false, licenseText: null, sourceMetadataJson: null });
  jest.mocked(useApiClient).mockReturnValue({ request });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><LexiconSearchScreen /></Wrapper>);
  expect(view.getByText('lexicon.startTitle')).toBeTruthy();
  expect(view.getByRole('header', { name: 'lexicon.title' })).toBeTruthy();
  await fireEvent.changeText(view.getByLabelText('lexicon.searchLabel'), 'went');
  await waitFor(() => expect(view.getByText('go')).toBeTruthy());
  expect(view.queryByText('lexicon.searchDescription')).toBeNull();
  expect(view.getByDisplayValue('went')).toBeTruthy();
  await fireEvent.press(view.getByLabelText('lexicon.clear'));
  expect(view.getByText('lexicon.startTitle')).toBeTruthy();
  expect(view.getByRole('header', { name: 'lexicon.title' })).toBeTruthy();
  await view.unmount();
});

it('expands and collapses long sense groups without changing the sense to save or losing source content', async () => {
  const senses = Array.from({ length: 9 }, (_, index) => ({ ...enSense, id: `sense-${index}`, position: index + 1, definitionEn: `Full definition ${index + 1}` }));
  const value = entry({ senses });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><LexiconSenseSection entry={value} item={value.items[1]} senses={senses} mode="en-en" defaultExpanded highlightedSenseId={undefined} savedCards={new Map()} onCardChange={jest.fn()} /></Wrapper>);
  expect(view.getByText(/Full definition 5/)).toBeTruthy();
  expect(view.queryByText(/Full definition 6/)).toBeNull();
  await fireEvent.press(view.getByRole('button', { name: 'lexicon.moreMeanings' }));
  expect(view.getByText(/Full definition 9/)).toBeTruthy();
  await fireEvent.press(view.getByRole('button', { name: 'lexicon.showLess' }));
  expect(view.queryByText(/Full definition 6/)).toBeNull();
  const groupToggle = view.getByRole('button', { name: /lexicon.pos.verb/ });
  await fireEvent.press(groupToggle);
  expect(view.queryByText(/Full definition 1/)).toBeNull();
  await fireEvent.press(groupToggle);
  expect(view.getByText(/Full definition 1/)).toBeTruthy();
  await fireEvent.press(view.getByRole('button', { name: 'lexicon.etymology' }));
  expect(view.getByText('Source origin.')).toBeTruthy();
  await view.unmount();
});

it('switches reading modes without mixing sources and saves the exact sense with visible failure feedback', async () => {
  const value = entry();
  let saves = 0;
  const request = jest.fn(async (_path: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      saves += 1;
      if (saves === 1) throw new ApiError({ kind: 'network' });
      return { id: 'saved-card' };
    }
    return value;
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { Wrapper, client } = harness();
  const invalidate = jest.spyOn(client, 'invalidateQueries');
  const view = await render(<Wrapper><LexiconEntryScreen target={{ entryId }} /></Wrapper>);
  await waitFor(() => expect(view.getByText('di chuyển')).toBeTruthy());
  expect(view.queryByText('To move.')).toBeNull();
  expect(view.queryByText('UNVERIFIED CANDIDATE')).toBeNull();
  expect(view.queryByText('lexicon.verified')).toBeNull();
  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.save' }));
  await waitFor(() => expect(view.getByText('lexicon.errors.network')).toBeTruthy());
  expect(view.queryByRole('button', { name: 'savedVocabulary.saved' })).toBeNull();
  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.save' }));
  await waitFor(() => expect(view.getByRole('button', { name: 'savedVocabulary.saved' })).toBeTruthy());
  const save = request.mock.calls.find(([, init]) => init?.method === 'POST');
  expect(JSON.parse(save?.[1]?.body as string)).toEqual(expect.objectContaining({ lexiconSenseId: viSense.id, meaningVi: 'di chuyển', sourceContextId: entryId }));
  expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.vocabulary.collections() });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['vocabulary', 'saved-items'] });
  await fireEvent.press(view.getByRole('tab', { name: 'lexicon.modeEn' }));
  await waitFor(() => expect(view.getByText('To move.')).toBeTruthy());
  expect(view.queryByText('di chuyển')).toBeNull();
  await fireEvent.press(view.getByRole('tab', { name: 'lexicon.modeVi' }));
  expect(view.getByRole('button', { name: 'savedVocabulary.saved' })).toBeTruthy();
  await view.unmount();
});

it('shows EN-only coverage and honest pronunciation metadata without downloading an external recording', async () => {
  const value = entry({ readingModes: ['en-en'], senses: [enSense], pronunciationVariants: [{
    id: 'variant', form: 'go', notation: '/ɡəʊ/', notationSystem: 'IPA', usage: null, scopeStatus: 'UNSPECIFIED', partOfSpeech: null, regions: ['UK'],
    recordings: [{ id: 'recording', itemId: 'item-en', accent: 'UK', ipa: '/ɡəʊ/', audioFile: 'Source recording.ogg', audioUrl: 'https://example.org/audio.ogg', sourceUrl: null, tags: [], assetId: null, audioEndpoint: null, pronunciationContext: { source: 'enwiktionary' }, regions: ['UK'] }],
  }] });
  const request = jest.fn().mockResolvedValue(value);
  jest.mocked(useApiClient).mockReturnValue({ request });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><LexiconEntryScreen target={{ entryId }} /></Wrapper>);
  await waitFor(() => expect(view.getByText('To move.')).toBeTruthy());
  expect(view.getByText('lexicon.missingVi')).toBeTruthy();
  expect(view.getByText('/ɡəʊ/')).toBeTruthy();
  expect(view.getByText('UK')).toBeTruthy();
  await fireEvent.press(view.getByRole('button', { name: 'lexicon.additionalRecordings' }));
  expect(view.getByText('lexicon.noProtectedAudio')).toBeTruthy();
  expect(view.queryByRole('button', { name: /play/i })).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
  await view.unmount();
});

it('does not fetch malformed detail links and respects Retry-After before offering retry', async () => {
  const request = jest.fn();
  jest.mocked(useApiClient).mockReturnValue({ request });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><LexiconEntryScreen target={null} /></Wrapper>);
  expect(request).not.toHaveBeenCalled();
  expect(view.getByText('lexicon.invalidLink')).toBeTruthy();
  await view.unmount();
  jest.useFakeTimers();
  const retry = jest.fn();
  const error = new ApiError({ kind: 'rateLimited', retryAfterSeconds: 2 });
  const recovery = await render(<Wrapper><LexiconErrorState error={error} onRetry={retry} /></Wrapper>);
  expect(recovery.queryByRole('button', { name: 'common:actions.retry' })).toBeNull();
  await act(async () => jest.advanceTimersByTime(2100));
  await fireEvent.press(recovery.getByRole('button', { name: 'common:actions.retry' }));
  expect(retry).toHaveBeenCalledTimes(1);
  await recovery.unmount();
});

it('offers eligible regional recordings on arrival with a single tap and keeps extras accessible', async () => {
  const recording = { id: 'uk-real', itemId: null, accent: 'UK', ipa: '/ɡəʊ/', audioFile: 'Technical file.ogg', audioUrl: null, sourceUrl: null, tags: [], assetId: null,
    audioEndpoint: `/api/v1/lexicon/${entryId}/pronunciations/uk-real/audio`, pronunciationContext: {}, regions: ['UK'] };
  const value = entry({ pronunciationVariants: [{ id: 'uk', form: 'go', notation: '/ɡəʊ/', notationSystem: 'IPA', usage: null, scopeStatus: 'UNSPECIFIED', partOfSpeech: null, regions: ['UK'], recordings: [recording] }] });
  jest.mocked(useApiClient).mockReturnValue({ request: jest.fn().mockResolvedValue(value) });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><LexiconEntryScreen target={{ entryId }} /></Wrapper>);
  await waitFor(() => expect(view.getByRole('button', { name: 'lexicon.playRecording' })).toBeTruthy());
  expect(view.queryByText('Technical file.ogg')).toBeNull();
  expect(view.getAllByText('/ɡəʊ/')).toHaveLength(1);
  expect(view.queryByText('AU')).toBeNull();
  await fireEvent.press(view.getByRole('button', { name: 'lexicon.playRecording' }));
  expect(mockToggleRecording).toHaveBeenCalledWith(recording);
  await view.unmount();
});

it('labels notation-only extras without suggesting zero additional recordings', async () => {
  const value = entry({ pronunciationVariants: [{ id: 'notation-only', form: 'go', notation: '/ɡəʊ/', notationSystem: 'IPA', usage: null, scopeStatus: 'UNSPECIFIED', partOfSpeech: null, regions: [], recordings: [] }] });
  jest.mocked(useApiClient).mockReturnValue({ request: jest.fn().mockResolvedValue(value) });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><LexiconEntryScreen target={{ entryId }} /></Wrapper>);
  await waitFor(() => expect(view.getByRole('button', { name: 'lexicon.otherReadings' })).toBeTruthy());
  expect(view.queryByRole('button', { name: 'lexicon.additionalRecordings' })).toBeNull();
  await view.unmount();
});

it('shows starter TOEIC shortcuts on empty search, hides exact headword match line, and tracks recent searches', async () => {
  const request = jest.fn().mockResolvedValue({
    results: [
      hit({ entryId: 'exact-hit', headword: 'quarterly', matchedText: 'quarterly', matchType: 'EXACT_HEADWORD' }),
      hit({ entryId: 'inflected-hit', headword: 'go', matchedText: 'went', matchType: 'EXACT_FORM' }),
    ],
    hasMore: false,
    licenseText: null,
    sourceMetadataJson: null,
  });
  jest.mocked(useApiClient).mockReturnValue({ request });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><LexiconSearchScreen /></Wrapper>);
  await waitFor(() => expect(view.getByText('lexicon.trySuggestions')).toBeTruthy());
  await fireEvent.press(view.getByRole('button', { name: 'quarterly' }));
  await waitFor(() => expect(view.getByText('quarterly')).toBeTruthy());
  expect(view.queryByText(/lexicon\.matches\.EXACT_HEADWORD/)).toBeNull();
  expect(view.getByText(/lexicon\.matches\.EXACT_FORM/)).toBeTruthy();
  const buttons = view.getAllByRole('button', { name: 'lexicon.openEntry' });
  await fireEvent.press(buttons[0]);
  await fireEvent.press(view.getByLabelText('lexicon.clear'));
  await waitFor(() => expect(view.getByText('lexicon.recentSearches')).toBeTruthy());
  expect(AsyncStorage.setItem).toHaveBeenCalledWith('lyreo:lexicon:recent-searches', JSON.stringify(['quarterly']));
  await fireEvent.press(view.getByRole('button', { name: 'lexicon.clearRecent' }));
  expect(view.queryByText('lexicon.recentSearches')).toBeNull();
  await view.unmount();
});

it('offers forms and the current reading source without obscuring the definition', async () => {
  jest.mocked(useApiClient).mockReturnValue({ request: jest.fn().mockResolvedValue(entry()) });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><LexiconEntryScreen target={{ entryId }} /></Wrapper>);
  expect(await view.findByText('di chuyển')).toBeTruthy();
  expect(view.queryByText('went')).toBeNull();
  expect(view.queryByText('Test source license')).toBeNull();
  await fireEvent.press(view.getByRole('button', { name: 'lexicon.forms' }));
  expect(view.getByText('went')).toBeTruthy();
  expect(view.getByText('past')).toBeTruthy();
  await fireEvent.press(view.getByRole('button', { name: 'lexicon.attribution' }));
  expect(view.getByText('Test source license')).toBeTruthy();
  expect(view.getByText('lexicon.sourceVi')).toBeTruthy();
  expect(view.queryByText('lexicon.sourceEn')).toBeNull();
  await fireEvent.press(view.getByRole('tab', { name: 'lexicon.modeEn' }));
  expect(view.queryByText('lexicon.sourceVi')).toBeNull();
  expect(view.getByText('lexicon.sourceEn')).toBeTruthy();
  await view.unmount();
});
