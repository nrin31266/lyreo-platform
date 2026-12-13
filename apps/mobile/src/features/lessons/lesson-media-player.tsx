import type { ReactNode } from 'react';
import { useIsFocused } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { getMobileEnv } from '@/config/env';
import {
  AudioPlayerBar,
  type PlaybackController,
  useAudioPlayer,
  YouTubePlayer,
  type YouTubeSubtitleOverlay,
} from '@/media';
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
    sourceKind: 'youtube',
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
    setStopAtMs: controller.setStopAtMs
      ? (stopMs) => controller.setStopAtMs!(stopMs == null ? null : fromLessonPosition(stopMs, sourceStartMs))
      : undefined,
    getPositionMs: controller.getPositionMs
      ? () => toLessonPosition(controller.getPositionMs!(), sourceStartMs)
      : undefined,
    subscribePosition: controller.subscribePosition
      ? (listener) => controller.subscribePosition!((rawMs) => listener(toLessonPosition(rawMs, sourceStartMs)))
      : undefined,
  };
}

function LessonYouTubeMedia({
  lesson,
  defaultPlaybackSpeed,
  isFocused,
  onControllerChange,
  hideBarForYouTube,
  fullBleed,
  videoHeight,
  subtitleOverlay,
  subtitleOverlayNode,
  topOverlay,
}: {
  lesson: LessonDetail;
  defaultPlaybackSpeed: number;
  isFocused: boolean;
  onControllerChange: (controller: PlaybackController) => void;
  hideBarForYouTube?: boolean;
  fullBleed?: boolean;
  videoHeight?: number;
  subtitleOverlay?: YouTubeSubtitleOverlay | null;
  subtitleOverlayNode?: ReactNode;
  topOverlay?: ReactNode;
}) {
  const [youtubeController, setYoutubeController] = useState<PlaybackController | null>(null);
  const onControllerChangeRef = useRef(onControllerChange);
  onControllerChangeRef.current = onControllerChange;
  const rawControllerRef = useRef<PlaybackController | null>(null);
  rawControllerRef.current = youtubeController;

  const sourceStartMs = lesson.sourceStartMs ?? 0;
  const sourceEndMs = lesson.sourceEndMs;
  const expectedDurationMs = useMemo(() => {
    if (sourceEndMs != null) return sourceEndMs;
    const maxSentenceEnd = (lesson.sentences ?? []).reduce(
      (max, item) => (item.audioEndMs != null && item.audioEndMs > max ? item.audioEndMs : max),
      0,
    );
    return maxSentenceEnd > 0 ? maxSentenceEnd : undefined;
  }, [lesson.sentences, sourceEndMs]);
  const sourceStartMsRef = useRef(sourceStartMs);
  sourceStartMsRef.current = sourceStartMs;

  const stableGetPositionMs = useCallback(() => {
    const raw = rawControllerRef.current;
    if (!raw) return 0;
    const rawMs = raw.getPositionMs ? raw.getPositionMs() : raw.positionMs;
    return toLessonPosition(rawMs, sourceStartMsRef.current);
  }, []);

  const stableSubscribePosition = useCallback((listener: (posMs: number) => void) => {
    const raw = rawControllerRef.current;
    if (!raw?.subscribePosition) return () => {};
    return raw.subscribePosition((rawMs) => listener(toLessonPosition(rawMs, sourceStartMsRef.current)));
  }, []);

  const stableSetStopAtMs = useCallback((stopMs: number | null) => {
    const raw = rawControllerRef.current;
    if (!raw?.setStopAtMs) return;
    raw.setStopAtMs(stopMs == null ? null : fromLessonPosition(stopMs, sourceStartMsRef.current));
  }, []);

  const normalizedYouTube = useMemo(
    () => (youtubeController
      ? {
          ...normalizeYouTubeController(youtubeController, sourceStartMs, sourceEndMs),
          setStopAtMs: youtubeController.setStopAtMs ? stableSetStopAtMs : undefined,
          getPositionMs: stableGetPositionMs,
          subscribePosition: stableSubscribePosition,
        }
      : null),
    [sourceEndMs, sourceStartMs, stableGetPositionMs, stableSetStopAtMs, stableSubscribePosition, youtubeController],
  );

  const publishYouTubeController = useCallback((controller: PlaybackController) => {
    setYoutubeController(controller);
  }, []);

  useEffect(() => {
    if (normalizedYouTube) {
      onControllerChangeRef.current(normalizedYouTube);
    }
  }, [normalizedYouTube]);

  return (
    <View className={fullBleed ? 'w-full gap-0' : 'gap-2'}>
      <YouTubePlayer
        videoId={lesson.videoId!}
        height={videoHeight}
        sourceStartMs={lesson.sourceStartMs ?? undefined}
        sourceEndMs={lesson.sourceEndMs ?? undefined}
        expectedDurationMs={expectedDurationMs}
        defaultPlaybackSpeed={defaultPlaybackSpeed}
        isFocused={isFocused}
        onControllerChange={publishYouTubeController}
        showControls={false}
        emitPositionState={false}
        fullBleed={fullBleed}
        subtitleOverlay={subtitleOverlay}
        subtitleOverlayNode={subtitleOverlayNode}
        topOverlay={topOverlay}
      />
      {!hideBarForYouTube && normalizedYouTube ? (
        <AudioPlayerBar
          controller={normalizedYouTube}
          waveformSeed={lesson.id}
        />
      ) : null}
    </View>
  );
}

