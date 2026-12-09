import { Headphones, SkipForward } from 'lucide-react-native';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import type { ToeicSharedDirection } from '@/features/assessment/assessment-types';
import { AudioPlayerBar } from '@/media/audio-player-bar';
import type { PlaybackController } from '@/media/types';
import { ToeicImageViewer } from './toeic-image-viewer';

export const ToeicDirectionScreen = memo(function ToeicDirectionScreen({
  sessionId,
  direction,
  controller,
  onRetryAudio,
  onSkip,
}: {
  sessionId: string;
  direction: ToeicSharedDirection;
  controller: PlaybackController;
  onRetryAudio?: () => void;
  onSkip: () => void;
}) {
  const { t } = useTranslation('mobile');

  return (
    <ScrollView
      className="min-h-0 flex-1"
      contentContainerClassName="gap-4 pb-6 pt-1"
      showsVerticalScrollIndicator={false}
    >
      <Card padding="md" className="gap-4">
        <View className="flex-row items-center gap-3">
          <View className="h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-subtle">
            <Icon icon={Headphones} size="control" tone="primary" accessible={false} />
          </View>
          <View className="min-w-0 flex-1 gap-0.5">
            <Text variant="subtitle" numberOfLines={2} className="font-bold text-foreground" accessibilityRole="header">
              {direction.titleEn}
            </Text>
            <Text variant="caption" numberOfLines={1} className="text-muted-foreground">
              {direction.titleVi}
            </Text>
          </View>
          <Button
            size="sm"
            shape="pill"
            variant="soft"
            className="shrink-0 px-3"
            accessibilityLabel={t('toeic.skipDirection')}
            rightIcon={<Icon icon={SkipForward} size="inline" tone="primary" />}
            onPress={onSkip}
          >
            <Text numberOfLines={1} className="px-0.5 text-xs font-semibold text-primary">
              {t('toeic.skipShort')}
            </Text>
          </Button>
        </View>

        <AudioPlayerBar
          controller={controller}
          onRetry={onRetryAudio}
          variant="exam"
        />

        <View className="gap-2.5 rounded-xl border border-border/60 bg-muted/45 p-3.5">
          <Text variant="body" className="text-sm leading-5 text-foreground">
            {direction.bodyEn}
          </Text>
          <View className="border-t border-border/50 pt-2">
            <Text variant="caption" className="leading-5 text-muted-foreground">
              {direction.bodyVi}
            </Text>
          </View>
        </View>

        {direction.sampleImageAssetId ? (
          <View className="gap-2.5">
            <Text variant="subtitle" className="text-foreground">
              {t('toeic.sampleQuestionLabel')}
            </Text>
            <ToeicImageViewer
              sessionId={sessionId}
              assetId={direction.sampleImageAssetId}
              previewFit="contain"
              aspectRatio={522 / 362}
              cacheKey={`toeic-dir-sample-${direction.sampleImageAssetId}-v3`}
            />
            {direction.sampleCaptionEn || direction.sampleCaptionVi ? (
              <View className="gap-1 rounded-xl bg-primary-subtle/50 p-3">
                {direction.sampleCaptionEn ? (
                  <Text variant="body" className="font-medium text-foreground">
                    {direction.sampleCaptionEn}
                  </Text>
                ) : null}
                {direction.sampleCaptionVi ? (
                  <Text variant="caption" className="text-muted-foreground">
                    {direction.sampleCaptionVi}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}
      </Card>
    </ScrollView>
  );
});
