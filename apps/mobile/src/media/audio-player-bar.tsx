import {
  AlertCircle,
  Pause,
  Play,
  Repeat,
} from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  PanResponder,
  Platform,
  Pressable,
  View,
} from 'react-native';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import { cn } from '@/lib/utils';
import {
  formatTimeMs,
  type MediaErrorInfo,
  type PlaybackController,
} from './types';
import { usePlaybackPosition } from './use-playback-position';

export type AudioPlayerBarProps = {
  controller: PlaybackController;
  title?: string;
  onRetry?: () => void;
  onToggleAbLoop?: () => void;
  className?: string;
  variant?: 'study' | 'exam';
  compact?: boolean;
  waveformSeed?: string;
  showLoop?: boolean;
};

const BAR_COUNT = 38;
const WAVEFORM_HEIGHT = 24;
const SPEED_CYCLE = [0.75, 1, 1.25, 1.5] as const;

function nextCycleRate(current: number): number {
  const idx = SPEED_CYCLE.findIndex((rate) => Math.abs(rate - current) < 0.05);
  if (idx === -1) return 1;
  return SPEED_CYCLE[(idx + 1) % SPEED_CYCLE.length] ?? 1;
}

function resolveErrorTextKey(error: MediaErrorInfo): string {
  if (error.isLockedSession || error.code === 'unauthorized') {
    return 'media.audioLocked';
  }
  if (error.code === 'forbidden') {
    return 'media.audioForbidden';
  }
  if (error.code === 'rateLimited') {
    return 'media.audioRateLimited';
  }
  return 'media.audioError';
}

function buildWaveformBars(seedText: string, count = BAR_COUNT): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i += 1) {
    hash ^= (i + 1) * 0x9e3779b1;
    hash = Math.imul(hash, 0x85ebca6b);
    const pseudo = ((hash >>> 0) % 1000) / 1000;
    const t = i / Math.max(1, count - 1);
    const envelope = 0.35 + 0.55 * Math.abs(Math.sin(t * Math.PI * 2.3 + (seedText.length % 5)));
    const normalized = Math.max(0.2, Math.min(1, envelope * (0.55 + 0.45 * pseudo)));
    bars.push(normalized);
  }
  return bars;
}

const WaveformStrip = memo(function WaveformStrip({
  bars,
  color,
  opacity = 1,
}: {
  bars: readonly number[];
  color: string;
  opacity?: number;
}) {
  return (
    <View
      pointerEvents="none"
      style={{
        height: WAVEFORM_HEIGHT,
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 2,
      }}
    >
      {bars.map((amp, idx) => {
        const barHeight = Math.max(4, Math.round(amp * WAVEFORM_HEIGHT));
        return (
          <View
            key={idx}
            style={{
              flex: 1,
              height: barHeight,
              borderRadius: 999,
              backgroundColor: color,
              opacity,
            }}
          />
        );
      })}
    </View>
  );
});

const WaveformProgress = memo(function WaveformProgress({
  controller,
  bars,
  disabled,
  interactive,
  accessibilityLabel,
}: {
  controller: PlaybackController;
  bars: readonly number[];
  disabled: boolean;
  interactive: boolean;
  accessibilityLabel: string;
}) {
  const colors = useSafeThemeColors();
  const [waveformWidth, setWaveformWidth] = useState(0);
  const [scrubRatio, setScrubRatio] = useState<number | null>(null);
  const positionMs = usePlaybackPosition(controller, { minDeltaMs: 80 });
  const durationMs = controller.durationMs;
  const playbackRatio = durationMs > 0 ? Math.max(0, Math.min(1, positionMs / durationMs)) : 0;
  const displayRatio = scrubRatio ?? playbackRatio;

  const widthRef = useRef(waveformWidth);
  widthRef.current = waveformWidth;
  const durationRef = useRef(durationMs);
  durationRef.current = durationMs;
  const interactiveRef = useRef(interactive && !disabled);
  interactiveRef.current = interactive && !disabled;
  const seekToRef = useRef(controller.seekTo);
  seekToRef.current = controller.seekTo;

  const ratioFromLocationX = useCallback((locationX: number) => {
    const w = widthRef.current;
    if (w <= 0) return 0;
    return Math.max(0, Math.min(1, locationX / w));
  }, []);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => interactiveRef.current && durationRef.current > 0,
        onMoveShouldSetPanResponder: () => interactiveRef.current && durationRef.current > 0,
        onPanResponderGrant: (event) => {
          setScrubRatio(ratioFromLocationX(event.nativeEvent.locationX));
        },
        onPanResponderMove: (event) => {
          setScrubRatio(ratioFromLocationX(event.nativeEvent.locationX));
        },
        onPanResponderRelease: (event) => {
          const nextRatio = ratioFromLocationX(event.nativeEvent.locationX);
          setScrubRatio(null);
          if (durationRef.current > 0) {
            void seekToRef.current(Math.round(nextRatio * durationRef.current));
          }
        },
        onPanResponderTerminate: () => {
          setScrubRatio(null);
        },
      }),
    [ratioFromLocationX],
  );

  return (
    <View
      accessible={interactive}
      accessibilityRole={interactive ? 'adjustable' : undefined}
      accessibilityLabel={accessibilityLabel}
      className="h-9 min-w-0 flex-1 justify-center rounded-xl border border-border/50 bg-muted/55 px-2.5"
    >
      <View
        className="relative justify-center overflow-hidden"
        style={{ height: WAVEFORM_HEIGHT }}
        onLayout={(event) => {
          const nextW = Math.round(event.nativeEvent.layout.width);
          if (nextW > 0 && Math.abs(nextW - waveformWidth) >= 2) {
            setWaveformWidth(nextW);
          }
        }}
        {...panResponder.panHandlers}
      >
        <WaveformStrip bars={bars} color={colors.border} opacity={0.9} />
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            width: `${Math.round(displayRatio * 1000) / 10}%`,
            overflow: 'hidden',
          }}
        >
          <View style={{ width: waveformWidth > 0 ? waveformWidth : '100%' }}>
            <WaveformStrip bars={bars} color={colors.primary} />
          </View>
        </View>
      </View>
    </View>
  );
});

