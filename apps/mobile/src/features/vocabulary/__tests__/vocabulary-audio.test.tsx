import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { AudioCacheError, getCachedAudioUri } from '@/media/audio-cache';
import { useVocabularyAudio } from '../use-vocabulary-audio';
import { entry } from './study-fixtures';
let mockAccent = 'US', mockDelayedFocus = false;
const mockPlay = jest.fn(), mockPause = jest.fn();
const mockSession = { getValidAccessToken: jest.fn(), refreshSession: jest.fn(), invalidateSession: jest.fn() };
let mockBlur: (() => void) | undefined, mockFocus: (() => void) | undefined, mockFocused: boolean | undefined;
let onAppState: (state: AppStateStatus) => void;
jest.mock('@/auth/use-session', () => ({ useSession: () => mockSession }));
jest.mock('@/features/preferences/use-learner-preferences', () => ({ useLearnerPreferences: () => ({ preferences: { defaultPlaybackSpeed: 1.25, preferredAccent: mockAccent } }) }));
jest.mock('@/config/env', () => ({ getMobileEnv: () => ({ coreApiUrl: 'http://10.0.2.2:8080' }) }));
jest.mock('@/media/audio-cache', () => ({ ...jest.requireActual('@/media/audio-cache'), getCachedAudioUri: jest.fn() }));
jest.mock('@/media/use-audio-player', () => ({ useAudioPlayer: ({ sourceUri, isFocused }: { sourceUri: string | null; isFocused: boolean }) => { mockFocused = isFocused; return { localUri: sourceUri, isLoading: false, isPlaying: false, error: null, play: mockPlay, pause: mockPause }; } }));
jest.mock('expo-router', () => ({ useFocusEffect: (effect: () => (() => void)) => jest.requireActual('react').useEffect(() => { mockFocus = () => { mockBlur = effect(); }; if (!mockDelayedFocus) mockFocus(); return () => mockBlur?.(); }, [effect]) }));
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { promise, resolve }; }
beforeEach(() => {
 jest.clearAllMocks(); mockAccent = 'US'; mockDelayedFocus = false; jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => { onAppState = listener; return { remove: jest.fn() }; });
 jest.mocked(getCachedAudioUri).mockImplementation(async (_url, _auth, options) => `file:///cache/${options?.cacheKey}.mp3`);
});
afterEach(() => jest.restoreAllMocks());
it('uses one shared file player and downloads only a selected identity/revision', async () => {
 const value = entry(); const hook = await renderHook(() => useVocabularyAudio(value, true));
 expect(getCachedAudioUri).not.toHaveBeenCalled();
 await act(() => hook.result.current.toggle('ukAudio')); await waitFor(() => expect(mockPlay).toHaveBeenCalledTimes(1));
 expect(getCachedAudioUri).toHaveBeenCalledWith(`http://10.0.2.2:8080${value.ukAudioUrl}`, mockSession, expect.objectContaining({ cacheKey: `vocabulary:${value.id}:7:uk`, downloadTimeoutMs: 30000 }));
 await hook.unmount();
});
it('a slow old download cannot autoplay over a new regional selection', async () => {
 const old = deferred<string>(); jest.mocked(getCachedAudioUri).mockImplementation(async url => url.endsWith('/uk') ? old.promise : 'file:///cache/us.mp3');
 const hook = await renderHook(() => useVocabularyAudio(entry(), true)); let pending!: Promise<void>;
 await act(async () => { pending = hook.result.current.toggle('ukAudio'); });
 await act(() => hook.result.current.toggle('usAudio')); await waitFor(() => expect(mockPlay).toHaveBeenCalledTimes(1));
 await act(async () => { old.resolve('file:///cache/old.mp3'); await pending; });
 expect(hook.result.current.currentSlot).toBe('usAudio'); expect(mockPlay).toHaveBeenCalledTimes(1); await hook.unmount();
});
it('blur/refocus and background stop pending autoplay rather than resuming it', async () => {
 const old = deferred<string>(); jest.mocked(getCachedAudioUri).mockReturnValue(old.promise);
 const value = entry(); const hook = await renderHook(() => useVocabularyAudio(value, true)); let pending!: Promise<void>;
 await act(async () => { pending = hook.result.current.toggle('exampleAudio'); });
 await act(async () => mockBlur?.()); expect(mockFocused).toBe(false);
 await act(async () => mockFocus?.());
 await act(async () => { old.resolve('file:///cache/old.mp3'); await pending; }); expect(mockPlay).not.toHaveBeenCalled();
 jest.mocked(getCachedAudioUri).mockResolvedValue('file:///cache/new.mp3');
 await act(() => hook.result.current.toggle('usAudio')); await waitFor(() => expect(mockPlay).toHaveBeenCalledTimes(1));
 await act(async () => onAppState('background')); expect(hook.result.current.currentSlot).toBeUndefined(); expect(mockPause).toHaveBeenCalled(); await hook.unmount();
});
it('revoked access and entry revision changes invalidate pending cache results', async () => {
 const old = deferred<string>(); jest.mocked(getCachedAudioUri).mockReturnValue(old.promise);
 const value = entry(); const hook = await renderHook<ReturnType<typeof useVocabularyAudio>, { allowed: boolean; revision: number }>(({ allowed, revision }) => useVocabularyAudio({ ...value, revision }, allowed), { initialProps: { allowed: true, revision: 7 } }); let pending!: Promise<void>;
 await act(async () => { pending = hook.result.current.toggle('ukAudio'); });
 await hook.rerender({ allowed: false, revision: 8 }); expect(mockFocused).toBe(false);
 await act(async () => { old.resolve('file:///cache/old.mp3'); await pending; }); expect(mockPlay).not.toHaveBeenCalled();
 await act(() => hook.result.current.toggle('usAudio')); expect(getCachedAudioUri).toHaveBeenCalledTimes(1); await hook.unmount();
});
it('refuses untrusted endpoints and surfaces native network failures without automatic retries', async () => {
 const hook = await renderHook(() => useVocabularyAudio(entry({ ukAudioUrl: 'https://outside.test/audio' }), true));
 await act(() => hook.result.current.toggle('ukAudio')); expect(getCachedAudioUri).not.toHaveBeenCalled();
 jest.mocked(getCachedAudioUri).mockRejectedValue(new AudioCacheError({ kind: 'network' }));
 await act(() => hook.result.current.toggle('usAudio')); expect(hook.result.current.error).toMatchObject({ kind: 'network' }); expect(getCachedAudioUri).toHaveBeenCalledTimes(1); await hook.unmount();
});

