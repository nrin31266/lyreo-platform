import { useIsFocused } from 'expo-router/react-navigation';
import { memo, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '@/auth/use-session';
import { getMobileEnv } from '@/config/env';
import { assessmentMediaPath } from '@/features/assessment/assessment-api';
import type { AssessmentFullAudioCue } from '@/features/assessment/assessment-types';
import { useLearnerPreferences } from '@/features/preferences/use-learner-preferences';
import { getCachedAudioUri } from '@/media/audio-cache';
import { AudioPlayerBar } from '@/media/audio-player-bar';
import { useAudioPlayer } from '@/media/use-audio-player';

export const ToeicAudioBar = memo(function ToeicAudioBar({
  sessionId,
  assetId,
  variant,
  title,
  cues,
  prefetch,
}: {
  sessionId: string;
  assetId: string;
  variant: 'exam' | 'study';
  title?: string;
  cues?: AssessmentFullAudioCue[] | null;
  prefetch?: string[];
}) {
  const { t } = useTranslation('mobile');
  const auth = useSession();
  const focused = useIsFocused();
  const { preferences } = useLearnerPreferences();
  const base = getMobileEnv().coreApiUrl;
  const player = useAudioPlayer({
    sourceUri: base + assessmentMediaPath(sessionId, assetId),
    isFocused: focused,
    defaultPlaybackSpeed: variant === 'exam' ? 1 : preferences.defaultPlaybackSpeed,
  });
  const { getValidAccessToken, refreshSession, invalidateSession } = auth;

  const resolvedTitle = useMemo(() => {
    if (cues?.length && (player.isPlaying || player.positionMs > 0)) {
      const active = cues.find((cue) => player.positionMs >= cue.startMs && player.positionMs < cue.endMs);
      if (active) {
        return active.firstQuestion === active.lastQuestion
          ? t('toeic.fullAudioCueSingle', { part: active.part, number: active.firstQuestion })
          : t('toeic.fullAudioCueRange', { part: active.part, from: active.firstQuestion, to: active.lastQuestion });
      }
    }
    return title;
  }, [cues, player.isPlaying, player.positionMs, t, title]);

  useEffect(() => {
    if (!player.localUri || !focused || !prefetch?.length) return;
    const controller = new AbortController();
    const adapter = { getValidAccessToken, refreshSession, invalidateSession };
    for (const id of prefetch) {
      void getCachedAudioUri(base + assessmentMediaPath(sessionId, id), adapter, {
        signal: controller.signal,
      }).catch(() => undefined);
    }
    return () => {
      controller.abort();
    };
  }, [base, focused, getValidAccessToken, invalidateSession, player.localUri, prefetch, refreshSession, sessionId]);

  return (
    <AudioPlayerBar
      controller={player}
      title={resolvedTitle}
      onRetry={player.retry}
      variant={variant}
      waveformSeed={assetId}
      showLoop={false}
    />
  );
});
