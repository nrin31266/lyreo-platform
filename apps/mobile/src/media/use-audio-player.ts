import {
  useAudioPlayer as useExpoAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useSession } from '@/auth/use-session';
import { AudioCacheError, getCachedAudioUri, isLocalFileUri } from './audio-cache';
import { ensurePlaybackAudioMode, isPlaybackAudioModeReady } from './audio-session';
import {
  clampPlaybackRate,
  computeAbLoopAction,
  type LoopRange,
  type MediaAuthAdapter,
  type MediaErrorCode,
  type MediaErrorInfo,
  normalizeLoopRange,
  type PlaybackController,
  type PlaybackPositionListener,
} from './types';

export type UseAudioPlayerOptions = {
  sourceUri: string | number | null | undefined;
  cacheKey?: string;
  ttlMs?: number;
  expiresAtMs?: number;
  defaultPlaybackSpeed?: number;
  initialLoopRange?: LoopRange | null;
  isFocused?: boolean;
  updateInterval?: number;
  keepAudioSessionActive?: boolean;
  /**
   * When false, keeps high-frequency `currentTime` updates out of React state
   * (consumers should read `subscribePosition` / `getPositionMs`). Defaults to true.
   */
  emitPositionState?: boolean;
  auth?: MediaAuthAdapter;
};

export type UseAudioPlayerResult = PlaybackController & {
  localUri: string | null;
  didJustFinish: boolean;
  retry: () => void;
};

type RawPlayerStatus = {
  currentTime: number;
  duration: number;
  playing: boolean;
  isLoaded: boolean;
  didJustFinish: boolean;
  error?: string | null;
};

type DiscretePlayerStatus = {
  durationMs: number;
  playing: boolean;
  isLoaded: boolean;
  didJustFinish: boolean;
  error: string | null;
};

const DEFAULT_DISCRETE_STATUS: DiscretePlayerStatus = {
  durationMs: 0,
  playing: false,
  isLoaded: false,
  didJustFinish: false,
  error: null,
};

const NOOP_STATUS_PLAYER = {
  id: '__lyreo-noop-audio-player__',
  addListener: () => ({ remove: () => undefined }),
  removeAllListeners: () => undefined,
  emit: () => undefined,
  listenerCount: () => 0,
  currentStatus: {
    id: '__lyreo-noop-audio-player__',
    currentTime: 0,
    duration: 0,
    playing: false,
    isLoaded: false,
    isBuffering: false,
    didJustFinish: false,
    playbackRate: 1,
    shouldCorrectPitch: false,
    mute: false,
    loop: false,
    reasonForWaitingToPlay: '',
    timeControlStatus: 'paused',
  },
} as unknown as ReturnType<typeof useExpoAudioPlayer>;

const LOOP_SEEK_COOLDOWN_MS = 180;

