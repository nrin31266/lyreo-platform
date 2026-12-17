import NetInfo from '@react-native-community/netinfo';
import { AlertCircle, WifiOff } from 'lucide-react-native';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, AppState, View } from 'react-native';
import YoutubeIframe, {
  PLAYER_STATES,
  type YoutubeIframeRef,
} from 'react-native-youtube-iframe';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { AudioPlayerBar } from './audio-player-bar';
import {
  clampPlaybackRate,
  computeAbLoopAction,
  type LoopRange,
  type MediaErrorInfo,
  normalizeLoopRange,
  type PlaybackController,
  type PlaybackPositionListener,
} from './types';

export type YouTubeSubtitleOverlay = {
  text: string;
  translation?: string | null;
};

export type YouTubePlayerProps = {
  videoId: string;
  height?: number;
  sourceStartMs?: number;
  sourceEndMs?: number;
  expectedDurationMs?: number;
  defaultPlaybackSpeed?: number;
  autoPlay?: boolean;
  isOffline?: boolean;
  isFocused?: boolean;
  showControls?: boolean;
  /** When false, emits high-frequency positions via `subscribePosition` without React re-renders. */
  emitPositionState?: boolean;
  /** Edge-to-edge borderless video presentation with optional top/subtitle floating overlays. */
  fullBleed?: boolean;
  subtitleOverlay?: YouTubeSubtitleOverlay | null;
  subtitleOverlayNode?: React.ReactNode;
  topOverlay?: React.ReactNode;
  onControllerChange?: (controller: PlaybackController) => void;
  onError?: (error: MediaErrorInfo) => void;
  className?: string;
};

const POLL_INTERVAL_MS = 80;
const COMMAND_GRACE_MS = 600;
const PENDING_SEEK_MS = 2000;
// react-native-youtube-iframe sends JSON `{ eventName, meta }` via WebView.postMessage
// (which lands on `document` on Android and `window` on iOS), while hosted iframe_v2.html
// switches on raw string payloads on `window` and omits rate/volume handlers.
const YOUTUBE_MESSAGE_BRIDGE_SCRIPT = `(function () {
  if (window.__lyreoYtBridgeV2Installed) return;
  window.__lyreoYtBridgeV2Installed = true;
  function handleBridgeMessage(event) {
    try {
      var raw = event && event.data;
      if (typeof raw !== 'string' || raw.charCodeAt(0) !== 123) return;
      var payload = JSON.parse(raw);
      var p = window.player;
      if (!p || !payload || !payload.eventName) return;
      switch (payload.eventName) {
        case 'playVideo':
          if (typeof p.playVideo === 'function') p.playVideo();
          break;
        case 'pauseVideo':
          if (typeof p.pauseVideo === 'function') p.pauseVideo();
          break;
        case 'muteVideo':
          if (typeof p.mute === 'function') p.mute();
          break;
        case 'unMuteVideo':
          if (typeof p.unMute === 'function') p.unMute();
          break;
        case 'setVolume':
          if (typeof p.setVolume === 'function' && payload.meta && typeof payload.meta.volume === 'number') {
            p.setVolume(payload.meta.volume);
          }
          break;
        case 'setPlaybackRate':
          if (typeof p.setPlaybackRate === 'function' && payload.meta && typeof payload.meta.playbackRate === 'number') {
            p.setPlaybackRate(payload.meta.playbackRate);
          }
          break;
      }
    } catch (_) {}
  }
  function postAdState(nextInAd) {
    if (window.__lyreoInAd === nextInAd) return;
    window.__lyreoInAd = nextInAd;
    try {
      if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
        window.ReactNativeWebView.postMessage(JSON.stringify({
          eventType: 'playerQualityChange',
          data: nextInAd ? '__lyreo_ad:1' : '__lyreo_ad:0'
        }));
      }
    } catch (_) {}
  }
  function handleYoutubeMessage(event) {
    try {
      if (!event || !event.origin || String(event.origin).indexOf('youtube') === -1) return;
      var raw = event.data;
      if (typeof raw !== 'string' || raw.charCodeAt(0) !== 123) return;
      var data = JSON.parse(raw);
      if (!data || (data.event !== 'infoDelivery' && data.event !== 'initialDelivery') || !data.info) return;
      var adState = typeof data.info.adState === 'number' ? data.info.adState : null;
      var prog = data.info.progressState;
      if (adState === 1) {
        postAdState(true);
        return;
      }
      if (!prog || typeof prog !== 'object') {
        if (adState === 0 && window.__lyreoInAd === true) {
          postAdState(false);
        }
        return;
      }
      var ct = typeof data.info.currentTime === 'number' ? data.info.currentTime : null;
      var nextInAd = prog.allowSeeking === false
        || (window.__lyreoInAd === true && prog.loaded === 0 && ct !== null && ct > 0.5 && prog.current === 0);
      postAdState(nextInAd);
    } catch (_) {}
  }
  document.addEventListener('message', handleBridgeMessage);
  window.addEventListener('message', handleBridgeMessage);
  window.addEventListener('message', handleYoutubeMessage);
})();
true;`;
const YOUTUBE_WEBVIEW_PROPS = {
  androidLayerType: 'hardware' as const,
  allowsFullscreenVideo: true,
  mediaPlaybackRequiresUserAction: false,
  allowsInlineMediaPlayback: true,
  domStorageEnabled: true,
  injectedJavaScriptBeforeContentLoaded: YOUTUBE_MESSAGE_BRIDGE_SCRIPT,
  injectedJavaScript: YOUTUBE_MESSAGE_BRIDGE_SCRIPT,
};