it('pronunciation intents use the preferred accent, fallback only to the other pronunciation and never examples', async () => {
 const value = entry(); mockAccent = 'UK'; const hook = await renderHook(() => useVocabularyAudio(value, true));
 await act(() => hook.result.current.playPronunciation()); await waitFor(() => expect(mockPlay).toHaveBeenCalledTimes(1));
 expect(hook.result.current.currentSlot).toBe('ukAudio');
 await hook.rerender(undefined); expect(mockPlay).toHaveBeenCalledTimes(1);
 await hook.unmount();
 const fallback = await renderHook(() => useVocabularyAudio(entry({ ukAudioId: null, ukAudioUrl: null }), true));
 await act(() => fallback.result.current.playPronunciation()); await waitFor(() => expect(mockPlay).toHaveBeenCalledTimes(2));
 expect(fallback.result.current.currentSlot).toBe('usAudio'); await fallback.unmount();
 const missing = await renderHook(() => useVocabularyAudio(entry({ ukAudioId: null, ukAudioUrl: null, usAudioId: null, usAudioUrl: null }), true));
 await act(() => missing.result.current.playPronunciation()); expect(getCachedAudioUri).toHaveBeenCalledTimes(2); await missing.unmount();
});
it('autoplay cannot start in background or after access revocation and ignores late results', async () => {
 const old = deferred<string>(); jest.mocked(getCachedAudioUri).mockReturnValue(old.promise);
 const value = entry(); const hook = await renderHook<ReturnType<typeof useVocabularyAudio>, { allowed: boolean }>(({ allowed }) => useVocabularyAudio(value, allowed), { initialProps: { allowed: true } });
 let pending!: Promise<void>; await act(async () => { pending = hook.result.current.playPronunciation(); });
 await act(async () => onAppState('background'));
 await act(async () => { old.resolve('file:///cache/late.mp3'); await pending; }); expect(mockPlay).not.toHaveBeenCalled();
 await act(() => hook.result.current.playPronunciation()); expect(getCachedAudioUri).toHaveBeenCalledTimes(1);
 await act(async () => onAppState('active')); await hook.rerender({ allowed: false });
 await act(() => hook.result.current.playPronunciation()); expect(getCachedAudioUri).toHaveBeenCalledTimes(1); await hook.unmount();
});

it('exposes readiness only after Expo Router delivers its delayed focus callback', async () => {
 mockDelayedFocus = true; const value = entry(); const hook = await renderHook(() => useVocabularyAudio(value, true));
 expect(hook.result.current.canPlay).toBe(false); await act(() => hook.result.current.playPronunciation()); expect(getCachedAudioUri).not.toHaveBeenCalled();
 await act(async () => mockFocus?.()); expect(hook.result.current.canPlay).toBe(true);
 await act(() => hook.result.current.playPronunciation()); await waitFor(() => expect(mockPlay).toHaveBeenCalledTimes(1)); await hook.unmount();
});
