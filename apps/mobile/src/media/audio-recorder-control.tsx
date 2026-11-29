import { AlertCircle, Mic, MicOff, Pause, Play, RotateCcw, Square } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import { cn } from '@/lib/utils';
import { METERING_WAVEFORM_BARS } from './recorder-utils';
import { formatTimeMs } from './types';
import type { AudioRecorderController } from './use-audio-recorder';

export type RecordingMode = 'tap' | 'hold';

export type AudioRecorderControlProps = {
  recorder: AudioRecorderController;
  mode?: RecordingMode;
  allowModeToggle?: boolean;
  className?: string;
};

export function AudioRecorderControl({
  recorder,
  mode: initialMode = 'tap',
  allowModeToggle = false,
  className,
}: AudioRecorderControlProps) {
  const { t } = useTranslation(['mobile', 'common']);
  const colors = useSafeThemeColors();
  const [mode, setMode] = useState<RecordingMode>(initialMode);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const {
    isRecording,
    durationMs,
    maxDurationSeconds,
    meteringLevels,
    recordingUri,
    permissionStatus,
    error,
    isPreviewPlaying,
    previewPositionMs,
    previewDurationMs,
    startRecording,
    stopRecording,
    clearRecording,
    togglePreview,
    openSettings,
  } = recorder;

  const displayBars = Array.from({ length: METERING_WAVEFORM_BARS }, (_, index) => {
    const offset = meteringLevels.length - METERING_WAVEFORM_BARS + index;
    return offset >= 0 ? meteringLevels[offset] : 0.12;
  });

  const handleTapPress = () => {
    if (isRecording) {
      void stopRecording();
    } else {
      void startRecording();
    }
  };

  const handlePressIn = () => {
    if (mode === 'hold' && !isRecording) {
      void startRecording();
    }
  };

  const handlePressOut = () => {
    if (mode === 'hold') {
      void stopRecording();
    }
  };

  const actionLabel =
    mode === 'hold'
      ? isRecording
        ? t('media.releaseToStop')
        : t('media.holdToRecord')
      : isRecording
        ? t('media.tapToStop')
        : t('media.tapToRecord');

  const previewProgress =
    previewDurationMs > 0 ? (previewPositionMs / previewDurationMs) * 100 : 0;

  return (
    <Card padding="sm" className={cn('gap-2.5', className)}>
      <View className="flex-row items-center justify-between gap-2">
        <Badge
          label={
            isRecording
              ? t('media.recording')
              : recordingUri
                ? t('media.recorded')
                : t('media.maxDuration', { seconds: maxDurationSeconds })
          }
          tone={isRecording ? 'destructive' : recordingUri ? 'success' : 'default'}
        />
        <Text variant="caption" numeric>
          {formatTimeMs(durationMs)} / {formatTimeMs(maxDurationSeconds * 1000)}
        </Text>
      </View>

      {allowModeToggle ? (
        <View className="flex-row gap-2">
          <Chip
            label={t('media.modeTap')}
            selected={mode === 'tap'}
            disabled={isRecording}
            onPress={() => setMode('tap')}
          />
          <Chip
            label={t('media.modeHold')}
            selected={mode === 'hold'}
            disabled={isRecording}
            onPress={() => setMode('hold')}
          />
        </View>
      ) : null}

      {permissionStatus === 'denied' || error?.code === 'permissionDenied' ? (
        <View className="gap-2 rounded-md border border-warning/40 bg-warning-subtle p-3">
          <View className="flex-row items-center gap-2">
            <Icon icon={MicOff} size={18} tone="warning" />
            <Text className="flex-1 text-sm text-warning-subtle-foreground">
              {t('media.micPermissionDenied')}
            </Text>
          </View>
          <Button size="sm" variant="outline" onPress={() => void openSettings()}>
            {t('media.openSettings')}
          </Button>
        </View>
      ) : null}

      {error && error.code !== 'permissionDenied' ? (
        <View className="flex-row items-center gap-2 rounded-md border border-destructive/30 bg-destructive-subtle px-3 py-2">
          <Icon icon={AlertCircle} size={18} tone="destructive" />
          <Text className="flex-1 text-sm text-destructive-subtle-foreground">
            {error.code === 'recordingTooLarge'
              ? t('media.recordingTooLarge')
              : t('media.recordingError')}
          </Text>
        </View>
      ) : null}

      <View
        className="h-12 flex-row items-center justify-between gap-1 rounded-md bg-muted px-3"
        accessibilityLabel={t('media.recording')}
      >
        {displayBars.map((level, index) => (
          <View
            key={index}
            className={cn(
              'w-1.5 rounded-pill',
              isRecording ? 'bg-primary' : 'bg-border',
            )}
            style={{ height: Math.max(4, Math.round(level * 36)) }}
          />
        ))}
      </View>

      <View className="items-center gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={mode === 'tap' ? handleTapPress : undefined}
          onPressIn={mode === 'hold' ? handlePressIn : undefined}
          onPressOut={mode === 'hold' ? handlePressOut : undefined}
          className={cn(
            'min-h-11 w-full flex-row items-center justify-center gap-2 rounded-xl px-4 py-2 active:opacity-85',
            isRecording ? 'bg-destructive' : 'bg-primary',
          )}
        >
          <Icon
            icon={isRecording ? Square : Mic}
            size={18}
            color={isRecording ? colors.destructiveForeground : colors.primaryForeground}
          />
          <Text
            className={cn(
              'text-sm font-semibold',
              isRecording ? 'text-destructive-foreground' : 'text-primary-foreground',
            )}
          >
            {actionLabel}
          </Text>
        </Pressable>
      </View>

      {recordingUri ? (
        <View className="gap-2 rounded-md border border-border bg-surface-elevated p-3">
          <View className="flex-row items-center gap-3">
            <IconButton
              accessibilityLabel={
                isPreviewPlaying ? t('media.previewPause') : t('media.previewPlay')
              }
              variant="default"
              size="sm"
              icon={
                <Icon
                  icon={isPreviewPlaying ? Pause : Play}
                  size={16}
                  tone="primaryForeground"
                />
              }
              onPress={() => void togglePreview()}
            />
            <View className="flex-1 gap-1">
              <ProgressBar value={previewProgress} accessibilityLabel={t('media.playbackProgress')} />
              <Text variant="caption" numeric>
                {formatTimeMs(previewPositionMs)} / {formatTimeMs(previewDurationMs)}
              </Text>
            </View>
            <IconButton
              accessibilityLabel={t('media.clearRecording')}
              variant="outline"
              size="sm"
              icon={<Icon icon={RotateCcw} size={16} />}
              onPress={clearRecording}
            />
          </View>
        </View>
      ) : null}
    </Card>
  );
}
