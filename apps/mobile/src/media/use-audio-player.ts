import {
  setAudioModeAsync,
  useAudioPlayer as useExpoAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useSession } from '@/auth/use-session';
import { AudioCacheError, getCachedAudioUri, isLocalFileUri } from './audio-cache';
import {
  clampPlaybackRate,
  computeAbLoopAction,
  type LoopRange,
  type MediaAuthAdapter,
  type MediaErrorCode,
  type MediaErrorInfo,
  normalizeLoopRange,
  type PlaybackController,
} from './types';

export type UseAudioPlayerOptions = {
  sourceUri: string | number | null | undefined;
  cacheKey?: string;
  ttlMs?: number;
  defaultPlaybackSpeed?: number;
  initialLoopRange?: LoopRange | null;
  isFocused?: boolean;
  auth?: MediaAuthAdapter;
};

export type UseAudioPlayerResult = PlaybackController & {
  localUri: string | null;
  retry: () => void;
};

const LOOP_SEEK_COOLDOWN_MS = 180;

function mapCacheErrorToMediaError(error: unknown): MediaErrorInfo {
  if (error instanceof AudioCacheError) {
    const code: MediaErrorCode =
      error.kind === 'purged' || error.kind === 'server' ? 'network' : error.kind;
    return {
      code,
      status: error.status,
      retryAfterSeconds: error.retryAfterSeconds,
      isLockedSession: error.isLockedSession,
      message: error.message,
    };
  }
  if (error instanceof Error) {
    return { code: 'playback', message: error.message };
  }
  return { code: 'unknown' };
}