function LessonAudioMedia({
  lesson,
  defaultPlaybackSpeed,
  isFocused,
  onControllerChange,
  compactBar,
  hideBarForAudio,
}: {
  lesson: LessonDetail;
  defaultPlaybackSpeed: number;
  isFocused: boolean;
  onControllerChange: (controller: PlaybackController) => void;
  compactBar?: boolean;
  hideBarForAudio?: boolean;
}) {
  const onControllerChangeRef = useRef(onControllerChange);
  onControllerChangeRef.current = onControllerChange;

  const audio = useAudioPlayer({
    sourceUri: lesson.audioReady
      ? `${getMobileEnv().coreApiUrl}/api/v1/lessons/${lesson.id}/audio`
      : null,
    cacheKey: `lesson-${lesson.id}-revision-${lesson.revision}`,
    defaultPlaybackSpeed,
    updateInterval: 100,
    isFocused,
    emitPositionState: false,
  });

  const audioController = useMemo<PlaybackController>(() => ({
    sourceKind: 'audio',
    isPlaying: audio.isPlaying,
    isLoading: audio.isLoading,
    hasEnded: audio.hasEnded,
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
    retry: audio.retry,
    getPositionMs: audio.getPositionMs,
    subscribePosition: audio.subscribePosition,
  }), [
    audio.clearLoopRange,
    audio.durationMs,
    audio.error,
    audio.getPositionMs,
    audio.hasEnded,
    audio.isLoading,
    audio.isPlaying,
    audio.loopRange,
    audio.pause,
    audio.play,
    audio.playbackRate,
    audio.positionMs,
    audio.retry,
    audio.seekTo,
    audio.setLoopRange,
    audio.setRate,
    audio.subscribePosition,
  ]);

  useEffect(() => {
    onControllerChangeRef.current(audioController);
  }, [audioController]);

  if (hideBarForAudio) return null;

  return (
    <AudioPlayerBar
      controller={audioController}
      onRetry={audio.retry}
      waveformSeed={lesson.id}
      compact={compactBar}
    />
  );
}

export const LessonMediaPlayer = memo(function LessonMediaPlayer({
  lesson,
  defaultPlaybackSpeed,
  onControllerChange,
  hideBarForYouTube = true,
  hideBarForAudio = false,
  fullBleed = false,
  videoHeight,
  subtitleOverlay,
  subtitleOverlayNode,
  topOverlay,
  compactBar = false,
}: {
  lesson: LessonDetail;
  defaultPlaybackSpeed: number;
  onControllerChange: (controller: PlaybackController) => void;
  hideBarForYouTube?: boolean;
  hideBarForAudio?: boolean;
  fullBleed?: boolean;
  videoHeight?: number;
  subtitleOverlay?: YouTubeSubtitleOverlay | null;
  subtitleOverlayNode?: ReactNode;
  topOverlay?: ReactNode;
  compactBar?: boolean;
}) {
  const isFocused = useIsFocused();
  const isYouTube = lesson.sourceType === 'YOUTUBE' && Boolean(lesson.videoId);

  if (isYouTube && lesson.videoId) {
    return (
      <LessonYouTubeMedia
        lesson={lesson}
        defaultPlaybackSpeed={defaultPlaybackSpeed}
        isFocused={isFocused}
        onControllerChange={onControllerChange}
        hideBarForYouTube={hideBarForYouTube}
        fullBleed={fullBleed}
        videoHeight={videoHeight}
        subtitleOverlay={subtitleOverlay}
        subtitleOverlayNode={subtitleOverlayNode}
        topOverlay={topOverlay}
      />
    );
  }

  return (
    <LessonAudioMedia
      lesson={lesson}
      defaultPlaybackSpeed={defaultPlaybackSpeed}
      onControllerChange={onControllerChange}
      isFocused={isFocused}
      compactBar={compactBar}
      hideBarForAudio={hideBarForAudio}
    />
  );
});