function mapCacheErrorToMediaError(error: unknown): MediaErrorInfo {
  if (error instanceof AudioCacheError) {
    const code: MediaErrorCode =
      error.kind === 'purged' || error.kind === 'server' || error.kind === 'cancelled'
        ? 'network'
        : error.kind;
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
    expiresAtMs,
    defaultPlaybackSpeed = 1.0,
    initialLoopRange = null,
    isFocused = true,
    updateInterval = 100,
    keepAudioSessionActive,
    emitPositionState = true,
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
  const playerOptions = useMemo(
    () =>
      keepAudioSessionActive === undefined
        ? { updateInterval, downloadFirst: bundledSource !== null }
        : { updateInterval, downloadFirst: bundledSource !== null, keepAudioSessionActive },
    [bundledSource, keepAudioSessionActive, updateInterval],
  );
  const player = useExpoAudioPlayer(bundledSource, playerOptions);
  const canListenNatively = typeof (player as { addListener?: unknown }).addListener === 'function';
  const useNativeListenerMode = !emitPositionState && canListenNatively;
  const hookStatus = useAudioPlayerStatus(useNativeListenerMode ? NOOP_STATUS_PLAYER : player);
  const [discreteStatus, setDiscreteStatus] = useState<DiscretePlayerStatus>(DEFAULT_DISCRETE_STATUS);
  const positionListenersRef = useRef<Set<PlaybackPositionListener>>(new Set());

  const [localUri, setLocalUri] = useState<string | null>(null);
  const [replacingUri, setReplacingUri] = useState<string | null>(null);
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
  loopRangeRef.current = loopRange;
  const isDownloadingRef = useRef(isDownloading);
  isDownloadingRef.current = isDownloading;
  const appliedRateRef = useRef<number | null>(null);
  const loadedUriRef = useRef<string | number | null>(bundledSource);
  const hasUserRateOverrideRef = useRef(false);
  const lastLoopSeekAtRef = useRef(0);
  const requestIdRef = useRef(0);
  const playGenerationRef = useRef(0);
  const mountedRef = useRef(true);
  const isFocusedRef = useRef(isFocused);
  isFocusedRef.current = isFocused;
  // Keeps old track status/didJustFinish isolated while ExoPlayer swaps media sources asynchronously.
  const replacingUriRef = useRef<string | null>(null);
  replacingUriRef.current = replacingUri;
  const sawUnloadedDuringReplaceRef = useRef(false);
  const replaceStartedAtRef = useRef(0);
  const positionMsRef = useRef(0);
  const durationMsRef = useRef(0);
  const freshDidJustFinishRef = useRef(false);
  const pendingSeekRef = useRef<{ targetMs: number; expiresAt: number } | null>(null);
  const optimisticPlayingRef = useRef<{ value: boolean; until: number } | null>(null);

  const notifyPositionListeners = useCallback((nextPosMs: number) => {
    for (const listener of positionListenersRef.current) {
      try {
        listener(nextPosMs);
      } catch {
        // Isolate subscriber failures from audio loop.
      }
    }
  }, []);

  const getPositionMs = useCallback(() => positionMsRef.current, []);
  const subscribePosition = useCallback((listener: PlaybackPositionListener) => {
    positionListenersRef.current.add(listener);
    return () => {
      positionListenersRef.current.delete(listener);
    };
  }, []);

  const evaluateReplacingAndLoop = useCallback(
    (rawStatus: RawPlayerStatus) => {
      const replacing = replacingUriRef.current;
      if (replacing) {
        if (!rawStatus.isLoaded) {
          sawUnloadedDuringReplaceRef.current = true;
          return true;
        }
        if (rawStatus.didJustFinish) {
          return true;
        }
        if (sawUnloadedDuringReplaceRef.current || rawStatus.currentTime < 0.5 || rawStatus.playing) {
          replacingUriRef.current = null;
          sawUnloadedDuringReplaceRef.current = false;
          setReplacingUri(null);
        } else {
          return true;
        }
      }

      const rawPosMs = Number.isFinite(rawStatus.currentTime)
        ? Math.max(0, Math.round(rawStatus.currentTime * 1000))
        : 0;
      const activeLoop = loopRangeRef.current;
      const didFinish = Boolean(rawStatus.didJustFinish && !isDownloadingRef.current);
      if (activeLoop) {
        if (didFinish) {
          lastLoopSeekAtRef.current = Date.now();
          const playGen = playGenerationRef.current;
          void player.seekTo(activeLoop.startMs / 1000).then(() => {
            if (
              !mountedRef.current
              || !isFocusedRef.current
              || playGenerationRef.current !== playGen
              || AppState.currentState === 'background'
              || AppState.currentState === 'inactive'
            ) {
              return;
            }
            player.play();
          }).catch(() => undefined);
          return false;
        }
        if (rawStatus.playing) {
          const action = computeAbLoopAction(rawPosMs, activeLoop);
          if (action.shouldSeek) {
            const now = Date.now();
            if (now - lastLoopSeekAtRef.current >= LOOP_SEEK_COOLDOWN_MS) {
              lastLoopSeekAtRef.current = now;
              void player.seekTo(action.targetMs / 1000);
            }
          }
        }
      }
      return false;
    },
    [player],
  );

  // Register BEFORE source-loading effects and seed from player.currentStatus so fast local/cached loads never hang in isLoading.
  useEffect(() => {
    if (!useNativeListenerMode) return;
    const applyRawStatus = (nextStatus: RawPlayerStatus) => {
      if (!mountedRef.current) return;
      const stillReplacing = evaluateReplacingAndLoop(nextStatus);
      const nextDurationMs = Number.isFinite(nextStatus.duration)
        ? Math.max(0, Math.round(nextStatus.duration * 1000))
        : 0;
      const rawPosMs = stillReplacing || !Number.isFinite(nextStatus.currentTime)
        ? 0
        : Math.max(0, Math.round(nextStatus.currentTime * 1000));
      let nextPosMs = rawPosMs;
      const pending = pendingSeekRef.current;
      if (pending) {
        if (Date.now() < pending.expiresAt && Math.abs(rawPosMs - pending.targetMs) > 250) {
          nextPosMs = positionMsRef.current;
        } else {
          pendingSeekRef.current = null;
        }
      }
      if (!stillReplacing && nextPosMs !== positionMsRef.current) {
        positionMsRef.current = nextPosMs;
        notifyPositionListeners(nextPosMs);
      }
      durationMsRef.current = stillReplacing ? 0 : nextDurationMs;
      const nextError = nextStatus.error ?? null;
      const rawPlaying = stillReplacing ? false : Boolean(nextStatus.playing);
      const nextLoaded = stillReplacing ? false : Boolean(nextStatus.isLoaded);
      const nextFinished = stillReplacing ? false : Boolean(nextStatus.didJustFinish);
      let nextPlaying = rawPlaying;
      const opt = optimisticPlayingRef.current;
      if (opt) {
        if (stillReplacing || nextFinished || nextError || rawPlaying === opt.value || Date.now() >= opt.until) {
          optimisticPlayingRef.current = null;
        } else {
          nextPlaying = opt.value;
        }
      }
      setDiscreteStatus((prev) => {
        if (
          prev.durationMs === nextDurationMs
          && prev.playing === nextPlaying
          && prev.isLoaded === nextLoaded
          && prev.didJustFinish === nextFinished
          && prev.error === nextError
        ) {
          return prev;
        }
        return {
          durationMs: nextDurationMs,
          playing: nextPlaying,
          isLoaded: nextLoaded,
          didJustFinish: nextFinished,
          error: nextError,
        };
      });
    };

    const initial = (player as unknown as { currentStatus?: RawPlayerStatus }).currentStatus;
    if (initial && (initial.isLoaded || initial.error || initial.playing)) {
      applyRawStatus(initial);
    }

    const sub = (player as unknown as {
      addListener: (event: string, cb: (status: RawPlayerStatus) => void) => { remove: () => void };
    }).addListener('playbackStatusUpdate', applyRawStatus);
    return () => {
      sub?.remove?.();
    };
  }, [evaluateReplacingAndLoop, notifyPositionListeners, player, useNativeListenerMode]);

  const syncPlaybackRate = useCallback(
    (nextRate: number) => {
      if (appliedRateRef.current === nextRate) return;
      if (Math.abs(nextRate - 1.0) < 0.01) {
        player.shouldCorrectPitch = false;
        // Bypass ExoPlayer time-stretching DSP at 1.0x unless restoring from a non-1.0x rate.
        if (appliedRateRef.current !== null && Math.abs(appliedRateRef.current - 1.0) >= 0.01) {
          player.setPlaybackRate(1.0);
        }
      } else {
        player.shouldCorrectPitch = true;
        if (Platform.OS === 'ios') {
          player.setPlaybackRate(nextRate, 'high');
        } else {
          player.setPlaybackRate(nextRate);
        }
      }
      appliedRateRef.current = nextRate;
    },
    [player],
  );

  useEffect(() => {
    void ensurePlaybackAudioMode().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!hasUserRateOverrideRef.current) {
      const clamped = clampPlaybackRate(defaultPlaybackSpeed);
      setPlaybackRateState(clamped);
      rateRef.current = clamped;
      try {
        syncPlaybackRate(clamped);
      } catch {
        // Player may not have a loaded source yet.
      }
    }
  }, [defaultPlaybackSpeed, syncPlaybackRate]);

  useEffect(() => {
    const requestId = ++requestIdRef.current;

    if (typeof sourceUri === 'number') {
      loadedUriRef.current = sourceUri;
      appliedRateRef.current = null;
      replacingUriRef.current = null;
      sawUnloadedDuringReplaceRef.current = false;
      setReplacingUri(null);
      setLocalUri(null);
      setIsDownloading(false);
      setDownloadError(null);
      return;
    }

    if (!sourceUri) {
      replacingUriRef.current = null;
      sawUnloadedDuringReplaceRef.current = false;
      pendingSeekRef.current = null;
      freshDidJustFinishRef.current = false;
      positionMsRef.current = 0;
      durationMsRef.current = 0;
      setReplacingUri(null);
      setDiscreteStatus(DEFAULT_DISCRETE_STATUS);
      setLocalUri(null);
      setIsDownloading(false);
      setDownloadError(null);
      if (loadedUriRef.current !== null) {
        loadedUriRef.current = null;
        appliedRateRef.current = null;
        try {
          player.pause();
          player.replace(null);
        } catch {
          // Ignore cleanup errors when unmounted or idle.
        }
      }
      return;
    }

    if (isLocalFileUri(sourceUri)) {
      setLocalUri(sourceUri);
      setIsDownloading(false);
      setDownloadError(null);
      try {
        if (loadedUriRef.current !== sourceUri) {
          if (loadedUriRef.current !== null) {
            try {
              player.pause();
            } catch {
              // Ignore pause failures during track swap.
            }
          }
          loadedUriRef.current = sourceUri;
          appliedRateRef.current = null;
          pendingSeekRef.current = null;
          freshDidJustFinishRef.current = false;
          positionMsRef.current = 0;
          durationMsRef.current = 0;
          sawUnloadedDuringReplaceRef.current = false;
          replaceStartedAtRef.current = Date.now();
          replacingUriRef.current = sourceUri;
          setDiscreteStatus(DEFAULT_DISCRETE_STATUS);
          setReplacingUri(sourceUri);
          player.replace(sourceUri);
        }
        syncPlaybackRate(rateRef.current);
      } catch (err) {
        replacingUriRef.current = null;
        sawUnloadedDuringReplaceRef.current = false;
        setReplacingUri(null);
        setDownloadError(mapCacheErrorToMediaError(err));
      }
      return;
    }

    if (loadedUriRef.current !== null) {
      loadedUriRef.current = null;
      appliedRateRef.current = null;
      try {
        player.pause();
      } catch {
        // Ignore cleanup errors when switching tracks.
      }
    }
    replacingUriRef.current = null;
    sawUnloadedDuringReplaceRef.current = false;
    pendingSeekRef.current = null;
    freshDidJustFinishRef.current = false;
    positionMsRef.current = 0;
    durationMsRef.current = 0;
    setDiscreteStatus(DEFAULT_DISCRETE_STATUS);
    setReplacingUri(null);
    setIsDownloading(true);
    setDownloadError(null);
    setLocalUri(null);
    const controller = new AbortController();

    void getCachedAudioUri(sourceUri, auth, { cacheKey, ttlMs, expiresAtMs, signal: controller.signal })
      .then((fileUri) => {
        if (!mountedRef.current || requestIdRef.current !== requestId) return;
        setLocalUri(fileUri);
        setIsDownloading(false);
        if (loadedUriRef.current !== fileUri) {
          if (loadedUriRef.current !== null) {
            try {
              player.pause();
            } catch {
              // Ignore pause failures during track swap.
            }
          }
          loadedUriRef.current = fileUri;
          appliedRateRef.current = null;
          pendingSeekRef.current = null;
          freshDidJustFinishRef.current = false;
          sawUnloadedDuringReplaceRef.current = false;
          replaceStartedAtRef.current = Date.now();
          replacingUriRef.current = fileUri;
          setDiscreteStatus(DEFAULT_DISCRETE_STATUS);
          setReplacingUri(fileUri);
          player.replace(fileUri);
        }
        syncPlaybackRate(rateRef.current);
      })
      .catch((error: unknown) => {
        if (
          !mountedRef.current
          || requestIdRef.current !== requestId
          || controller.signal.aborted
          || (error instanceof AudioCacheError && error.kind === 'cancelled')
        ) {
          return;
        }
        setIsDownloading(false);
        setDownloadError(mapCacheErrorToMediaError(error));
      });

    return () => {
      requestIdRef.current += 1;
      controller.abort();
    };
  }, [auth, cacheKey, expiresAtMs, player, reloadNonce, sourceUri, syncPlaybackRate, ttlMs]);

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
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      playGenerationRef.current += 1;
    };
  }, []);

  useEffect(() => {
    return () => {
      playGenerationRef.current += 1;
      try {
        player.pause();
      } catch {
        // Ignore if player already released.
      }
    };
  }, [player]);

  // Safety timeout in case ExoPlayer finishes replacing quietly without emitting intermediate states.
  useEffect(() => {
    if (!replacingUri) return;
    positionMsRef.current = 0;
    notifyPositionListeners(0);
    const elapsed = Date.now() - replaceStartedAtRef.current;
    const remaining = Math.max(0, 450 - elapsed);
    const timer = setTimeout(() => {
      if (replacingUriRef.current === replacingUri) {
        replacingUriRef.current = null;
        sawUnloadedDuringReplaceRef.current = false;
        setReplacingUri(null);
      }
    }, remaining);
    return () => clearTimeout(timer);
  }, [notifyPositionListeners, replacingUri]);

  // Fallback React-state mode (used when `emitPositionState` is true or player mock has no `addListener`).
  useEffect(() => {
    if (useNativeListenerMode) return;
    const stillReplacing = evaluateReplacingAndLoop(hookStatus as RawPlayerStatus);
    const rawPosMs = stillReplacing || !Number.isFinite(hookStatus.currentTime)
      ? 0
      : Math.max(0, Math.round(hookStatus.currentTime * 1000));
    let nextPosMs = rawPosMs;
    const pending = pendingSeekRef.current;
    if (pending) {
      if (Date.now() < pending.expiresAt && Math.abs(rawPosMs - pending.targetMs) > 250) {
        nextPosMs = positionMsRef.current;
      } else {
        pendingSeekRef.current = null;
      }
    }
    if (!stillReplacing && nextPosMs !== positionMsRef.current) {
      positionMsRef.current = nextPosMs;
      notifyPositionListeners(nextPosMs);
    }
  }, [evaluateReplacingAndLoop, hookStatus, notifyPositionListeners, useNativeListenerMode]);

  const effectiveStatus = useNativeListenerMode ? discreteStatus : hookStatus;
  const rawDurationMs = useNativeListenerMode
    ? discreteStatus.durationMs
    : Number.isFinite(hookStatus.duration)
      ? Math.max(0, Math.round(hookStatus.duration * 1000))
      : 0;
  const isReplacing = replacingUri !== null;
  // In native listener mode keep exported `positionMs` constant so `audioController` memo
  // never invalidates on playback ticks; live consumers read `getPositionMs` / `subscribePosition`.
  const positionMs = useNativeListenerMode
    ? 0
    : isReplacing
      ? 0
      : Number.isFinite(hookStatus.currentTime)
        ? Math.max(0, Math.round(hookStatus.currentTime * 1000))
        : 0;
  const durationMs = isReplacing ? 0 : rawDurationMs;
  const freshDidJustFinish = Boolean(effectiveStatus.didJustFinish && !isDownloading && !isReplacing && !pendingSeekRef.current);
  if (useNativeListenerMode) {
    if (isReplacing) positionMsRef.current = 0;
  } else {
    positionMsRef.current = pendingSeekRef.current ? positionMsRef.current : positionMs;
  }
  durationMsRef.current = durationMs;
  freshDidJustFinishRef.current = freshDidJustFinish;

  const hasSource = Boolean(localUri) || bundledSource !== null;
  const play = useCallback(async (playOptions?: { fromStart?: boolean }) => {
    if (!hasSource || downloadError || !mountedRef.current || !isFocusedRef.current || replacingUriRef.current !== null) return;
    const playGeneration = ++playGenerationRef.current;
    const curPos = positionMsRef.current;
    const curDur = durationMsRef.current;
    const didFinish = freshDidJustFinishRef.current;
    const atEnd =
      !loopRangeRef.current
      && (
        (curDur > 0 && curPos >= Math.max(0, curDur - 40))
        || (didFinish && curPos <= 0 && curDur === 0)
        || (didFinish && curDur > 0 && curPos >= Math.max(0, curDur - 40))
      );
    const shouldSeekStart = Boolean(playOptions?.fromStart && (didFinish || curPos >= 50)) || atEnd;

    if (useNativeListenerMode) {
      optimisticPlayingRef.current = { value: true, until: Date.now() + 350 };
      setDiscreteStatus((prev) =>
        prev.playing && !prev.didJustFinish
          ? prev
          : { ...prev, playing: true, didJustFinish: false },
      );
    }

    if (isPlaybackAudioModeReady() && !shouldSeekStart) {
      if (
        !mountedRef.current
        || playGenerationRef.current !== playGeneration
        || !isFocusedRef.current
        || AppState.currentState === 'background'
        || AppState.currentState === 'inactive'
      ) {
        return;
      }
      syncPlaybackRate(rateRef.current);
      player.play();
      return;
    }

    if (!isPlaybackAudioModeReady()) {
      await ensurePlaybackAudioMode().catch(() => undefined);
    }
    if (
      !mountedRef.current
      || playGenerationRef.current !== playGeneration
      || !isFocusedRef.current
      || AppState.currentState === 'background'
      || AppState.currentState === 'inactive'
    ) {
      return;
    }
    if (shouldSeekStart) {
      pendingSeekRef.current = { targetMs: 0, expiresAt: Date.now() + 450 };
      freshDidJustFinishRef.current = false;
      await player.seekTo(0);
      positionMsRef.current = 0;
      notifyPositionListeners(0);
      if (
        !mountedRef.current
        || playGenerationRef.current !== playGeneration
        || !isFocusedRef.current
      ) {
        return;
      }
    }
    syncPlaybackRate(rateRef.current);
    player.play();
  }, [downloadError, hasSource, notifyPositionListeners, player, syncPlaybackRate, useNativeListenerMode]);

  const pause = useCallback(() => {
    playGenerationRef.current += 1;
    if (useNativeListenerMode) {
      optimisticPlayingRef.current = { value: false, until: Date.now() + 350 };
      setDiscreteStatus((prev) => (!prev.playing ? prev : { ...prev, playing: false }));
    }
    player.pause();
  }, [player, useNativeListenerMode]);

  const seekTo = useCallback(
    async (targetMs: number) => {
      if (!hasSource || downloadError || !mountedRef.current || replacingUriRef.current !== null) return;
      const curDur = durationMsRef.current;
      const clampedMs = Math.max(0, curDur > 0 ? Math.min(curDur, targetMs) : targetMs);
      pendingSeekRef.current = { targetMs: clampedMs, expiresAt: Date.now() + 450 };
      if (curDur === 0 || clampedMs < curDur - 40) {
        freshDidJustFinishRef.current = false;
        setDiscreteStatus((prev) => (prev.didJustFinish ? { ...prev, didJustFinish: false } : prev));
      }
      positionMsRef.current = clampedMs;
      notifyPositionListeners(clampedMs);
      try {
        await player.seekTo(clampedMs / 1000);
      } catch {
        // Native player may still be finishing source replacement.
      }
    },
    [downloadError, hasSource, notifyPositionListeners, player],
  );

  const setRate = useCallback(
    (nextRate: number) => {
      hasUserRateOverrideRef.current = true;
      const clamped = clampPlaybackRate(nextRate);
      rateRef.current = clamped;
      setPlaybackRateState(clamped);
      try {
        syncPlaybackRate(clamped);
      } catch {
        // Player may still be loading source.
      }
    },
    [syncPlaybackRate],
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
    setDownloadError(null);
    setDiscreteStatus((prev) => (prev.error ? { ...prev, error: null } : prev));
    if (bundledSource !== null) {
      loadedUriRef.current = bundledSource;
      appliedRateRef.current = null;
      player.replace(bundledSource);
      return;
    }
    loadedUriRef.current = null;
    appliedRateRef.current = null;
    setReloadNonce((n) => n + 1);
  }, [bundledSource, player]);

  const runtimeError: MediaErrorInfo | null = useMemo(() => {
    if (downloadError) return downloadError;
    if (effectiveStatus.error) {
      return { code: 'playback', message: effectiveStatus.error };
    }
    return null;
  }, [downloadError, effectiveStatus.error]);

  const isLoading =
    Boolean(sourceUri && !hasSource && !runtimeError)
    || isDownloading
    || isReplacing
    || (hasSource && !effectiveStatus.isLoaded && !runtimeError);

  return {
    localUri,
    didJustFinish: freshDidJustFinish,
    hasEnded: freshDidJustFinish,
    isPlaying: isReplacing ? false : Boolean(effectiveStatus.playing),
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
    getPositionMs,
    subscribePosition,
    retry,
  };
}