export function useAudioPlayer(options: UseAudioPlayerOptions): UseAudioPlayerResult {
  const {
    sourceUri,
    cacheKey,
    ttlMs,
    defaultPlaybackSpeed = 1.0,
    initialLoopRange = null,
    isFocused = true,
    auth: authOverride,
  } = options;

  const session = useSession();
  const auth = useMemo<MediaAuthAdapter>(
    () =>
      authOverride ?? {
        getValidAccessToken: session.getValidAccessToken,
        refreshSession: (failedToken?: string) => {
          const fn = session.refreshSession as (token?: string) => Promise<string | null>;
          return fn(failedToken);
        },
        invalidateSession: session.invalidateSession,
      },
    [authOverride, session.getValidAccessToken, session.invalidateSession, session.refreshSession],
  );

  const bundledSource = typeof sourceUri === 'number' ? sourceUri : null;
  const player = useExpoAudioPlayer(bundledSource, {
    updateInterval: 100,
    downloadFirst: bundledSource !== null,
  });
  const status = useAudioPlayerStatus(player);

  const [localUri, setLocalUri] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<MediaErrorInfo | null>(null);
  const [playbackRate, setPlaybackRateState] = useState<number>(() =>
    clampPlaybackRate(defaultPlaybackSpeed),
  );
  const [loopRange, setLoopRangeState] = useState<LoopRange | null>(() =>
    normalizeLoopRange(initialLoopRange),
  );
  const [reloadNonce, setReloadNonce] = useState(0);

  const rateRef = useRef(playbackRate);
  rateRef.current = playbackRate;
  const loopRangeRef = useRef(loopRange);
  const hasUserRateOverrideRef = useRef(false);
  const lastLoopSeekAtRef = useRef(0);
  const requestIdRef = useRef(0);
  const playGenerationRef = useRef(0);
  const mountedRef = useRef(true);
  const isFocusedRef = useRef(isFocused);
  isFocusedRef.current = isFocused;

  useEffect(() => {
    void setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      interruptionMode: 'doNotMix',
      interruptionModeAndroid: 'doNotMix',
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!hasUserRateOverrideRef.current) {
      const clamped = clampPlaybackRate(defaultPlaybackSpeed);
      setPlaybackRateState(clamped);
      rateRef.current = clamped;
      try {
        player.setPlaybackRate(clamped);
      } catch {
        // Player may not have a loaded source yet.
      }
    }
  }, [defaultPlaybackSpeed, player]);

  useEffect(() => {
    const requestId = ++requestIdRef.current;

    if (typeof sourceUri === 'number') {
      setLocalUri(null);
      setIsDownloading(false);
      setDownloadError(null);
      return;
    }

    if (!sourceUri) {
      setLocalUri(null);
      setIsDownloading(false);
      setDownloadError(null);
      try {
        player.pause();
        player.replace(null);
      } catch {
        // Ignore cleanup errors when unmounted or idle.
      }
      return;
    }

    if (isLocalFileUri(sourceUri)) {
      setLocalUri(sourceUri);
      setIsDownloading(false);
      setDownloadError(null);
      try {
        player.replace(sourceUri);
        player.shouldCorrectPitch = true;
        player.setPlaybackRate(rateRef.current);
      } catch (err) {
        setDownloadError(mapCacheErrorToMediaError(err));
      }
      return;
    }

    setIsDownloading(true);
    setDownloadError(null);
    setLocalUri(null);

    void getCachedAudioUri(sourceUri, auth, { cacheKey, ttlMs })
      .then((fileUri) => {
        if (!mountedRef.current || requestIdRef.current !== requestId) return;
        setLocalUri(fileUri);
        setIsDownloading(false);
        player.replace(fileUri);
        player.shouldCorrectPitch = true;
        player.setPlaybackRate(rateRef.current);
      })
      .catch((error: unknown) => {
        if (!mountedRef.current || requestIdRef.current !== requestId) return;
        setIsDownloading(false);
        setDownloadError(mapCacheErrorToMediaError(error));
      });

    return () => {
      requestIdRef.current += 1;
    };
  }, [auth, cacheKey, player, reloadNonce, sourceUri, ttlMs]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        playGenerationRef.current += 1;
        try {
          player.pause();
        } catch {
          // Ignore if player already released.
        }
      }
    });
    return () => {
      subscription?.remove();
    };
  }, [player]);

  useEffect(() => {
    if (!isFocused) {
      playGenerationRef.current += 1;
      try {
        player.pause();
      } catch {
        // Ignore if player already released.
      }
    }
  }, [isFocused, player]);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      playGenerationRef.current += 1;
      try {
        player.pause();
      } catch {
        // Ignore if player already released.
      }
    };
  }, [player]);

  const positionMs = Number.isFinite(status.currentTime)
    ? Math.max(0, Math.round(status.currentTime * 1000))
    : 0;
  const durationMs = Number.isFinite(status.duration)
    ? Math.max(0, Math.round(status.duration * 1000))
    : 0;

  useEffect(() => {
    if (!loopRange) return;
    if (status.didJustFinish) {
      lastLoopSeekAtRef.current = Date.now();
      void player.seekTo(loopRange.startMs / 1000).then(() => {
        player.play();
      });
      return;
    }

    if (!status.playing) return;
    const action = computeAbLoopAction(positionMs, loopRange);
    if (action.shouldSeek) {
      const now = Date.now();
      if (now - lastLoopSeekAtRef.current >= LOOP_SEEK_COOLDOWN_MS) {
        lastLoopSeekAtRef.current = now;
        void player.seekTo(action.targetMs / 1000);
      }
    }
  }, [loopRange, player, positionMs, status.didJustFinish, status.playing]);

  const hasSource = Boolean(localUri) || bundledSource !== null;
  const play = useCallback(async () => {
    if (!hasSource || downloadError || !mountedRef.current || !isFocusedRef.current) return;
    const playGeneration = ++playGenerationRef.current;
    await setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
      shouldPlayInBackground: false,
      interruptionMode: 'doNotMix',
      interruptionModeAndroid: 'doNotMix',
    }).catch(() => undefined);
    if (
      !mountedRef.current
      || playGenerationRef.current !== playGeneration
      || !isFocusedRef.current
      || AppState.currentState === 'background'
      || AppState.currentState === 'inactive'
    ) {
      return;
    }
    if (!loopRangeRef.current && (status.didJustFinish || (durationMs > 0 && positionMs >= durationMs))) {
      await player.seekTo(0);
      if (
        !mountedRef.current
        || playGenerationRef.current !== playGeneration
        || !isFocusedRef.current
      ) {
        return;
      }
    }
    player.shouldCorrectPitch = true;
    player.setPlaybackRate(rateRef.current);
    player.play();
  }, [downloadError, durationMs, hasSource, player, positionMs, status.didJustFinish]);

  const pause = useCallback(() => {
    playGenerationRef.current += 1;
    player.pause();
  }, [player]);

  const seekTo = useCallback(
    async (targetMs: number) => {
      const clampedMs = Math.max(0, durationMs > 0 ? Math.min(durationMs, targetMs) : targetMs);
      await player.seekTo(clampedMs / 1000);
    },
    [durationMs, player],
  );

  const setRate = useCallback(
    (nextRate: number) => {
      hasUserRateOverrideRef.current = true;
      const clamped = clampPlaybackRate(nextRate);
      rateRef.current = clamped;
      setPlaybackRateState(clamped);
      player.shouldCorrectPitch = true;
      player.setPlaybackRate(clamped);
    },
    [player],
  );

  const setLoopRange = useCallback((range: LoopRange | null) => {
    const normalized = normalizeLoopRange(range);
    loopRangeRef.current = normalized;
    setLoopRangeState(normalized);
  }, []);

  const clearLoopRange = useCallback(() => {
    setLoopRange(null);
  }, [setLoopRange]);

  const retry = useCallback(() => {
    if (bundledSource !== null) {
      player.replace(bundledSource);
      return;
    }
    setReloadNonce((n) => n + 1);
  }, [bundledSource, player]);

  const runtimeError: MediaErrorInfo | null = useMemo(() => {
    if (downloadError) return downloadError;
    if (status.error) {
      return { code: 'playback', message: status.error };
    }
    return null;
  }, [downloadError, status.error]);

  const isLoading = isDownloading || (hasSource && !status.isLoaded && !runtimeError);

  return {
    localUri,
    isPlaying: Boolean(status.playing),
    isLoading,
    positionMs,
    durationMs,
    playbackRate,
    loopRange,
    error: runtimeError,
    play,
    pause,
    seekTo,
    setRate,
    setLoopRange,
    clearLoopRange,
    retry,
  };
}
