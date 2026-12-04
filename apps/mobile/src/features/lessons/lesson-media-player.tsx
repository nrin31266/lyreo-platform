import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { getMobileEnv } from '@/config/env';
import { AudioPlayerBar, type PlaybackController, useAudioPlayer, YouTubePlayer } from '@/media';
import type { LessonDetail } from './types';
import { fromLessonPosition, lessonDurationMs, toLessonPosition } from './lesson-logic';

function normalizeYouTubeController(
  controller: PlaybackController,
  sourceStartMs: number,
  sourceEndMs: number | null,
): PlaybackController {
  const durationMs = sourceEndMs == null
    ? Math.max(0, controller.durationMs - sourceStartMs)
    : lessonDurationMs(sourceStartMs, sourceEndMs);
  return {
    ...controller,
    positionMs: toLessonPosition(controller.positionMs, sourceStartMs),
    durationMs,
    loopRange: controller.loopRange
      ? {
          startMs: toLessonPosition(controller.loopRange.startMs, sourceStartMs),
          endMs: toLessonPosition(controller.loopRange.endMs, sourceStartMs),
        }
      : null,
    seekTo: (positionMs) => controller.seekTo(fromLessonPosition(positionMs, sourceStartMs)),
    setLoopRange: (range) => controller.setLoopRange(range
      ? {
          startMs: fromLessonPosition(range.startMs, sourceStartMs),
          endMs: fromLessonPosition(range.endMs, sourceStartMs),
        }
      : null),
  };
}

export function LessonMediaPlayer({
  lesson,
  defaultPlaybackSpeed,
  onControllerChange,
}: {
  lesson: LessonDetail;
  defaultPlaybackSpeed: number;
  onControllerChange: (controller: PlaybackController) => void;
}) {
  const [youtubeController, setYoutubeController] = useState<PlaybackController | null>(null);
  const isFocused = useIsFocused();
  const isYouTube = lesson.sourceType === 'YOUTUBE' && Boolean(lesson.videoId);
  const audio = useAudioPlayer({
    sourceUri: !isYouTube && lesson.audioReady
      ? `${getMobileEnv().coreApiUrl}/api/v1/lessons/${lesson.id}/audio`
      : null,
    cacheKey: `lesson-${lesson.id}-revision-${lesson.revision}`,
    defaultPlaybackSpeed,
    isFocused,
  });
  const audioController = useMemo<PlaybackController>(() => ({
    isPlaying: audio.isPlaying,
    isLoading: audio.isLoading,
    positionMs: audio.positionMs,
    durationMs: audio.durationMs,
    playbackRate: audio.playbackRate,
    loopRange: audio.loopRange,
    error: audio.error,
    play: audio.play,
    pause: audio.pause,
    seekTo: audio.seekTo,
    setRate: audio.setRate,
    setLoopRange: audio.setLoopRange,
    clearLoopRange: audio.clearLoopRange,
  }), [
    audio.clearLoopRange,
    audio.durationMs,
    audio.error,
    audio.isLoading,
    audio.isPlaying,
    audio.loopRange,
    audio.pause,
    audio.play,
    audio.playbackRate,
    audio.positionMs,
    audio.seekTo,
    audio.setLoopRange,
    audio.setRate,
  ]);
  const normalizedYouTube = useMemo(() => youtubeController
    ? normalizeYouTubeController(youtubeController, lesson.sourceStartMs ?? 0, lesson.sourceEndMs)
    : null, [lesson.sourceEndMs, lesson.sourceStartMs, youtubeController]);
  const activeController = isYouTube ? normalizedYouTube : audioController;

  const publishYouTubeController = useCallback((controller: PlaybackController) => {
    setYoutubeController(controller);
  }, []);

  useEffect(() => {
    if (activeController) onControllerChange(activeController);
  }, [activeController, onControllerChange]);

  return (
    <View className="gap-3">
      {isYouTube && lesson.videoId ? (
        <YouTubePlayer
          videoId={lesson.videoId}
          sourceStartMs={lesson.sourceStartMs ?? undefined}
          sourceEndMs={lesson.sourceEndMs ?? undefined}
          defaultPlaybackSpeed={defaultPlaybackSpeed}
          isFocused={isFocused}
          onControllerChange={publishYouTubeController}
          showControls={false}
        />
      ) : null}
      {activeController ? (
        <AudioPlayerBar
          controller={activeController}
          onRetry={isYouTube ? undefined : audio.retry}
        />
      ) : null}
    </View>
  );
}
