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
import { AppState, View } from 'react-native';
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
  topOverlay?: React.ReactNode;
  onControllerChange?: (controller: PlaybackController) => void;
  onError?: (error: MediaErrorInfo) => void;
  className?: string;
};

const POLL_INTERVAL_MS = 150;
const YOUTUBE_WEBVIEW_PROPS = {
  androidLayerType: 'hardware' as const,
  allowsFullscreenVideo: true,
  mediaPlaybackRequiresUserAction: false,
  allowsInlineMediaPlayback: true,
  domStorageEnabled: true,
};

export const YouTubePlayer = forwardRef<PlaybackController, YouTubePlayerProps>(
  function YouTubePlayer(
    {
      videoId,
      height = 210,
      sourceStartMs,
      sourceEndMs,
      defaultPlaybackSpeed = 1.0,
      autoPlay = false,
      isOffline: isOfflineProp,
      isFocused = true,
      showControls = false,
      emitPositionState = true,
      fullBleed = false,
      subtitleOverlay = null,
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
        setIsPlaying(false);
      }
    }, [isFocused]);

    useEffect(() => {
      setIsReady(false);
      setIframeError(null);
      const resetPos = sourceStartMs ?? 0;
      positionMsRef.current = resetPos;
      notifyPositionListeners(resetPos);
      if (emitPositionStateRef.current) {
        setPositionMs(resetPos);
      }
    }, [notifyPositionListeners, sourceStartMs, videoId]);

    const seekTo = useCallback(
      (targetMs: number) => {
        const minMs = sourceStartMs ?? 0;
        const knownDuration = durationMsRef.current;
        const maxMs = sourceEndMs ?? (knownDuration > 0 ? knownDuration : targetMs);
        const clampedMs = Math.max(minMs, Math.min(maxMs, targetMs));
        positionMsRef.current = clampedMs;
        notifyPositionListeners(clampedMs);
        if (emitPositionStateRef.current) {
          setPositionMs(clampedMs);
        }
        iframeRef.current?.seekTo(clampedMs / 1000, true);
      },
      [notifyPositionListeners, sourceEndMs, sourceStartMs],
    );

    const play = useCallback(() => {
      if (offline || iframeError) return;
      if (sourceStartMs != null && positionMsRef.current < sourceStartMs) {
        seekTo(sourceStartMs);
      }
      setIsPlaying(true);
    }, [iframeError, offline, seekTo, sourceStartMs]);

    const pause = useCallback(() => {
      setIsPlaying(false);
    }, []);

    useEffect(() => {
      if (!offline) return;
      pause();
      setIsReady(false);
    }, [offline, pause]);

    const setRate = useCallback((rate: number) => {
      hasUserRateOverrideRef.current = true;
      setPlaybackRateState(clampPlaybackRate(rate));
    }, []);

    const setLoopRange = useCallback((range: LoopRange | null) => {
      setLoopRangeState(normalizeLoopRange(range));
    }, []);

    const clearLoopRange = useCallback(() => {
      setLoopRangeState(null);
    }, []);

    useEffect(() => {
      if (!isReady || !isPlaying || offline || iframeError) return;
      let active = true;
      let polling = false;
      const timer = setInterval(() => {
        if (!iframeRef.current || polling) return;
        polling = true;
        void Promise.all([
          iframeRef.current.getCurrentTime(),
          durationMsRef.current > 0 ? Promise.resolve(0) : iframeRef.current.getDuration(),
        ])
          .then(([currentSec, durationSec]) => {
            if (!active) return;
            const currentMs = Math.max(0, Math.round(currentSec * 1000));
            const totalMs = Math.max(0, Math.round(durationSec * 1000));
            if (currentMs !== positionMsRef.current) {
              positionMsRef.current = currentMs;
              notifyPositionListeners(currentMs);
            }
            if (emitPositionStateRef.current) {
              setPositionMs(currentMs);
            }
            if (totalMs > 0 && totalMs !== durationMsRef.current) {
              durationMsRef.current = totalMs;
              setDurationMs(totalMs);
            }

            if (loopRange) {
              const action = computeAbLoopAction(currentMs, loopRange);
              if (action.shouldSeek) {
                const now = Date.now();
                if (now - lastLoopSeekAtRef.current >= 300) {
                  lastLoopSeekAtRef.current = now;
                  seekTo(action.targetMs);
                }
                return;
              }
            }

            if (sourceEndMs != null && currentMs >= sourceEndMs) {
              setIsPlaying(false);
              if (sourceStartMs != null) {
                seekTo(sourceStartMs);
              }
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
      iframeError,
      isPlaying,
      isReady,
      loopRange,
      offline,
      seekTo,
      sourceEndMs,
      sourceStartMs,
    ]);

    const activeError = useMemo<MediaErrorInfo | null>(() => {
      if (offline) {
        return { code: 'network', message: t('media.youtubeOffline') };
      }
      return iframeError;
    }, [iframeError, offline, t]);

    const controller = useMemo<PlaybackController>(
      () => ({
        isPlaying,
        isLoading: !isReady && !activeError,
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
        getPositionMs,
        subscribePosition,
      }),
      [
        activeError,
        clearLoopRange,
        durationMs,
        getPositionMs,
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
      }),
      [sourceEndMs, sourceStartMs],
    );

    const handleReady = useCallback(() => {
      setIsReady(true);
      setIframeError(null);
      if (sourceStartMs != null && sourceStartMs > 0) {
        iframeRef.current?.seekTo(sourceStartMs / 1000, true);
      }
      void iframeRef.current
        ?.getDuration()
        .then((seconds) => {
          if (Number.isFinite(seconds) && seconds > 0) {
            const totalMs = Math.round(seconds * 1000);
            durationMsRef.current = totalMs;
            setDurationMs(totalMs);
          }
        })
        .catch(() => undefined);
    }, [sourceStartMs]);

    const handleStateChange = useCallback(
      (state: PLAYER_STATES) => {
        if (state === PLAYER_STATES.PLAYING) {
          setIsPlaying(true);
        } else if (state === PLAYER_STATES.PAUSED || state === PLAYER_STATES.ENDED) {
          setIsPlaying(false);
          if (state === PLAYER_STATES.ENDED && loopRange) {
            seekTo(loopRange.startMs);
            setIsPlaying(true);
          }
        }
      },
      [loopRange, seekTo],
    );

    const handlePlayerError = useCallback(
      (errorCode: string) => {
        const nextError: MediaErrorInfo = {
          code: 'youtube',
          message: errorCode,
        };
        setIsPlaying(false);
        setIframeError(nextError);
        onError?.(nextError);
      },
      [onError],
    );

    const handleRetry = useCallback(() => {
      setIframeError(null);
      setIsReady(false);
      setReloadKey((k) => k + 1);
    }, []);

    return (
      <View className={cn(fullBleed ? 'w-full gap-0' : 'gap-3', className)}>
        {activeError ? (
          <Card
            className={cn(
              'items-center justify-center gap-3 px-4 py-6',
              fullBleed ? 'rounded-none border-x-0 border-t-0' : undefined,
            )}
            style={{ minHeight: height }}
          >
            <Icon
              icon={offline ? WifiOff : AlertCircle}
              size={28}
              tone={offline ? 'warning' : 'destructive'}
            />
            <Text className="text-center text-sm text-muted-foreground">
              {offline ? t('media.youtubeOffline') : t('media.youtubeError')}
            </Text>
            {offline ? null : (
              <Button size="sm" variant="outline" onPress={handleRetry}>
                {t('common:actions.retry')}
              </Button>
            )}
            {topOverlay ? (
              <View pointerEvents="box-none" className="absolute inset-x-0 top-0 z-20">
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
              onError={handlePlayerError}
            />
            {topOverlay ? (
              <View pointerEvents="box-none" className="absolute inset-x-0 top-0 z-20">
                {topOverlay}
              </View>
            ) : null}
            {subtitleOverlay?.text ? (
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
