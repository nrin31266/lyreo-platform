import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { AudioCacheError, getCachedAudioUri } from '@/media/audio-cache';
import { usePronunciationPlayback } from '../use-pronunciation-playback';
import type { LexiconRecording } from '../types';
import { entryId } from './fixtures';

const mockPlay = jest.fn();
const mockPause = jest.fn();
let mockPlayerFocused: boolean | undefined;
const mockSession = { getValidAccessToken: jest.fn(), refreshSession: jest.fn(), invalidateSession: jest.fn() };
let mockBlur: (() => void) | undefined;
let mockRefocus: (() => void) | undefined;
let onAppState: (state: AppStateStatus) => void;
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/auth/use-session', () => ({ useSession: () => mockSession }));
jest.mock('@/config/env', () => ({ getMobileEnv: () => ({ coreApiUrl: 'http://10.0.2.2:8080' }) }));
jest.mock('@/media/audio-cache', () => ({ ...jest.requireActual('@/media/audio-cache'), getCachedAudioUri: jest.fn() }));
jest.mock('@/media/use-audio-player', () => ({ useAudioPlayer: ({ sourceUri, isFocused }: { sourceUri: string | null; isFocused: boolean }) => { mockPlayerFocused = isFocused; return ({
  localUri: sourceUri, isLoading: false, isPlaying: false, error: null, play: mockPlay, pause: mockPause,
}); } }));
jest.mock('expo-router', () => ({ useFocusEffect: (effect: () => (() => void) | void) => {
  jest.requireActual('react').useEffect(() => { const cleanup = effect(); mockBlur = cleanup || undefined; mockRefocus = () => { effect(); }; return cleanup; }, [effect]);
} }));

function recording(id: string): LexiconRecording {
  return { id, itemId: null, accent: 'UK', ipa: null, audioFile: `${id}.ogg`, audioUrl: 'https://external.example/never-fetch.mp3', sourceUrl: null,
    audioEndpoint: `/api/v1/lexicon/${entryId}/pronunciations/${id}/audio`, assetId: null, tags: [], pronunciationContext: {}, regions: ['UK'] };
}
function descriptor(id: string) { return { audioEndpoint: recording(id).audioEndpoint, audioVersion: 'a'.repeat(64), attribution: null }; }
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { promise, resolve }; }
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => { onAppState = listener; return { remove: jest.fn() }; });
  jest.mocked(getCachedAudioUri).mockImplementation(async (_url, _auth, options) => `file:///cache/${options?.cacheKey}.mp3`);
});
afterEach(() => jest.restoreAllMocks());

it('does no eager I/O and plays only a selected protected Core recording through the shared file cache', async () => {
  const request = jest.fn().mockResolvedValue(descriptor('a'));
  jest.mocked(useApiClient).mockReturnValue({ request });
  const hook = await renderHook(() => usePronunciationPlayback(entryId));
  expect(request).not.toHaveBeenCalled(); expect(getCachedAudioUri).not.toHaveBeenCalled();
  await act(() => hook.result.current.toggle(recording('a')));
  await waitFor(() => expect(mockPlay).toHaveBeenCalledTimes(1));
  expect(request).toHaveBeenCalledWith(expect.stringContaining('/a/playback'), expect.objectContaining({ timeoutMs: 75_000 }));
  expect(getCachedAudioUri).toHaveBeenCalledWith(`http://10.0.2.2:8080${recording('a').audioEndpoint}`, expect.anything(), expect.objectContaining({ downloadTimeoutMs: 30_000 }));
  expect(hook.result.current.selected?.id).toBe('a');
  await hook.unmount();
});