const TimeReadout = memo(function TimeReadout({
  controller,
  isLoading,
  loadingLabel,
  title,
  inline = false,
}: {
  controller: PlaybackController;
  isLoading: boolean;
  loadingLabel: string;
  title?: string;
  inline?: boolean;
}) {
  const positionMs = usePlaybackPosition(controller, { minDeltaMs: 250 });
  const timeText = isLoading
    ? loadingLabel
    : `${formatTimeMs(positionMs)} / ${formatTimeMs(controller.durationMs)}`;

  return (
    <Text
      variant="micro"
      numeric
      numberOfLines={1}
      className={inline ? 'shrink-0 text-muted-foreground' : 'min-w-0 flex-1 text-muted-foreground'}
    >
      {title ? `${timeText} · ${title}` : timeText}
    </Text>
  );
});

export function AudioPlayerBar({
  controller,
  title,
  onRetry,
  onToggleAbLoop,
  className,
  variant = 'study',
  compact = false,
  waveformSeed,
  showLoop = true,
}: AudioPlayerBarProps) {
  const { t } = useTranslation(['mobile', 'common']);
  const colors = useSafeThemeColors();
  const [pendingLoopStartMs, setPendingLoopStartMs] = useState<number | null>(null);
  const controllerRef = useRef(controller);
  controllerRef.current = controller;

  useEffect(() => {
    setPendingLoopStartMs(null);
  }, [waveformSeed, title]);

  const {
    isPlaying,
    isLoading,
    durationMs,
    playbackRate,
    loopRange,
    error,
    play,
    pause,
    setRate,
    setLoopRange,
    clearLoopRange,
  } = controller;

  const bars = useMemo(
    () => buildWaveformBars(waveformSeed ?? title ?? 'lyreo-audio'),
    [title, waveformSeed],
  );

  const handleLoopPress = useCallback(() => {
    if (onToggleAbLoop) {
      onToggleAbLoop();
      return;
    }

    if (loopRange) {
      clearLoopRange();
      setPendingLoopStartMs(null);
      return;
    }

    const currentPos = controllerRef.current.getPositionMs?.() ?? controllerRef.current.positionMs;
    if (pendingLoopStartMs === null) {
      setPendingLoopStartMs(currentPos);
      return;
    }

    if (currentPos > pendingLoopStartMs) {
      setLoopRange({ startMs: pendingLoopStartMs, endMs: currentPos });
      setPendingLoopStartMs(null);
    } else {
      setPendingLoopStartMs(null);
    }
  }, [clearLoopRange, loopRange, onToggleAbLoop, pendingLoopStartMs, setLoopRange]);

  const loopLabel = loopRange
    ? t('media.loopClear')
    : pendingLoopStartMs !== null
      ? t('media.loopSetB')
      : t('media.loopSetA');

  const handlePlayPause = useCallback(() => {
    if (isPlaying) {
      void pause();
    } else {
      void play();
    }
  }, [isPlaying, pause, play]);

  useEffect(() => {
    if (variant !== 'study' || Platform.OS !== 'web' || typeof window === 'undefined') {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as { tagName?: string; isContentEditable?: boolean } | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      const cur = controllerRef.current;
      const currentPos = cur.getPositionMs?.() ?? cur.positionMs;
      if (event.code === 'Space') {
        event.preventDefault();
        if (cur.isPlaying) void cur.pause();
        else void cur.play();
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault();
        void cur.seekTo(Math.max(0, currentPos - 5000));
      } else if (event.code === 'ArrowRight') {
        event.preventDefault();
        void cur.seekTo(cur.durationMs > 0 ? Math.min(cur.durationMs, currentPos + 5000) : currentPos + 5000);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [variant]);

  const showStudyLoop = variant === 'study' && showLoop && !compact;
  const showFooterRow = variant === 'study' && !compact && (Boolean(title) || showStudyLoop || durationMs > 0);
  const speedText = `${Number.isInteger(playbackRate) ? playbackRate : playbackRate}x`;
  const loopActive = Boolean(loopRange) || pendingLoopStartMs !== null;

  return (
    <Card padding="sm" className={cn('gap-1.5 rounded-2xl', className)}>
      {error ? (
        <View className="flex-row items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive-subtle px-3 py-2">
          <View className="flex-1 flex-row items-center gap-2">
            <Icon icon={AlertCircle} tone="destructive" />
            <Text className="flex-1 text-sm text-destructive-subtle-foreground">
              {t(resolveErrorTextKey(error) as 'media.audioError')}
            </Text>
          </View>
          {onRetry ? (
            <Button size="xs" variant="outline" onPress={onRetry}>{t('common:actions.retry')}</Button>
          ) : null}
        </View>
      ) : null}

      {/* Row 1: Primary compact transport (<= 3 actions) */}
      <View className="flex-row items-center gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? t('media.pause') : t('media.play')}
          accessibilityState={{ disabled: isLoading || Boolean(error) }}
          disabled={isLoading || Boolean(error)}
          onPress={handlePlayPause}
          className="h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary disabled:opacity-50"
        >
          {isLoading ? (
            <ActivityIndicator size="small" color={colors.primaryForeground} />
          ) : (
            <Icon
              icon={isPlaying ? Pause : Play}
              size={17}
              tone="primaryForeground"
              accessible={false}
            />
          )}
        </Pressable>

        <WaveformProgress
          controller={controller}
          bars={bars}
          disabled={isLoading || Boolean(error)}
          interactive={variant === 'study'}
          accessibilityLabel={t('media.playbackProgress')}
        />

        {variant === 'study' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('media.speedRate', { rate: playbackRate })}
            onPress={() => void setRate(nextCycleRate(playbackRate))}
            className="h-9 min-w-[44px] shrink-0 items-center justify-center rounded-full border border-border bg-surface px-2.5"
          >
            <Text variant="caption" numeric numberOfLines={1} className="font-bold text-primary">
              {speedText}
            </Text>
          </Pressable>
        ) : (
          <View className="shrink-0 pl-0.5">
            <TimeReadout
              controller={controller}
              isLoading={isLoading}
              loadingLabel={t('media.loading')}
              inline
            />
          </View>
        )}
      </View>

      {variant === 'exam' && title ? (
        <Text variant="micro" numberOfLines={1} className="px-0.5 font-semibold text-primary">
          {title}
        </Text>
      ) : null}

      {/* Row 2 (optional, max 2 rows total): inline timestamps + title + A-B loop */}
      {showFooterRow ? (
        <View className="flex-row items-center justify-between gap-2 px-0.5">
          <TimeReadout
            controller={controller}
            isLoading={isLoading}
            loadingLabel={t('media.loading')}
            title={title}
          />
          {showStudyLoop ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={loopLabel}
              accessibilityState={{ selected: loopActive }}
              onPress={handleLoopPress}
              hitSlop={6}
              className={cn(
                'min-h-[24px] shrink-0 flex-row items-center gap-1 rounded-full border px-2 py-0.5',
                loopActive
                  ? 'border-primary bg-primary-subtle'
                  : 'border-border/70 bg-muted/60',
              )}
            >
              <Icon
                icon={Repeat}
                size={11}
                tone={loopActive ? 'primary' : 'muted'}
                accessible={false}
              />
              <Text
                variant="micro"
                numberOfLines={1}
                className={cn('text-[11px] font-semibold', loopActive ? 'text-primary' : 'text-muted-foreground')}
              >
                {loopLabel}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
