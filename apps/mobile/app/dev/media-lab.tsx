import { Redirect } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { AudioPlayerBar } from '@/media/audio-player-bar';
import { AudioRecorderControl } from '@/media/audio-recorder-control';
import { AuthImage } from '@/media/auth-image';
import { useAudioPlayer } from '@/media/use-audio-player';
import { useAudioRecorder } from '@/media/use-audio-recorder';
import { YouTubePlayer } from '@/media/youtube-player';

const SAMPLE_AUDIO_URL = 'https://cdn.lyreo.dev/sample/lesson-01.mp3';
const SAMPLE_COVER_URL = 'https://cdn.lyreo.dev/sample/pack-cover.jpg';
const SAMPLE_YOUTUBE_ID = 'dQw4w9WgXcQ';

export default function MediaLabScreen() {
  const { t } = useTranslation(['mobile', 'common']);
  const [simulateOffline, setSimulateOffline] = useState(false);

  const audioController = useAudioPlayer({
    sourceUri: SAMPLE_AUDIO_URL,
    cacheKey: 'media-lab-sample',
    defaultPlaybackSpeed: 1.0,
  });

  const recorder = useAudioRecorder({
    maxDurationSeconds: 60,
  });

  if (!__DEV__) {
    return <Redirect href="/" />;
  }

  return (
    <Screen>
      <View className="gap-1">
        <Text variant="display">{t('media.labTitle')}</Text>
        <Text variant="caption">{t('media.labSubtitle')}</Text>
      </View>

      <View className="gap-2">
        <Text variant="subtitle">{t('media.labAudioSection')}</Text>
        <AudioPlayerBar
          controller={audioController}
          title="lesson-01.mp3"
          onRetry={audioController.retry}
        />
      </View>

      <View className="gap-2">
        <View className="flex-row items-center justify-between">
          <Text variant="subtitle">{t('media.labYoutubeSection')}</Text>
          <Chip
            label={simulateOffline ? t('common:yes') : t('common:no')}
            selected={simulateOffline}
            onPress={() => setSimulateOffline((prev) => !prev)}
          />
        </View>
        <YouTubePlayer
          videoId={SAMPLE_YOUTUBE_ID}
          sourceStartMs={5000}
          sourceEndMs={35000}
          isOffline={simulateOffline}
          showControls
        />
      </View>

      <View className="gap-2">
        <Text variant="subtitle">{t('media.labImageSection')}</Text>
        <Card className="flex-row items-center justify-between gap-3">
          <View className="items-center gap-1.5">
            <AuthImage
              uri={SAMPLE_COVER_URL}
              etag='"lab-etag-1"'
              cacheKey="lab-cover"
              fallbackVariant="cover"
              className="h-20 w-20"
            />
            <Text variant="caption">{t('media.labImageProtected')}</Text>
          </View>

          <View className="items-center gap-1.5">
            <AuthImage
              uri={SAMPLE_COVER_URL}
              locked
              fallbackVariant="cover"
              className="h-20 w-20"
            />
            <Text variant="caption">{t('media.labImageLocked')}</Text>
          </View>

          <View className="items-center gap-1.5">
            <AuthImage
              uri={null}
              initials="LY"
              fallbackVariant="avatar"
              className="h-20 w-20 rounded-full"
            />
            <Text variant="caption">{t('media.labImageMissing')}</Text>
          </View>
        </Card>
      </View>

      <View className="gap-2">
        <Text variant="subtitle">{t('media.labRecorderSection')}</Text>
        <AudioRecorderControl recorder={recorder} allowModeToggle />
      </View>
    </Screen>
  );
}
