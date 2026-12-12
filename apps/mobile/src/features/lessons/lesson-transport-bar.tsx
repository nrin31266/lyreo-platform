import type { ReactNode } from 'react';
import { memo, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import {
  AlertCircle,
  Info,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import { formatTimeMs, type PlaybackController } from '@/media/types';
import { usePlaybackPosition } from '@/media/use-playback-position';
import { nextLessonSpeedRate } from './use-lesson-sentence-transport';

const CompactAudioScrubRow = memo(function CompactAudioScrubRow({
  controller,
  disabled,
}: {
  controller: PlaybackController;
  disabled: boolean;
}) {
  const colors = useSafeThemeColors();
  const { t } = useTranslation('mobile');
  const [barWidth, setBarWidth] = useState(0);
  const positionMs = usePlaybackPosition(controller, { minDeltaMs: 120 });
  const durationMs = controller.durationMs;
  const ratio = durationMs > 0 ? Math.max(0, Math.min(1, positionMs / durationMs)) : 0;

  return (
    <View className="w-full flex-row items-center gap-2 px-1 pb-1">
      <Text variant="micro" numeric className="w-10 text-right text-[11px] text-muted-foreground">
        {formatTimeMs(positionMs)}
      </Text>
      <Pressable
        accessibilityRole="adjustable"
        accessibilityLabel={t('media.playbackProgress')}
        disabled={disabled || durationMs <= 0}
        onLayout={(event) => {
          const w = Math.round(event.nativeEvent.layout.width);
          if (w > 0 && Math.abs(w - barWidth) >= 2) setBarWidth(w);
        }}
        onPress={(event) => {
          if (disabled || durationMs <= 0 || barWidth <= 0) return;
          const x = Math.max(0, Math.min(barWidth, event.nativeEvent.locationX));
          void controller.seekTo(Math.round((x / barWidth) * durationMs));
        }}
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
      >
        <View
          pointerEvents="none"
          style={{
            width: `${Math.round(ratio * 1000) / 10}%`,
            height: '100%',
            borderRadius: 999,
            backgroundColor: colors.primary,
          }}
        />
      </Pressable>
      <Text variant="micro" numeric className="w-10 text-[11px] text-muted-foreground">
        {formatTimeMs(durationMs)}
      </Text>
    </View>
  );
});

export type LessonTransportBarProps = {
  controller: PlaybackController | null;
  canPrev: boolean;
  canNext: boolean;
  hasRange: boolean;
  isRepeating: boolean;
  onPrev: () => void;
  onNext: () => void;
  onTogglePlay: () => void;
  onReplay?: () => void;
  onToggleLoop: () => void;
  onCycleSpeed?: () => void;
  showProgressStrip?: boolean;
  variant?: 'floating' | 'docked';
  extras?: ReactNode;
  /** Optional compact button placed immediately to the right of the floating pill. */
  floatingAccessoryRight?: ReactNode;
};

/**
 * Unified compact transport bar shared across Watch, Dictation, and Shadowing.
 * Surfaces media errors/loading uniformly and keeps core transport in one clean pill row.
 */
export const LessonTransportBar = memo(function LessonTransportBar({
  controller,
  canPrev,
  canNext,
  hasRange,
  isRepeating,
  onPrev,
  onNext,
  onTogglePlay,
  onReplay,
  onToggleLoop,
  onCycleSpeed,
  showProgressStrip = false,
  variant = 'docked',
  extras,
  floatingAccessoryRight,
}: LessonTransportBarProps) {
  const { t } = useTranslation(['mobile', 'common']);
  const colors = useSafeThemeColors();

  const isLoading = Boolean(controller?.isLoading);
  const isAdPlaying = Boolean(controller?.isAdPlaying);
  const error = controller?.error ?? null;
  const isPlaying = Boolean(controller?.isPlaying);
  const mediaDisabled = !controller || isLoading || isAdPlaying || Boolean(error);
  const currentRate = controller?.playbackRate ?? 1;
  const rateLabel = useMemo(() => `${Number(currentRate.toFixed(2))}x`, [currentRate]);

  const handleSpeed = onCycleSpeed ?? (() => {
    if (!controller) return;
    void controller.setRate(nextLessonSpeedRate(currentRate));
  });

  const errorTextKey = error?.code === 'youtube'
    ? 'media.youtubeError'
    : error?.code === 'forbidden'
      ? 'media.audioForbidden'
      : error?.code === 'unauthorized' || error?.isLockedSession
        ? 'media.audioLocked'
        : error?.code === 'rateLimited'
          ? 'media.audioRateLimited'
          : 'media.audioError';

  const barCard = (
    <View
      className={
        variant === 'floating'
          ? showProgressStrip
            ? 'flex-1 items-center rounded-full border border-border px-2 py-1'
            : 'items-center rounded-full border border-border px-2 py-1'
          : 'w-full rounded-2xl border border-border/70 bg-surface px-2 py-1.5'
      }
      style={variant === 'floating' ? { backgroundColor: colors.surface, elevation: 6 } : undefined}
    >
      {showProgressStrip && controller && !error ? (
        <CompactAudioScrubRow controller={controller} disabled={mediaDisabled} />
      ) : null}

      <View className="flex-row items-center justify-between gap-1">
        <View className="flex-row items-center gap-0.5">
          <IconButton
            accessibilityLabel={t('lessons.watch.prevSentence')}
            variant="ghost"
            size="xs"
            hitSlop={6}
            disabled={!canPrev || mediaDisabled}
            icon={<Icon icon={SkipBack} size={15} />}
            onPress={onPrev}
          />
          <IconButton
            accessibilityLabel={isRepeating ? t('lessons.dictation.stopRepeat') : t('lessons.dictation.repeatSentence')}
            variant={isRepeating ? 'default' : 'ghost'}
            size="xs"
            hitSlop={6}
            disabled={!hasRange || mediaDisabled}
            icon={<Icon icon={Repeat} size={14} tone={isRepeating ? 'primaryForeground' : 'foreground'} />}
            onPress={onToggleLoop}
          />
          {onReplay ? (
            <IconButton
              accessibilityLabel={t('lessons.watch.replaySentence')}
              variant="ghost"
              size="xs"
              hitSlop={6}
              disabled={!hasRange || mediaDisabled}
              icon={<Icon icon={RotateCcw} size={15} />}
              onPress={onReplay}
            />
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? t('media.pause') : t('media.play')}
            accessibilityState={{ disabled: mediaDisabled }}
            disabled={mediaDisabled}
            onPress={onTogglePlay}
            className="mx-0.5 h-9 w-9 items-center justify-center rounded-full bg-primary disabled:opacity-45 active:opacity-85"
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
          <IconButton
            accessibilityLabel={t('lessons.watch.nextSentence')}
            variant="ghost"
            size="xs"
            hitSlop={6}
            disabled={!canNext || mediaDisabled}
            icon={<Icon icon={SkipForward} size={15} />}
            onPress={onNext}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('media.speedRate', { rate: currentRate })}
            disabled={mediaDisabled}
            onPress={handleSpeed}
            hitSlop={6}
            className="min-h-8 min-w-[34px] items-center justify-center rounded-full px-1 active:opacity-75 disabled:opacity-40"
          >
            <Text variant="micro" numeric className="font-bold text-primary">
              {rateLabel}
            </Text>
          </Pressable>
        </View>

        {extras ? (
          <View className="flex-row items-center gap-1">
            {extras}
          </View>
        ) : null}
      </View>
    </View>
  );

  return (
    <View pointerEvents="box-none" className="w-full gap-1.5">
      {isAdPlaying && !error ? (
        <View className="flex-row items-center gap-2 rounded-xl border border-primary/25 bg-primary-subtle px-2.5 py-1.5">
          <Icon icon={Info} size={14} tone="primary" accessible={false} />
          <Text variant="micro" numberOfLines={2} className="flex-1 text-primary-subtle-foreground">
            {t('media.youtubeAdPlaying')}
          </Text>
        </View>
      ) : null}

      {error ? (
        <View className="flex-row items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive-subtle px-2.5 py-1.5">
          <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
            <Icon icon={AlertCircle} size={15} tone="destructive" accessible={false} />
            <Text variant="micro" numberOfLines={2} className="flex-1 text-destructive-subtle-foreground">
              {t(errorTextKey as 'media.audioError')}
            </Text>
          </View>
          {controller?.retry ? (
            <Button
              size="xs"
              variant="outline"
              leftIcon={<Icon icon={RotateCcw} size={12} accessible={false} />}
              onPress={controller.retry}
            >
              {t('common:actions.retry')}
            </Button>
          ) : null}
        </View>
      ) : null}

      {variant === 'floating' ? (
        <View pointerEvents="box-none" className="w-full flex-row items-center justify-center gap-2">
          {barCard}
          {floatingAccessoryRight ?? null}
        </View>
      ) : (
        barCard
      )}
    </View>
  );
});
