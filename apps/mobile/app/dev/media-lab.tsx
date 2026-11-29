import { Redirect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useSession } from '@/auth/use-session';
import { BackButton } from '@/components/navigation/back-button';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Mascot } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { SectionHeader } from '@/components/ui/section-header';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { useToast } from '@/components/ui/toast';
import { getMobileEnv } from '@/config/env';
import { useLearnerPreferences } from '@/features/preferences/use-learner-preferences';
import { AudioPlayerBar } from '@/media/audio-player-bar';
import { AudioRecorderControl } from '@/media/audio-recorder-control';
import { AuthImage } from '@/media/auth-image';
import { useAudioPlayer } from '@/media/use-audio-player';
import { useAudioRecorder } from '@/media/use-audio-recorder';
import { YouTubePlayer } from '@/media/youtube-player';
import { APP_ROUTES } from '@/navigation/routes';
import { radius } from '@/theme';

const SAMPLE_AUDIO: number = require('../../src/media/lab-listening-sample.mp3');
const SAMPLE_YOUTUBE_ID = 'dQw4w9WgXcQ';
const sampleImageStyle = { width: 64, height: 64, borderRadius: radius.md };

export default function MediaLabScreen() {
  const { t } = useTranslation('mobile');
  const { showToast } = useToast();
  const { status } = useSession();
  const { preferences } = useLearnerPreferences(__DEV__ && status === 'authenticated');
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [audioControlsKey, setAudioControlsKey] = useState(0);

  const audioController = useAudioPlayer({ sourceUri: SAMPLE_AUDIO, defaultPlaybackSpeed: preferences.defaultPlaybackSpeed });
  const notifyRecording = useCallback(() => {
    showToast({ tone: 'success', message: t('media.labRecordingDone') });
  }, [showToast, t]);
  const recorder = useAudioRecorder({ maxDurationSeconds: 60, onRecordingComplete: notifyRecording });

  if (!__DEV__) {
    return <Redirect href="/" />;
  }

  const avatarUri = `${getMobileEnv().coreApiUrl}/api/v1/learner/profile/avatar`;

  async function resetAudio() {
    try {
      await audioController.pause();
      await audioController.seekTo(0);
      audioController.clearLoopRange();
      setAudioControlsKey((key) => key + 1);
      showToast({ tone: 'success', message: t('media.labAudioResetDone') });
    } catch {
      showToast({ tone: 'error', message: t('media.audioError') });
    }
  }

  function toggleOffline(next: boolean) {
    setSimulateOffline(next);
    if (next) showToast({ tone: 'warning', message: t('media.labOfflineEnabled') });
  }

  return (
    <Screen>
      <BackButton label={t('settings.back')} fallbackHref={APP_ROUTES.tabs.profile} />
      <View className="gap-1">
        <Text accessibilityRole="header" variant="display">{t('media.labTitle')}</Text>
        <Text variant="caption">{t('media.labSubtitle')}</Text>
      </View>

      <View className="gap-2">
        <View className="flex-row items-center gap-2">
          <Mascot mood="listening" size="sm" />
          <View className="min-w-0 flex-1">
            <SectionHeader title={t('media.labAudioSection')} />
          </View>
        </View>
        <AudioPlayerBar key={audioControlsKey} controller={audioController} onRetry={audioController.retry} />
        <Button
          size="xs"
          variant="outline"
          disabled={audioController.isLoading || Boolean(audioController.error)}
          onPress={() => void resetAudio()}
        >
          {t('media.labAudioReset')}
        </Button>
      </View>

      <View className="gap-2">
        <SectionHeader title={t('media.labYoutubeSection')} />
        <View className="flex-row items-center justify-between gap-2">
          <Text className="flex-1">{t('media.labSimulateOffline')}</Text>
          <Switch value={simulateOffline} onValueChange={toggleOffline} accessibilityLabel={t('media.labSimulateOffline')} />
        </View>
        {simulateOffline ? (
          <View className="flex-row items-center gap-1.5">
            <Mascot mood="network-error" />
            <AlertBanner tone="warning" message={t('media.labOfflineMessage')} className="flex-1" />
          </View>
        ) : null}
        <YouTubePlayer
          videoId={SAMPLE_YOUTUBE_ID}
          sourceStartMs={5000}
          sourceEndMs={35000}
          defaultPlaybackSpeed={preferences.defaultPlaybackSpeed}
          isOffline={simulateOffline || undefined}
          showControls
        />
      </View>

      <View className="gap-2">
        <SectionHeader title={t('media.labImageSection')} />
        <Card padding="sm" className="flex-row items-start justify-between gap-2">
          <View className="min-w-0 flex-1 items-center gap-1.5">
            <AuthImage
              uri={avatarUri}
              initials="LY"
              cacheKey="lab-avatar"
              fallbackVariant="avatar"
              style={sampleImageStyle}
            />
            <Text variant="caption" className="text-center">{t('media.labImageProtected')}</Text>
          </View>

          <View className="min-w-0 flex-1 items-center gap-1.5">
            <AuthImage locked fallbackVariant="cover" compactFallback style={sampleImageStyle} />
            <Text variant="caption" className="text-center">{t('media.labImageLocked')}</Text>
          </View>

          <View className="min-w-0 flex-1 items-center gap-1.5">
            <AuthImage
              uri={null}
              initials="LY"
              fallbackVariant="avatar"
              style={sampleImageStyle}
            />
            <Text variant="caption" className="text-center">{t('media.labImageMissing')}</Text>
          </View>
        </Card>
      </View>

      <View className="gap-2">
        <SectionHeader title={t('media.labRecorderSection')} />
        <AudioRecorderControl recorder={recorder} allowModeToggle />
      </View>
    </Screen>
  );
}