it('ignores a stale descriptor after switching recordings and aborts its API request', async () => {
  const old = deferred<ReturnType<typeof descriptor>>(); let oldSignal: AbortSignal | undefined;
  const request = jest.fn((path: string, init?: { signal?: AbortSignal }) => {
    if (path.includes('/a/')) { oldSignal = init?.signal; return old.promise; }
    return Promise.resolve(descriptor('b'));
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const hook = await renderHook(() => usePronunciationPlayback(entryId));
  let pending: Promise<void>;
  await act(async () => { pending = hook.result.current.toggle(recording('a')); });
  await act(() => hook.result.current.toggle(recording('b')));
  expect(oldSignal?.aborted).toBe(true);
  await act(async () => { old.resolve(descriptor('a')); await pending!; });
  expect(hook.result.current.selected?.id).toBe('b');
  expect(mockPlay).toHaveBeenCalledTimes(1);
  expect(getCachedAudioUri).toHaveBeenCalledTimes(1);
  await hook.unmount();
});

it('a late file download cannot autoplay after leaving the screen or backgrounding', async () => {
  const file = deferred<string>();
  jest.mocked(getCachedAudioUri).mockReturnValue(file.promise);
  jest.mocked(useApiClient).mockReturnValue({ request: jest.fn().mockResolvedValue(descriptor('a')) });
  const hook = await renderHook(() => usePronunciationPlayback(entryId));
  let pending: Promise<void>;
  await act(async () => { pending = hook.result.current.toggle(recording('a')); });
  await waitFor(() => expect(getCachedAudioUri).toHaveBeenCalled());
  await act(async () => { onAppState('background'); mockBlur?.(); file.resolve('file:///late.mp3'); await pending!; });
  expect(mockPlay).not.toHaveBeenCalled(); expect(mockPause).toHaveBeenCalled();
  expect(hook.result.current.selected).toBeNull();
  await hook.unmount();
});

it('rejects an external playback endpoint without forwarding auth to it', async () => {
  jest.mocked(useApiClient).mockReturnValue({ request: jest.fn().mockResolvedValue({ ...descriptor('a'), audioEndpoint: 'https://evil.example/audio' }) });
  const hook = await renderHook(() => usePronunciationPlayback(entryId));
  await act(() => hook.result.current.toggle(recording('a')));
  expect(getCachedAudioUri).not.toHaveBeenCalled(); expect(mockPlay).not.toHaveBeenCalled();
  expect(hook.result.current.error).toBeInstanceOf(ApiError);
  await hook.unmount();
});

it('keeps a finite source failure without automatic preparation retries', async () => {
  const request = jest.fn().mockRejectedValue(new ApiError({ kind: 'server', status: 503, retryAfterSeconds: 60 }));
  jest.mocked(useApiClient).mockReturnValue({ request });
  const hook = await renderHook(() => usePronunciationPlayback(entryId));
  await act(() => hook.result.current.toggle(recording('a')));
  expect(hook.result.current.isLoading).toBe(false); expect(hook.result.current.error).toBeInstanceOf(ApiError);
  expect(request).toHaveBeenCalledTimes(1); expect(getCachedAudioUri).not.toHaveBeenCalled();
  await hook.unmount();
});

it('reactively updates player focus on blur and never autoplays a late descriptor after refocus', async () => {
  const old = deferred<ReturnType<typeof descriptor>>();
  jest.mocked(useApiClient).mockReturnValue({ request: jest.fn().mockReturnValue(old.promise) });
  const hook = await renderHook(() => usePronunciationPlayback(entryId));
  expect(mockPlayerFocused).toBe(true);
  let pending: Promise<void>;
  await act(async () => { pending = hook.result.current.toggle(recording('a')); });
  await act(async () => { mockBlur?.(); });
  expect(mockPlayerFocused).toBe(false);
  await act(async () => { mockRefocus?.(); });
  expect(mockPlayerFocused).toBe(true);
  await act(async () => { old.resolve(descriptor('a')); await pending!; });
  expect(getCachedAudioUri).not.toHaveBeenCalled();
  expect(mockPlay).not.toHaveBeenCalled();
  await hook.unmount();
});

it('preserves a file-download network failure as a network error', async () => {
  jest.mocked(useApiClient).mockReturnValue({ request: jest.fn().mockResolvedValue(descriptor('a')) });
  jest.mocked(getCachedAudioUri).mockRejectedValue(new AudioCacheError({ kind: 'network' }));
  const hook = await renderHook(() => usePronunciationPlayback(entryId));
  await act(() => hook.result.current.toggle(recording('a')));
  expect(hook.result.current.error).toMatchObject({ kind: 'network' });
  expect(mockPlay).not.toHaveBeenCalled();
  await hook.unmount();
});
