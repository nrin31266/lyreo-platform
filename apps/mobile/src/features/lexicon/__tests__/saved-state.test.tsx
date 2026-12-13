import type { PropsWithChildren } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PortalHost } from '@rn-primitives/portal';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { ToastProvider } from '@/components/ui/toast';
import { LexiconEntryScreen } from '../lexicon-entry-screen';
import { entry, entryId, viSense } from './fixtures';

jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), canGoBack: () => false, replace: jest.fn() }),
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('../use-pronunciation-playback', () => ({ usePronunciationPlayback: () => ({ currentId: null, isLoading: false, isPlaying: false, error: null, selected: null, toggle: jest.fn() }) }));
jest.mock('@/components/ui/screen', () => ({ Screen: ({ children }: PropsWithChildren) => children }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: 'vi', language: 'vi' } }) }));
jest.mock('@/providers/AppThemeProvider', () => ({ useAppTheme: () => ({ colors: {} }), useOptionalAppTheme: () => ({ colors: {} }) }));
const clients: QueryClient[] = [];
function harness() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  clients.push(client);
  function Wrapper({ children }: PropsWithChildren) {
    return (
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 24, bottom: 24, left: 0, right: 0 } }}>
        <QueryClientProvider client={client}>
          <ToastProvider>{children}<PortalHost /></ToastProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    );
  }
  return { client, Wrapper };
}
afterEach(() => { clients.splice(0).forEach(client => client.clear()); jest.clearAllMocks(); });

it('reopening detail restores exact saved senses from the server without another save', async () => {
  const saved = new Set<string>();
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    if (path.endsWith('/saved-items/status')) {
      const { targets } = JSON.parse(init?.body as string);
      return { statuses: targets.map((target: { lexiconSenseId: string }) => ({ target, saved: saved.has(target.lexiconSenseId), cardId: saved.has(target.lexiconSenseId) ? 'saved-card' : null })) };
    }
    if (path.endsWith('/saved-items')) { saved.add(viSense.id); return { id: 'saved-card' }; }
    return entry();
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { Wrapper, client } = harness();
  const first = await render(<Wrapper><LexiconEntryScreen target={{ entryId }} /></Wrapper>);
  await waitFor(() => expect(first.getByText('di chuyển')).toBeTruthy());
  await fireEvent.press(first.getByRole('button', { name: 'savedVocabulary.save' }));
  await waitFor(() => expect(first.getByRole('button', { name: 'savedVocabulary.saved' })).toBeTruthy());
  saved.clear();
  await act(() => client.invalidateQueries({ queryKey: ['vocabulary', 'saved-items'] }));
  await waitFor(() => expect(first.getByRole('button', { name: 'savedVocabulary.save' })).toBeTruthy());
  await fireEvent.press(first.getByRole('button', { name: 'savedVocabulary.save' }));
  await waitFor(() => expect(first.getByRole('button', { name: 'savedVocabulary.saved' })).toBeTruthy());
  await first.unmount();
  const second = await render(<Wrapper><LexiconEntryScreen target={{ entryId }} /></Wrapper>);
  await waitFor(() => expect(second.getByRole('button', { name: 'savedVocabulary.saved' })).toBeTruthy());
  expect(request.mock.calls.filter(([path]) => path.endsWith('/saved-items'))).toHaveLength(2);
  expect(request.mock.calls.some(([path]) => path.endsWith('/saved-items/status'))).toBe(true);
  await second.unmount();
  // A different authenticated learner gets a new session query cache and independent server state.
  saved.clear();
  const { Wrapper: OtherLearner } = harness();
  const other = await render(<OtherLearner><LexiconEntryScreen target={{ entryId }} /></OtherLearner>);
  await waitFor(() => expect(other.getByRole('button', { name: 'savedVocabulary.save' })).toBeTruthy());
  expect(other.queryByRole('button', { name: 'savedVocabulary.saved' })).toBeNull();
  await other.unmount();
});

it('a failed lookup stays unknown and leaves the idempotent save available', async () => {
  const request = jest.fn(async (path: string) => { if (path.endsWith('/status')) throw new ApiError({ kind: 'network' }); return entry(); });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><LexiconEntryScreen target={{ entryId }} /></Wrapper>);
  await waitFor(() => expect(view.getByText('lexicon.savedStateUnknown')).toBeTruthy());
  expect(view.getByRole('button', { name: 'savedVocabulary.save' })).toBeTruthy();
  expect(view.queryByRole('button', { name: 'savedVocabulary.saved' })).toBeNull();
  await view.unmount();
});

it('keeps the toast action connected to the right saved sense after the status refresh', async () => {
  let saved = false;
  let lookupFailed = false;
  const request = jest.fn(async (path: string, init?: RequestInit) => {
    if (path.endsWith('/saved-items/status')) {
      if (lookupFailed) throw new ApiError({ kind: 'network' });
      const { targets } = JSON.parse(init?.body as string);
      return { statuses: targets.map((target: { lexiconSenseId: string }) => {
        const matches = saved && target.lexiconSenseId === viSense.id;
        return { target, saved: matches, cardId: matches ? 'saved-card' : null };
      }) };
    }
    if (path.endsWith('/saved-items')) {
      saved = true;
      return { id: 'saved-card', collectionIds: ['default'] };
    }
    if (path.endsWith('/cards/saved-card') && init?.method === 'DELETE') {
      saved = false;
      lookupFailed = true;
      return undefined;
    }
    if (path.endsWith('/cards/saved-card/collections')) return { collectionIds: ['default'] };
    if (path.endsWith('/collections')) return [{ id: 'default', name: 'Default', itemCount: 1, isDefault: true }];
    return entry();
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { Wrapper } = harness();
  const view = await render(<Wrapper><LexiconEntryScreen target={{ entryId }} /></Wrapper>);
  await waitFor(() => expect(view.getByRole('button', { name: 'savedVocabulary.save' })).toBeTruthy());
  await fireEvent.press(view.getByRole('button', { name: 'savedVocabulary.save' }));
  const change = await view.findByRole('button', { name: 'savedVocabulary.changeCollection' });
  expect(view.getByRole('button', { name: 'savedVocabulary.saved' })).toBeTruthy();
  await fireEvent.press(change);
  expect(await view.findByText('savedVocabulary.manageCollections')).toBeTruthy();
  await fireEvent.press(await view.findByRole('button', { name: 'savedVocabulary.deleteFromNotebook' }));
  await fireEvent.press(await view.findByRole('button', { name: 'savedVocabulary.confirmDelete' }));
  expect(await view.findByText('lexicon.savedStateUnknown')).toBeTruthy();
  expect(await view.findByRole('button', { name: 'savedVocabulary.save' })).toBeTruthy();
  expect(saved).toBe(false);
  expect(request.mock.calls.filter(([path]) => path.endsWith('/saved-items'))).toHaveLength(1);
  await view.unmount();
});