export const YouTubePlayer = forwardRef<PlaybackController, YouTubePlayerProps>(
  function YouTubePlayer(
    {
      videoId,
      height = 210,
      sourceStartMs,
      sourceEndMs,
      expectedDurationMs,
      defaultPlaybackSpeed = 1.0,
      autoPlay = false,
      isOffline: isOfflineProp,
      isFocused = true,
      showControls = false,
      emitPositionState = true,
      fullBleed = false,
      subtitleOverlay = null,
      subtitleOverlayNode = null,
      topOverlay = null,
      onControllerChange,
      onError,
      className,
    },
    ref,
  ) {
    const { t } = useTranslation(['mobile', 'common']);
    const iframeRef = useRef<YoutubeIframeRef | null>(null);

    const [isReady, setIsReady] = useState(false);
    const [isPlaying, setIsPlaying] = useState(autoPlay);
    const [isAdPlaying, setIsAdPlaying] = useState(false);
    const [hasEnded, setHasEnded] = useState(false);
    const hasEndedRef = useRef(false);
    hasEndedRef.current = hasEnded;
    const [positionMs, setPositionMs] = useState(sourceStartMs ?? 0);
    const [durationMs, setDurationMs] = useState(
      sourceEndMs != null && sourceStartMs != null
        ? Math.max(0, sourceEndMs - sourceStartMs)
        : 0,
    );
    const positionMsRef = useRef(sourceStartMs ?? 0);
    const positionListenersRef = useRef<Set<PlaybackPositionListener>>(new Set());
    const emitPositionStateRef = useRef(emitPositionState);
    emitPositionStateRef.current = emitPositionState;
    const durationMsRef = useRef(
      sourceEndMs != null && sourceStartMs != null
        ? Math.max(0, sourceEndMs - sourceStartMs)
        : 0,
    );
    const onControllerChangeRef = useRef(onControllerChange);
    onControllerChangeRef.current = onControllerChange;
    const [playbackRate, setPlaybackRateState] = useState(() =>
      clampPlaybackRate(defaultPlaybackSpeed),
    );
    const [loopRange, setLoopRangeState] = useState<LoopRange | null>(null);
    const [iframeError, setIframeError] = useState<MediaErrorInfo | null>(null);
    const [netOffline, setNetOffline] = useState(false);
    const [reloadKey, setReloadKey] = useState(0);

    const hasUserRateOverrideRef = useRef(false);
    const lastLoopSeekAtRef = useRef(0);
    const loopRangeRef = useRef<LoopRange | null>(loopRange);
    loopRangeRef.current = loopRange;
    const desiredPlayingRef = useRef(autoPlay);
    const lastCommandAtRef = useRef(0);
    const lastSeekAtRef = useRef(0);
    const pendingSeekRef = useRef<{ targetMs: number; expiresAt: number } | null>(null);
    const pendingReadySeekRef = useRef<number | null>(null);
    const isReadyRef = useRef(false);
    isReadyRef.current = isReady;
    const stopAtMsRef = useRef<number | null>(null);
    const wasInAdRef = useRef(false);
    const bridgeAdActiveRef = useRef(false);
    const resumeAfterAdRef = useRef(false);
    const deferredSeekDuringAdRef = useRef<number | null>(null);
    const lastIntendedSeekMsRef = useRef<number | null>(null);
    const playbackRateRef = useRef(playbackRate);
    playbackRateRef.current = playbackRate;
    const offlineRef = useRef(false);
    const iframeErrorRef = useRef<MediaErrorInfo | null>(iframeError);
    iframeErrorRef.current = iframeError;

    const isAdSnapshot = useCallback(
      (totalMs: number, videoUrl: string) => {
        const referenceDurationMs =
          sourceEndMs ?? expectedDurationMs ?? (durationMsRef.current > 0 ? durationMsRef.current : 0);
        const adDurationThresholdMs =
          referenceDurationMs > 0 ? referenceDurationMs - Math.max(3000, referenceDurationMs * 0.05) : 0;
        const isAdByDuration =
          totalMs > 0 && adDurationThresholdMs > 0 && totalMs < adDurationThresholdMs;
        const isAdByUrl = typeof videoUrl === 'string' && videoUrl.length > 0 && !videoUrl.includes(videoId);
        return isAdByDuration || isAdByUrl;
      },
      [expectedDurationMs, sourceEndMs, videoId],
    );

    const setAdPlayingState = useCallback((nextAd: boolean) => {
      if (nextAd) {
        if (!wasInAdRef.current) {
          wasInAdRef.current = true;
          resumeAfterAdRef.current =
            desiredPlayingRef.current
            || pendingSeekRef.current != null
            || lastIntendedSeekMsRef.current != null;
          deferredSeekDuringAdRef.current =
            deferredSeekDuringAdRef.current
            ?? pendingSeekRef.current?.targetMs
            ?? lastIntendedSeekMsRef.current;
          setIsAdPlaying(true);
        }
        return;
      }
      if (!wasInAdRef.current) return;
      wasInAdRef.current = false;
      resumeAfterAdRef.current = false;
      setIsAdPlaying(false);
    }, []);

    const seekToRef = useRef<(targetMs: number) => void>(() => undefined);
    const finishAdTransition = useCallback(() => {
      if (!wasInAdRef.current) return false;
      wasInAdRef.current = false;
      const shouldResume = resumeAfterAdRef.current;
      resumeAfterAdRef.current = false;
      setIsAdPlaying(false);
      const deferredSeekMs = deferredSeekDuringAdRef.current;
      deferredSeekDuringAdRef.current = null;
      let sought = false;
      if (deferredSeekMs != null) {
        seekToRef.current(deferredSeekMs);
        sought = true;
      }
      if (shouldResume && !offlineRef.current && !iframeErrorRef.current) {
        desiredPlayingRef.current = true;
        lastCommandAtRef.current = Date.now();
        setIsPlaying(true);
      }
      return sought;
    }, []);

    const notifyPositionListeners = useCallback((nextMs: number) => {
      for (const listener of positionListenersRef.current) {
        try {
          listener(nextMs);
        } catch {
          // Isolate subscriber errors from player poll loop.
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

    const offline = isOfflineProp ?? netOffline;
    offlineRef.current = offline;

    useEffect(() => {
      if (isOfflineProp !== undefined) return;
      let active = true;
      void NetInfo.fetch()
        .then((state) => {
          if (active) {
            setNetOffline(state.isConnected === false);
          }
        })
        .catch(() => undefined);

      const unsubscribe = NetInfo.addEventListener((state) => {
        setNetOffline(state.isConnected === false);
      });
      return () => {
        active = false;
        unsubscribe();
      };
    }, [isOfflineProp]);

    useEffect(() => {
      if (!hasUserRateOverrideRef.current) {
        setPlaybackRateState(clampPlaybackRate(defaultPlaybackSpeed));
      }
    }, [defaultPlaybackSpeed]);

    useEffect(() => {
      const subscription = AppState.addEventListener('change', (nextState) => {
        if (nextState !== 'active') {
          setIsPlaying(false);
        }
      });
      return () => {
        subscription?.remove();
      };
    }, []);

    useEffect(() => {
      if (!isFocused) {
        desiredPlayingRef.current = false;
        lastCommandAtRef.current = Date.now();
        setIsPlaying(false);
      }
    }, [isFocused]);

    useEffect(() => {
      isReadyRef.current = false;
      setIsReady(false);
      setIframeError(null);
      desiredPlayingRef.current = autoPlay;
      lastCommandAtRef.current = 0;
      lastSeekAtRef.current = 0;
      pendingSeekRef.current = null;
      pendingReadySeekRef.current = null;
      stopAtMsRef.current = null;
      wasInAdRef.current = false;
      bridgeAdActiveRef.current = false;
      resumeAfterAdRef.current = false;
      setIsAdPlaying(false);
      deferredSeekDuringAdRef.current = null;
      lastIntendedSeekMsRef.current = null;
      setIsPlaying(autoPlay);
      setHasEnded(false);
      hasEndedRef.current = false;
      setLoopRangeState(null);
      loopRangeRef.current = null;
      const initialDur = sourceEndMs != null && sourceStartMs != null
        ? Math.max(0, sourceEndMs - sourceStartMs)
        : 0;
      durationMsRef.current = initialDur;
      setDurationMs(initialDur);
      const resetPos = sourceStartMs ?? 0;
      positionMsRef.current = resetPos;
      notifyPositionListeners(resetPos);
      if (emitPositionStateRef.current) {
        setPositionMs(resetPos);
      }
    }, [autoPlay, notifyPositionListeners, sourceEndMs, sourceStartMs, videoId]);

    const seekTo = useCallback(
      (targetMs: number) => {
        const minMs = sourceStartMs ?? 0;
        const knownDuration = durationMsRef.current;
        const maxMs = sourceEndMs ?? (knownDuration > 0 ? knownDuration : targetMs);
        const clampedMs = Math.max(minMs, Math.min(maxMs, targetMs));
        lastIntendedSeekMsRef.current = clampedMs;
        if (!isReadyRef.current) {
          pendingReadySeekRef.current = clampedMs;
          positionMsRef.current = clampedMs;
          notifyPositionListeners(clampedMs);
          if (emitPositionStateRef.current) {
            setPositionMs(clampedMs);
          }
          return;
        }
        pendingSeekRef.current = { targetMs: clampedMs, expiresAt: Date.now() + PENDING_SEEK_MS };
        lastSeekAtRef.current = Date.now();
        if (wasInAdRef.current) {
          deferredSeekDuringAdRef.current = clampedMs;
        }
        positionMsRef.current = clampedMs;
        if (sourceEndMs == null || clampedMs < sourceEndMs - 150) {
          hasEndedRef.current = false;
          setHasEnded(false);
        }
        notifyPositionListeners(clampedMs);
        if (emitPositionStateRef.current) {
          setPositionMs(clampedMs);
        }
        iframeRef.current?.seekTo(clampedMs / 1000, true);
      },
      [notifyPositionListeners, sourceEndMs, sourceStartMs],
    );
    seekToRef.current = seekTo;

    const play = useCallback(() => {
      if (offline || iframeError || !isReadyRef.current || wasInAdRef.current) return;
      desiredPlayingRef.current = true;
      lastCommandAtRef.current = Date.now();
      const atSegmentEnd = sourceEndMs != null && positionMsRef.current >= sourceEndMs - 120;
      if (hasEndedRef.current || atSegmentEnd) {
        hasEndedRef.current = false;
        setHasEnded(false);
        seekTo(sourceStartMs ?? 0);
      } else if (sourceStartMs != null && positionMsRef.current < sourceStartMs) {
        seekTo(sourceStartMs);
      }
      setIsPlaying(true);
    }, [iframeError, offline, seekTo, sourceEndMs, sourceStartMs]);

    const pause = useCallback(() => {
      desiredPlayingRef.current = false;
      lastCommandAtRef.current = Date.now();
      setIsPlaying(false);
    }, []);

    useEffect(() => {
      if (!offline) return;
      pause();
    }, [offline, pause]);

    const setRate = useCallback((rate: number) => {
      hasUserRateOverrideRef.current = true;
      setPlaybackRateState(clampPlaybackRate(rate));
    }, []);

    const setLoopRange = useCallback((range: LoopRange | null) => {
      const normalized = normalizeLoopRange(range);
      loopRangeRef.current = normalized;
      setLoopRangeState(normalized);
    }, []);

    const clearLoopRange = useCallback(() => {
      loopRangeRef.current = null;
      setLoopRangeState(null);
    }, []);

    const setStopAtMs = useCallback((stopMs: number | null) => {
      stopAtMsRef.current = stopMs != null && Number.isFinite(stopMs) ? Math.max(0, stopMs) : null;
    }, []);

    useEffect(() => {
      if (!isReady || !isPlaying || offline || iframeError) return;
      let active = true;
      let polling = false;
      const timer = setInterval(() => {
        if (!iframeRef.current || polling) return;
        polling = true;
        const shouldPollVideoUrl = typeof iframeRef.current.getVideoUrl === 'function';
        void Promise.all([
          iframeRef.current.getCurrentTime(),
          iframeRef.current.getDuration().catch(() => 0),
          shouldPollVideoUrl ? iframeRef.current.getVideoUrl().catch(() => '') : Promise.resolve(''),
        ])
          .then(([currentSec, durationSec, videoUrl]) => {
            if (!active) return;
            const currentMs = Math.max(0, Math.round(currentSec * 1000));
            const totalMs = Math.max(0, Math.round(durationSec * 1000));
            if (bridgeAdActiveRef.current || isAdSnapshot(totalMs, videoUrl)) {
              setAdPlayingState(true);
              if (pendingSeekRef.current) {
                pendingSeekRef.current.expiresAt = Date.now() + PENDING_SEEK_MS;
                deferredSeekDuringAdRef.current = pendingSeekRef.current.targetMs;
              }
              return;
            }
            if (wasInAdRef.current && finishAdTransition()) {
              return;
            }
            const boundedTotalMs = sourceEndMs != null && sourceStartMs != null
              ? Math.max(0, sourceEndMs - sourceStartMs)
              : totalMs;
            if (boundedTotalMs > 0 && boundedTotalMs !== durationMsRef.current) {
              durationMsRef.current = boundedTotalMs;
              setDurationMs(boundedTotalMs);
            }

            const pending = pendingSeekRef.current;
            if (pending) {
              if (Date.now() < pending.expiresAt && Math.abs(currentMs - pending.targetMs) > 350) {
                return;
              }
              pendingSeekRef.current = null;
            }
            if (
              lastIntendedSeekMsRef.current != null
              && currentMs > lastIntendedSeekMsRef.current + 400
            ) {
              lastIntendedSeekMsRef.current = null;
            }

            if (currentMs !== positionMsRef.current) {
              positionMsRef.current = currentMs;
              notifyPositionListeners(currentMs);
            }
            if (emitPositionStateRef.current) {
              setPositionMs(currentMs);
            }

            const activeLoop = loopRangeRef.current;
            if (activeLoop) {
              const action = computeAbLoopAction(currentMs, activeLoop);
              if (action.shouldSeek) {
                const now = Date.now();
                if (now - lastLoopSeekAtRef.current >= 300) {
                  lastLoopSeekAtRef.current = now;
                  seekTo(action.targetMs);
                }
                return;
              }
            }

            const stopAtMs = stopAtMsRef.current;
            if (stopAtMs != null && desiredPlayingRef.current && !activeLoop) {
              const leadMs = Math.round(130 * Math.max(0.5, playbackRateRef.current));
              if (currentMs >= stopAtMs - leadMs) {
                stopAtMsRef.current = null;
                lastIntendedSeekMsRef.current = null;
                desiredPlayingRef.current = false;
                lastCommandAtRef.current = Date.now();
                const snappedMs = stopAtMs;
                positionMsRef.current = snappedMs;
                notifyPositionListeners(snappedMs);
                if (emitPositionStateRef.current) {
                  setPositionMs(snappedMs);
                }
                setIsPlaying(false);
                return;
              }
            }

            if (sourceEndMs != null && currentMs >= sourceEndMs) {
              desiredPlayingRef.current = false;
              lastCommandAtRef.current = Date.now();
              hasEndedRef.current = true;
              setHasEnded(true);
              setIsPlaying(false);
            }
          })
          .catch(() => undefined)
          .finally(() => { polling = false; });
      }, POLL_INTERVAL_MS);

      return () => {
        active = false;
        clearInterval(timer);
      };
    }, [
      finishAdTransition,
      iframeError,
      isAdSnapshot,
      isPlaying,
      isReady,
      notifyPositionListeners,
      offline,
      seekTo,
      setAdPlayingState,
      sourceEndMs,
      sourceStartMs,
    ]);

    const activeError = useMemo<MediaErrorInfo | null>(() => {
      if (offline) {
        return { code: 'network', message: t('media.youtubeOffline') };
      }
      return iframeError;
    }, [iframeError, offline, t]);

    const handleRetry = useCallback(() => {
      setIframeError(null);
      isReadyRef.current = false;
      setIsReady(false);
      pendingReadySeekRef.current = null;
      wasInAdRef.current = false;
      bridgeAdActiveRef.current = false;
      resumeAfterAdRef.current = false;
      setIsAdPlaying(false);
      deferredSeekDuringAdRef.current = null;
      lastIntendedSeekMsRef.current = null;
      desiredPlayingRef.current = false;
      lastCommandAtRef.current = Date.now();
      hasEndedRef.current = false;
      setHasEnded(false);
      setIsPlaying(false);
      setReloadKey((k) => k + 1);
    }, []);

    const controller = useMemo<PlaybackController>(
      () => ({
        isPlaying,
        isLoading: !isReady && !activeError,
        isAdPlaying,
        hasEnded,
        positionMs,
        durationMs,
        playbackRate,
        loopRange,
        error: activeError,
        play,
        pause,
        seekTo,
        setRate,
        setLoopRange,
        clearLoopRange,
        setStopAtMs,
        sourceKind: 'youtube' as const,
        retry: handleRetry,
        getPositionMs,
        subscribePosition,
      }),
      [
        activeError,
        clearLoopRange,
        durationMs,
        getPositionMs,
        handleRetry,
        hasEnded,
        isAdPlaying,
        isPlaying,
        isReady,
        loopRange,
        pause,
        play,
        playbackRate,
        positionMs,
        seekTo,
        setLoopRange,
        setRate,
        setStopAtMs,
        subscribePosition,
      ],
    );

    useImperativeHandle(ref, () => controller, [controller]);

    useEffect(() => {
      onControllerChangeRef.current?.(controller);
    }, [controller]);

    const initialPlayerParams = useMemo(
      () => ({
        start: sourceStartMs != null ? Math.floor(sourceStartMs / 1000) : undefined,
        end: sourceEndMs != null ? Math.ceil(sourceEndMs / 1000) : undefined,
        controls: true,
        fullscreen: true,
        rel: false,
        showClosedCaptions: false,
        iv_load_policy: 3,
      }),
      [sourceEndMs, sourceStartMs],
    );

    const handleReady = useCallback(() => {
      isReadyRef.current = true;
      setIsReady(true);
      bridgeAdActiveRef.current = false;
      wasInAdRef.current = false;
      resumeAfterAdRef.current = false;
      deferredSeekDuringAdRef.current = null;
      setIsAdPlaying(false);
      setIframeError(null);
      const initialSeekMs = pendingReadySeekRef.current ?? (sourceStartMs != null && sourceStartMs > 0 ? sourceStartMs : null);
      pendingReadySeekRef.current = null;
      if (initialSeekMs != null && initialSeekMs > 0) {
        iframeRef.current?.seekTo(initialSeekMs / 1000, true);
      }
      void iframeRef.current
        ?.getDuration()
        .then((seconds) => {
          if (!Number.isFinite(seconds) || seconds <= 0) return;
          const rawDurationMs = Math.round(seconds * 1000);
          if (sourceEndMs == null && isAdSnapshot(rawDurationMs, '')) {
            return;
          }
          const totalMs = sourceEndMs != null && sourceStartMs != null
            ? Math.max(0, sourceEndMs - sourceStartMs)
            : rawDurationMs;
          durationMsRef.current = totalMs;
          setDurationMs(totalMs);
        })
        .catch(() => undefined);
    }, [isAdSnapshot, setAdPlayingState, sourceEndMs, sourceStartMs]);

    const handleStateChange = useCallback(
      (state: PLAYER_STATES) => {
        const withinCommandGrace = Date.now() - lastCommandAtRef.current < COMMAND_GRACE_MS;
        if (state === PLAYER_STATES.PLAYING) {
          if (withinCommandGrace && !desiredPlayingRef.current) {
            return;
          }
          desiredPlayingRef.current = true;
          setIsPlaying(true);
          if (iframeRef.current) {
            const pollUrl = typeof iframeRef.current.getVideoUrl === 'function'
              ? iframeRef.current.getVideoUrl().catch(() => '')
              : Promise.resolve('');
            void Promise.all([
              iframeRef.current.getDuration().catch(() => 0),
              pollUrl,
            ]).then(([durSec, url]) => {
              const totalMs = Math.max(0, Math.round(durSec * 1000));
              if (bridgeAdActiveRef.current || isAdSnapshot(totalMs, url)) {
                setAdPlayingState(true);
              } else {
                finishAdTransition();
              }
            });
          }
        } else if (state === PLAYER_STATES.PAUSED || state === PLAYER_STATES.ENDED) {
          const withinSeekGrace = Date.now() - lastSeekAtRef.current < 1500;
          if ((withinCommandGrace || withinSeekGrace) && desiredPlayingRef.current && state !== PLAYER_STATES.ENDED) {
            return;
          }
          if (wasInAdRef.current) {
            if (state === PLAYER_STATES.ENDED) {
              // Preserve playback intent so main video resumes automatically right after the ad finishes.
              return;
            }
            desiredPlayingRef.current = false;
            setIsPlaying(false);
            return;
          }
          const activeLoop = loopRangeRef.current;
          if (state === PLAYER_STATES.ENDED && activeLoop) {
            desiredPlayingRef.current = true;
            lastCommandAtRef.current = Date.now();
            hasEndedRef.current = false;
            setHasEnded(false);
            seekTo(activeLoop.startMs);
            setIsPlaying(true);
            return;
          }
          desiredPlayingRef.current = false;
          if (state === PLAYER_STATES.ENDED) {
            hasEndedRef.current = true;
            setHasEnded(true);
          } else {
            void iframeRef.current
              ?.getCurrentTime()
              .then((sec) => {
                if (wasInAdRef.current) return;
                const syncedMs = Math.max(0, Math.round(sec * 1000));
                if (syncedMs !== positionMsRef.current) {
                  positionMsRef.current = syncedMs;
                  notifyPositionListeners(syncedMs);
                  if (emitPositionStateRef.current) {
                    setPositionMs(syncedMs);
                  }
                }
              })
              .catch(() => undefined);
          }
          setIsPlaying(false);
        }
      },
      [finishAdTransition, isAdSnapshot, notifyPositionListeners, seekTo, setAdPlayingState],
    );

    const handlePlayerError = useCallback(
      (errorCode: string) => {
        const nextError: MediaErrorInfo = {
          code: 'youtube',
          message: errorCode,
        };
        desiredPlayingRef.current = false;
        setIsPlaying(false);
        setIframeError(nextError);
        onError?.(nextError);
      },
      [onError],
    );

    const handlePlaybackQualityChange = useCallback(
      (value: string) => {
        if (value === '__lyreo_ad:1') {
          bridgeAdActiveRef.current = true;
          setAdPlayingState(true);
          if (!desiredPlayingRef.current && Date.now() - lastCommandAtRef.current >= COMMAND_GRACE_MS) {
            desiredPlayingRef.current = true;
            setIsPlaying(true);
          }
          return;
        }
        if (value === '__lyreo_ad:0') {
          bridgeAdActiveRef.current = false;
          finishAdTransition();
          return;
        }
      },
      [finishAdTransition, setAdPlayingState],
    );

    return (
      <View className={cn(fullBleed ? 'w-full gap-0' : 'gap-3', className)}>
        {iframeError ? (
          <Card
            className={cn(
              'items-center justify-center gap-3 px-4 py-6',
              fullBleed ? 'rounded-none border-x-0 border-t-0' : undefined,
            )}
            style={{ minHeight: height }}
          >
            <Icon
              icon={AlertCircle}
              size={28}
              tone="destructive"
            />
            <Text className="text-center text-sm text-muted-foreground">
              {t('media.youtubeError')}
            </Text>
            <Button size="sm" variant="outline" onPress={handleRetry}>
              {t('common:actions.retry')}
            </Button>
            {topOverlay ? (
              <View pointerEvents="box-none" className="absolute inset-x-0 top-0 z-30">
                {topOverlay}
              </View>
            ) : null}
          </Card>
        ) : (
          <View
            className={cn(
              'relative overflow-hidden',
              fullBleed
                ? 'w-full bg-black'
                : 'rounded-lg border border-border bg-surface',
            )}
          >
            <YoutubeIframe
              key={`${videoId}-${reloadKey}`}
              ref={iframeRef}
              height={height}
              videoId={videoId}
              play={isPlaying}
              playbackRate={playbackRate}
              initialPlayerParams={initialPlayerParams}
              webViewProps={YOUTUBE_WEBVIEW_PROPS}
              onReady={handleReady}
              onChangeState={handleStateChange}
              onPlaybackQualityChange={handlePlaybackQualityChange}
              onError={handlePlayerError}
            />
            {!isReady && !offline ? (
              <View
                pointerEvents="auto"
                className="absolute inset-0 z-10 items-center justify-center gap-2 bg-black/75"
              >
                <ActivityIndicator color="white" />
                <Text variant="micro" className="font-medium text-white/85">
                  {t('media.loadingVideo')}
                </Text>
              </View>
            ) : null}
            {offline ? (
              <Card
                className={cn(
                  'absolute inset-0 z-20 items-center justify-center gap-3 px-4 py-6',
                  fullBleed ? 'rounded-none border-x-0 border-t-0' : undefined,
                )}
                style={{ minHeight: height }}
              >
                <Icon
                  icon={WifiOff}
                  size={28}
                  tone="warning"
                />
                <Text className="text-center text-sm text-muted-foreground">
                  {t('media.youtubeOffline')}
                </Text>
              </Card>
            ) : null}
            {topOverlay ? (
              <View pointerEvents="box-none" className="absolute inset-x-0 top-0 z-30">
                {topOverlay}
              </View>
            ) : null}
            {!isReady || isAdPlaying || offline ? null : subtitleOverlayNode ? (
              subtitleOverlayNode
            ) : subtitleOverlay?.text ? (
              <View
                pointerEvents="none"
                className="absolute inset-x-3 bottom-8 z-10 items-center"
              >
                <View className="max-w-full rounded-xl bg-black/75 px-3 py-1.5">
                  <Text
                    numberOfLines={2}
                    className="text-center text-xs font-semibold leading-4 text-white"
                  >
                    {subtitleOverlay.text}
                  </Text>
                  {subtitleOverlay.translation ? (
                    <Text
                      numberOfLines={1}
                      className="mt-0.5 text-center text-[11px] leading-4 text-white/80"
                    >
                      {subtitleOverlay.translation}
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : null}
          </View>
        )}

        {showControls && !activeError ? (
          <AudioPlayerBar controller={controller} onRetry={handleRetry} />
        ) : null}
      </View>
    );
  },
);
