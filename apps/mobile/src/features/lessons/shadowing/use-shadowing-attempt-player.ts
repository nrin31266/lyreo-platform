import * as ExpoRouter from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SHADOWING_AUDIO_CACHE_TTL_MS } from '@/media/audio-cache';
import type { MediaErrorInfo } from '@/media/types';
import { useAudioPlayer } from '@/media/use-audio-player';
import { buildShadowingAttemptAudioUrl } from './shadowing-api';
import { wordPlaybackRangeMs } from './shadowing-logic';
import type { ShadowingSpan, ShadowingWord } from './shadowing-types';

const useSafeIsFocused: () => boolean =
  typeof (ExpoRouter as { useIsFocused?: () => boolean }).useIsFocused === 'function'
    ? (ExpoRouter as { useIsFocused: () => boolean }).useIsFocused
    : () => true;

export type ShadowingAttemptPlayerController = {
  isPlaying: boolean;
  isLoading: boolean;
  audioUnavailable: boolean;
  error: MediaErrorInfo | null;
  activeWordIndex: number | null;
  toggleFullPlayback: () => Promise<void>;
  playSpan: (span: ShadowingSpan, durationMs: number) => Promise<void>;
  pause: () => void;
  retry: () => void;
};

export function useShadowingAttemptPlayer({
  attemptId,
  audioAvailable,
  words,
  onBeforePlay,
}: {
  attemptId?: string | null;
  audioAvailable: boolean;
  words: readonly ShadowingWord[];
  onBeforePlay?: () => void;
}): ShadowingAttemptPlayerController {
  const isFocused = useSafeIsFocused();
  const [activeWordIndex, setActiveWordIndex] = useState<number | null>(null);

  const sliceEndMsRef = useRef<number | null>(null);
  const intentIdRef = useRef(0);
  const wordsRef = useRef(words);
  wordsRef.current = words;
  const onBeforePlayRef = useRef(onBeforePlay);
  onBeforePlayRef.current = onBeforePlay;

  const sourceUri = audioAvailable && attemptId ? buildShadowingAttemptAudioUrl(attemptId) : null;
  const player = useAudioPlayer({
    sourceUri,
    cacheKey: attemptId ? `shadowing-attempt-${attemptId}` : undefined,
    ttlMs: SHADOWING_AUDIO_CACHE_TTL_MS,
    updateInterval: 50,
    isFocused,
    emitPositionState: false,
  });

  const playerRef = useRef(player);
  playerRef.current = player;

  useEffect(() => {
    sliceEndMsRef.current = null;
    intentIdRef.current += 1;
    setActiveWordIndex(null);
  }, [attemptId, audioAvailable]);

  useEffect(() => {
    if (!player.isPlaying) {
      setActiveWordIndex(null);
    }
  }, [player.isPlaying]);

  const subscribePosition = player.subscribePosition;
  useEffect(() => {
    if (!subscribePosition) return;
    return subscribePosition((posMs) => {
      const sliceEnd = sliceEndMsRef.current;
      if (sliceEnd !== null && posMs >= sliceEnd - 15) {
        sliceEndMsRef.current = null;
        intentIdRef.current += 1;
        playerRef.current.pause();
        setActiveWordIndex(null);
        return;
      }

      if (!playerRef.current.isPlaying) {
        setActiveWordIndex(null);
        return;
      }
      const list = wordsRef.current;
      const idx = list.findIndex(
        (word) => word.startMs != null && word.endMs != null && word.startMs <= posMs && posMs < word.endMs,
      );
      setActiveWordIndex(idx >= 0 ? idx : null);
    });
  }, [subscribePosition]);

  const audioUnavailable = !audioAvailable || !attemptId || player.error?.code === 'notFound';

  const pause = useCallback(() => {
    sliceEndMsRef.current = null;
    intentIdRef.current += 1;
    playerRef.current.pause();
    setActiveWordIndex(null);
  }, []);

  const toggleFullPlayback = useCallback(async () => {
    const active = playerRef.current;
    if (audioUnavailable || active.isLoading) return;
    if (active.isPlaying) {
      pause();
      return;
    }
    onBeforePlayRef.current?.();
    sliceEndMsRef.current = null;
    const myIntent = ++intentIdRef.current;
    await active.play({ fromStart: active.didJustFinish });
    if (intentIdRef.current !== myIntent) {
      active.pause();
    }
  }, [audioUnavailable, pause]);

  const playSpan = useCallback(
    async (span: ShadowingSpan, durationMs: number) => {
      const active = playerRef.current;
      const range = wordPlaybackRangeMs(span, durationMs);
      if (audioUnavailable || active.isLoading || !range) return;

      onBeforePlayRef.current?.();
      sliceEndMsRef.current = range.endMs;
      const myIntent = ++intentIdRef.current;
      await active.seekTo(range.startMs);
      if (intentIdRef.current !== myIntent) return;
      await active.play();
      if (intentIdRef.current !== myIntent) {
        active.pause();
      }
    },
    [audioUnavailable],
  );

  return useMemo(
    () => ({
      isPlaying: player.isPlaying,
      isLoading: player.isLoading,
      audioUnavailable,
      error: player.error,
      activeWordIndex,
      toggleFullPlayback,
      playSpan,
      pause,
      retry: player.retry,
    }),
    [
      activeWordIndex,
      audioUnavailable,
      pause,
      playSpan,
      player.error,
      player.isLoading,
      player.isPlaying,
      player.retry,
      toggleFullPlayback,
    ],
  );
}
