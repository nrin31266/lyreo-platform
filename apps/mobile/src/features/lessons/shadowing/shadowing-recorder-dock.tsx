import {
  AlertCircle,
  AudioLines,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Square,
} from 'lucide-react-native';
import { memo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { ProgressBar } from '@/components/ui/progress-bar';
import { RadioGroup } from '@/components/ui/radio-group';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import { cn } from '@/lib/utils';
import { METERING_WAVEFORM_BARS } from '@/media/recorder-utils';
import { formatTimeMs } from '@/media/types';
import type { AudioRecorderController } from '@/media/use-audio-recorder';

export type ShadowingRecorderDockProps = {
  recorder: AudioRecorderController;
  recordingMode: 'tap' | 'hold';
  isSubmitting: boolean;
  submitHasError: boolean;
  submitDisabled: boolean;
  onSubmit: () => void;
  onReRecord: () => void;
};

/**
 * Bespoke Shadowing Studio dock unifying mic capture, live waveform metering,
 * instant preview playback, and AI submission inside one calm, ergonomic card.
 */
export const ShadowingRecorderDock = memo(function ShadowingRecorderDock({
  recorder,
  recordingMode,
  isSubmitting,
  submitHasError,
  submitDisabled,
  onSubmit,
  onReRecord,
}: ShadowingRecorderDockProps) {
  const { t } = useTranslation(['mobile', 'common']);
  const colors = useSafeThemeColors();
  const [micPickerOpen, setMicPickerOpen] = useState(false);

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
    availableInputs = [],
    selectedInputUid,
    selectInput,
    refreshInputs,
    startRecording,
    stopRecording,
    togglePreview,
    openSettings,
  } = recorder;
  const hasMultipleMics = availableInputs.length >= 2;
  const activeMicUid = selectedInputUid ?? availableInputs[0]?.uid ?? '';

  const displayBars = Array.from({ length: METERING_WAVEFORM_BARS }, (_, index) => {
    const offset = meteringLevels.length - METERING_WAVEFORM_BARS + index;
    return offset >= 0 ? meteringLevels[offset]! : 0.14;
  });

  const actionLabel = recordingMode === 'hold'
    ? (isRecording ? t('media.releaseToStop') : t('media.holdToRecord'))
    : (isRecording ? t('media.tapToStop') : t('media.tapToRecord'));

  const handleTapPress = () => {
    if (isRecording) {
      void stopRecording();
    } else {
      void startRecording();
    }
  };

  const handlePressIn = () => {
    if (recordingMode === 'hold' && !isRecording) {
      void startRecording();
    }
  };

  const handlePressOut = () => {
    // A release can precede permission or recorder preparation. The hook
    // cancels a pending start and safely ignores a release when already idle.
    if (recordingMode === 'hold') {
      void stopRecording();
    }
  };

  const showRecordedStudio = Boolean(recordingUri && !isRecording);
  const previewProgress = previewDurationMs > 0 ? (previewPositionMs / previewDurationMs) * 100 : 0;

  return (
    <Card padding="sm" className="gap-2.5 border-border/70 bg-surface">
      {permissionStatus === 'denied' || error?.code === 'permissionDenied' ? (
        <View className="gap-2 rounded-xl border border-warning/40 bg-warning-subtle p-3">
          <View className="flex-row items-center gap-2">
            <Icon icon={MicOff} tone="warning" />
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
        <View className="flex-row items-center gap-2 rounded-xl border border-destructive/30 bg-destructive-subtle px-3 py-2">
          <Icon icon={AlertCircle} tone="destructive" />
          <Text className="flex-1 text-sm text-destructive-subtle-foreground">
            {error.code === 'recordingTooLarge'
              ? t('media.recordingTooLarge')
              : t('media.recordingError')}
          </Text>
        </View>
      ) : null}

      {showRecordedStudio ? (
        <View className="gap-2.5">
          <View className="flex-row items-center gap-2 rounded-xl border border-border/60 bg-surface-elevated px-2.5 py-2">
            <IconButton
              accessibilityLabel={
                isPreviewPlaying ? t('media.previewPause') : t('media.previewPlay')
              }
              variant="default"
              size="xs"
              hitSlop={6}
              icon={
                <Icon
                  icon={isPreviewPlaying ? Pause : Play}
                  size={15}
                  tone="primaryForeground"
                />
              }
              onPress={() => void togglePreview()}
            />
            <View className="flex-1 gap-1">
              <ProgressBar value={previewProgress} accessibilityLabel={t('media.playbackProgress')} />
            </View>
            <Text variant="micro" numeric className="font-semibold text-muted-foreground">
              {`${formatTimeMs(previewPositionMs)}/${formatTimeMs(previewDurationMs || durationMs)}`}
            </Text>
            <IconButton
              accessibilityLabel={t('lessons.shadowing.reRecord')}
              variant="outline"
              size="xs"
              hitSlop={6}
              disabled={isSubmitting}
              icon={<Icon icon={RotateCcw} size={14} />}
              onPress={onReRecord}
            />
          </View>

          <Button
            className="w-full"
            loading={isSubmitting}
            disabled={submitDisabled}
            leftIcon={<Icon icon={AudioLines} size={16} tone="primaryForeground" />}
            onPress={onSubmit}
          >
            {isSubmitting
              ? t('lessons.shadowing.submitting')
              : submitHasError
                ? t('lessons.shadowing.retrySubmit')
                : t('lessons.shadowing.submitRecording')}
          </Button>
        </View>
      ) : (
        <View className="flex-row items-stretch gap-2.5">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
            onPress={recordingMode === 'tap' ? handleTapPress : undefined}
            onPressIn={recordingMode === 'hold' ? handlePressIn : undefined}
            onPressOut={recordingMode === 'hold' ? handlePressOut : undefined}
            className={cn(
              'min-h-[54px] flex-[4] flex-row items-center justify-center gap-1.5 rounded-xl px-3 active:opacity-85',
              isRecording ? 'bg-destructive' : 'bg-primary',
            )}
          >
            <Icon
              icon={isRecording ? Square : Mic}
              size={18}
              color={isRecording ? colors.destructiveForeground : colors.primaryForeground}
              accessible={false}
            />
            <Text
              variant="caption"
              numberOfLines={1}
              style={{ color: isRecording ? colors.destructiveForeground : colors.primaryForeground }}
              className="font-semibold"
            >
              {isRecording
                ? t('lessons.shadowing.stopShort')
                : recordingMode === 'hold'
                  ? t('lessons.shadowing.holdShort')
                  : t('lessons.shadowing.recordShort')}
            </Text>
          </Pressable>

          <View
            className="min-h-[54px] flex-[6] justify-between rounded-xl border border-border/60 bg-muted/45 px-2.5 py-1.5"
            accessibilityLabel={t('media.recording')}
          >
            <View className="h-6 flex-row items-center justify-between gap-0.5">
              {displayBars.map((level, index) => (
                <View
                  key={index}
                  className={cn(
                    'flex-1 rounded-full',
                    isRecording ? 'bg-destructive' : 'bg-border',
                  )}
                  style={{ height: Math.max(3, Math.round(level * 22)) }}
                />
              ))}
            </View>
            <View className="flex-row items-center justify-between gap-1.5">
              <Text
                variant="micro"
                numberOfLines={1}
                className={cn(
                  'shrink font-medium',
                  isRecording ? 'text-destructive' : 'text-muted-foreground',
                )}
              >
                {isRecording ? t('media.recording') : t('lessons.shadowing.readyToRecord')}
              </Text>
              <Text variant="micro" numeric className="font-semibold text-muted-foreground">
                {`${formatTimeMs(durationMs)} / ${formatTimeMs(maxDurationSeconds * 1000)}`}
              </Text>
            </View>
          </View>
          {hasMultipleMics ? (
            <View className="justify-center">
              <IconButton
                accessibilityLabel={t('lessons.shadowing.micSourceTitle')}
                variant="outline"
                size="sm"
                disabled={isRecording}
                icon={<Icon icon={SlidersHorizontal} size={16} tone="primary" accessible={false} />}
                onPress={() => {
                  refreshInputs?.();
                  setMicPickerOpen(true);
                }}
              />
            </View>
          ) : null}
        </View>
      )}
      {hasMultipleMics ? (
        <Sheet
          open={micPickerOpen}
          onClose={() => setMicPickerOpen(false)}
          title={t('lessons.shadowing.micSourceTitle')}
          closeLabel={t('common:actions.close')}
        >
          <RadioGroup
            value={activeMicUid}
            accessibilityLabel={t('lessons.shadowing.micSourceTitle')}
            options={availableInputs.map((input) => ({
              value: input.uid,
              label: input.name || input.type,
            }))}
            onValueChange={(uid) => {
              selectInput?.(uid);
              setMicPickerOpen(false);
            }}
          />
        </Sheet>
      ) : null}
    </Card>
  );
});
