import {
  AlertCircle,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
} from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import {
  formatTimeMs,
  type MediaErrorInfo,
  PLAYBACK_RATE_PRESETS,
  type PlaybackController,
} from './types';

export type AudioPlayerBarProps = {
  controller: PlaybackController;
  title?: string;
  onRetry?: () => void;
  onToggleAbLoop?: () => void;
  className?: string;
};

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

export function AudioPlayerBar({
  controller,
  title,
  onRetry,
  onToggleAbLoop,
  className,
}: AudioPlayerBarProps) {
  const { t } = useTranslation(['mobile', 'common']);
  const [showSpeedPicker, setShowSpeedPicker] = useState(false);
  const [pendingLoopStartMs, setPendingLoopStartMs] = useState<number | null>(null);

  const {
    isPlaying,
    isLoading,
    positionMs,
    durationMs,
    playbackRate,
    loopRange,
    error,
    play,
    pause,
    seekTo,
    setRate,
    setLoopRange,
    clearLoopRange,
  } = controller;

  const progress = durationMs > 0 ? (positionMs / durationMs) * 100 : 0;

  const handleLoopPress = () => {
    if (onToggleAbLoop) {
      onToggleAbLoop();
      return;
    }

    if (loopRange) {
      clearLoopRange();
      setPendingLoopStartMs(null);
      return;
    }

    if (pendingLoopStartMs === null) {
      setPendingLoopStartMs(positionMs);
      return;
    }

    if (positionMs > pendingLoopStartMs) {
      setLoopRange({ startMs: pendingLoopStartMs, endMs: positionMs });
      setPendingLoopStartMs(null);
    } else {
      setPendingLoopStartMs(null);
    }
  };

  const loopLabel = loopRange
    ? t('media.loopClear')
    : pendingLoopStartMs !== null
      ? t('media.loopSetB')
      : t('media.loopSetA');

  const handlePlayPause = () => {
    if (isPlaying) {
      void pause();
    } else {
      void play();
    }
  };

  return (
    <Card padding="sm" className={cn('gap-2.5', className)}>
      {title ? <Text variant="subtitle">{title}</Text> : null}

      {error ? (
        <View className="flex-row items-center justify-between gap-2 rounded-md border border-destructive/30 bg-destructive-subtle px-3 py-2">
          <View className="flex-1 flex-row items-center gap-2">
            <Icon icon={AlertCircle} size={18} tone="destructive" />
            <Text className="flex-1 text-sm text-destructive-subtle-foreground">
              {t(resolveErrorTextKey(error) as 'media.audioError')}
            </Text>
          </View>
          {onRetry ? (
            <Button size="xs" variant="outline" onPress={onRetry}>{t('common:actions.retry')}</Button>
          ) : null}
        </View>
      ) : null}

      <View className="gap-1.5">
        <ProgressBar value={progress} accessibilityLabel={t('media.playbackProgress')} />
        <View className="flex-row items-center justify-between">
          <Text variant="caption" numeric>
            {isLoading ? t('media.loading') : formatTimeMs(positionMs)}
          </Text>
          <Text variant="caption" numeric>{formatTimeMs(durationMs)}</Text>
        </View>
      </View>

      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <View className="flex-row items-center gap-1">
          <IconButton
            accessibilityLabel={t('media.seekBackward')}
            variant="outline"
            size="sm"
            disabled={isLoading || Boolean(error)}
            icon={<Icon icon={RotateCcw} size={18} />}
            onPress={() => {
              void seekTo(Math.max(0, positionMs - 5000));
            }}
          />
          <IconButton
            accessibilityLabel={isPlaying ? t('media.pause') : t('media.play')}
            variant="default"
            disabled={isLoading || Boolean(error)}
            icon={
              <Icon
                icon={isPlaying ? Pause : Play}
                size={20}
                tone="primaryForeground"
              />
            }
            onPress={handlePlayPause}
          />
          <IconButton
            accessibilityLabel={t('media.seekForward')}
            variant="outline"
            size="sm"
            disabled={isLoading || Boolean(error)}
            icon={<Icon icon={RotateCw} size={18} />}
            onPress={() => {
              void seekTo(positionMs + 5000);
            }}
          />
        </View>

        <View className="flex-row items-center gap-2">
          <Chip
            label={t('media.speedRate', { rate: playbackRate })}
            selected={showSpeedPicker}
            onPress={() => setShowSpeedPicker((prev) => !prev)}
          />
          <Chip
            label={loopLabel}
            selected={Boolean(loopRange) || pendingLoopStartMs !== null}
            icon={
              <Icon
                icon={Repeat}
                size={14}
                tone={
                  loopRange || pendingLoopStartMs !== null
                    ? 'primaryForeground'
                    : 'foreground'
                }
              />
            }
            onPress={handleLoopPress}
          />
        </View>
      </View>

      {showSpeedPicker ? (
        <View className="flex-row flex-wrap gap-2 pt-1">
          {PLAYBACK_RATE_PRESETS.map((rate) => (
            <Chip
              key={rate}
              label={t('media.speedRate', { rate })}
              selected={playbackRate === rate}
              onPress={() => {
                void setRate(rate);
                setShowSpeedPicker(false);
              }}
            />
          ))}
        </View>
      ) : null}
    </Card>
  );
}
