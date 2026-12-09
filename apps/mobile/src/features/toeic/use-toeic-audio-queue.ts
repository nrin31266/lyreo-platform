import { useIsFocused } from 'expo-router/react-navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from '@/auth/use-session';
import { getMobileEnv } from '@/config/env';
import { assessmentMediaPath } from '@/features/assessment/assessment-api';
import type { AssessmentSessionView } from '@/features/assessment/assessment-types';
import { getCachedAudioUri } from '@/media/audio-cache';
import { useAudioPlayer } from '@/media/use-audio-player';
import type { PlaybackController } from '@/media/types';
import {
  buildToeicListeningQueue,
  resolveQueuePreloadTargets,
  type ToeicQueueTrack,
} from './toeic-audio-queue';
import type { ToeicStep } from './toeic-types';

const INTER_CLIP_PAUSE_MS = 600;

export type UseToeicAudioQueueOptions = {
  session: AssessmentSessionView;
  steps: readonly ToeicStep[];
  enabled: boolean;
  draftReady?: boolean;
  isResumed?: boolean;
  currentStepId?: string | null;
  onAutoNavigateStep?: (stepIndex: number, firstQuestionId: string) => void;
};

export type UseToeicAudioQueueResult = {
  tracks: ToeicQueueTrack[];
  activeIndex: number;
  activeTrack: ToeicQueueTrack | null;
  isDirectionActive: boolean;
  playingStepQuestionNumber: number | null;
  hasStarted: boolean;
  autoFollow: boolean;
  setAutoFollow: (follow: boolean) => void;
  controller: PlaybackController;
  retry: () => void;
  skipCurrentDirection: () => void;
  selectTrackForStep: (stepId: string, options?: { autoPlay?: boolean }) => void;
  startQueuePlayback: () => void;
};

export function useToeicAudioQueue({
  session,
  steps,
  enabled,
  draftReady = true,
  isResumed = false,
  currentStepId = null,
  onAutoNavigateStep,
}: UseToeicAudioQueueOptions): UseToeicAudioQueueResult {
  const auth = useSession();
  const focused = useIsFocused();
  const baseUrl = getMobileEnv().coreApiUrl;

  const tracks = useMemo(
    () => (enabled ? buildToeicListeningQueue(session, steps) : []),
    [enabled, session, steps],
  );

  const [activeIndex, setActiveIndex] = useState(0);
  const [hasStarted, setHasStarted] = useState(false);
  const [autoFollow, setAutoFollow] = useState(true);

  const clampedIndex = tracks.length > 0 ? Math.min(activeIndex, tracks.length - 1) : 0;
  const activeTrack = tracks[clampedIndex] ?? null;

  const activeSourceUri = draftReady && activeTrack
    ? `${baseUrl}${assessmentMediaPath(session.id, activeTrack.assetId)}`
    : null;

  const player = useAudioPlayer({
    sourceUri: activeSourceUri,
    isFocused: focused,
    defaultPlaybackSpeed: 1,
    updateInterval: 250,
    keepAudioSessionActive: true,
    emitPositionState: false,
  });

  const lastFinishedTrackIdRef = useRef<string | null>(null);
  const playedTrackIdRef = useRef<string | null>(null);
  const pendingAutoPlayTrackIdRef = useRef<string | null>(null);
  const trackActivatedAtRef = useRef<number>(Date.now());
  const userPausedRef = useRef(false);
  const resumeSyncedRef = useRef(false);
  const interClipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoFollowRef = useRef(autoFollow);
  autoFollowRef.current = autoFollow;
  const hasStartedRef = useRef(hasStarted);
  hasStartedRef.current = hasStarted;
  const onAutoNavigateRef = useRef(onAutoNavigateStep);
  onAutoNavigateRef.current = onAutoNavigateStep;

  // Synchronize initial queue position on mount:
  // - Resumed active sessions jump directly to the current step (never rewinding to LISTENING_INTRO).
  // - Fresh Full Test launches auto-arm LISTENING_INTRO so Directions begin playing automatically.
  useEffect(() => {
    if (!enabled || !draftReady || !tracks.length || resumeSyncedRef.current) return;
    resumeSyncedRef.current = true;
    if (!isResumed) {
      if (!userPausedRef.current) {
        pendingAutoPlayTrackIdRef.current = tracks[0]!.id;
      }
      return;
    }
    if (currentStepId) {
      const idx = tracks.findIndex((t) => t.kind === 'step' && t.stepId === currentStepId);
      if (idx >= 0) {
        setActiveIndex(idx);
        return;
      }
    }
    // Resumed in Part 5-7 Reading: move queue index past direction holds to the last listening track.
    setActiveIndex(tracks.length - 1);
  }, [currentStepId, draftReady, enabled, isResumed, tracks]);

  // Reset played-track marker whenever activeTrack changes.
  useEffect(() => {
    playedTrackIdRef.current = null;
  }, [activeTrack?.id]);

  // Confirm activeTrack genuinely played for >= 300ms after playback actually started (loaded + playing).
  useEffect(() => {
    if (!activeTrack || !player.localUri || player.isLoading || !player.isPlaying) return;
    if (playedTrackIdRef.current === activeTrack.id) return;
    trackActivatedAtRef.current = Date.now();
    const timer = setTimeout(() => {
      playedTrackIdRef.current = activeTrack.id;
    }, 300);
    return () => clearTimeout(timer);
  }, [activeTrack, player.isLoading, player.isPlaying, player.localUri]);

  const clearInterClipTimer = useCallback(() => {
    if (interClipTimerRef.current !== null) {
      clearTimeout(interClipTimerRef.current);
      interClipTimerRef.current = null;
    }
  }, []);

  // Cancel timers on unmount
  useEffect(() => () => clearInterClipTimer(), [clearInterClipTimer]);

  // Lookahead preload N+1 and N+2 with AbortSignal cancellation
  const preloadTargets = useMemo(
    () => resolveQueuePreloadTargets(tracks, clampedIndex, 2),
    [clampedIndex, tracks],
  );
  const { getValidAccessToken, refreshSession, invalidateSession } = auth;
  useEffect(() => {
    if (!enabled || !draftReady || !focused || !preloadTargets.length) return;
    const controller = new AbortController();
    const adapter = { getValidAccessToken, refreshSession, invalidateSession };
    for (const assetId of preloadTargets) {
      void getCachedAudioUri(
        `${baseUrl}${assessmentMediaPath(session.id, assetId)}`,
        adapter,
        { signal: controller.signal },
      ).catch(() => undefined);
    }
    return () => {
      controller.abort();
    };
  }, [
    baseUrl,
    draftReady,
    enabled,
    focused,
    getValidAccessToken,
    invalidateSession,
    preloadTargets,
    refreshSession,
    session.id,
  ]);

  // Wrapped play/pause that track user pause intent & hasStarted
  const queuePlay = useCallback(
    async (opts?: { fromStart?: boolean }) => {
      userPausedRef.current = false;
      lastFinishedTrackIdRef.current = null;
      hasStartedRef.current = true;
      setHasStarted(true);
      await player.play(opts);
    },
    [player],
  );

  const queuePause = useCallback(() => {
    userPausedRef.current = true;
    pendingAutoPlayTrackIdRef.current = null;
    clearInterClipTimer();
    player.pause();
  }, [clearInterClipTimer, player]);

  // Trigger auto-play once the newly queued track finishes downloading and preparing
  useEffect(() => {
    if (!activeTrack || !focused || !player.localUri || player.isLoading) return;
    if (pendingAutoPlayTrackIdRef.current !== activeTrack.id) return;
    pendingAutoPlayTrackIdRef.current = null;
    if (userPausedRef.current) return;
    hasStartedRef.current = true;
    setHasStarted(true);
    void player.play({ fromStart: true });
  }, [activeTrack, focused, player]);

  // Track completion -> single-fire advance (guards against stale didJustFinish & short-elapsed double-skips)
  useEffect(() => {
    if (!activeTrack || player.isLoading || !player.didJustFinish) return;
    if (playedTrackIdRef.current !== activeTrack.id) return;
    if (lastFinishedTrackIdRef.current === activeTrack.id) return;
    if (Date.now() - trackActivatedAtRef.current < 300) return;

    const nextIndex = clampedIndex + 1;
    const nextTrack = tracks[nextIndex];
    if (!nextTrack) return;

    const advance = () => {
      lastFinishedTrackIdRef.current = activeTrack.id;
      playedTrackIdRef.current = null;
      pendingAutoPlayTrackIdRef.current = userPausedRef.current ? null : nextTrack.id;
      setActiveIndex(nextIndex);
      if (nextTrack.kind === 'step' && (activeTrack.kind === 'direction' || autoFollowRef.current)) {
        const firstQuestionId = nextTrack.questionIds[0];
        if (firstQuestionId) {
          onAutoNavigateRef.current?.(nextTrack.stepIndex, firstQuestionId);
        }
      }
    };

    if (activeTrack.kind === 'direction') {
      advance();
    } else {
      lastFinishedTrackIdRef.current = activeTrack.id;
      clearInterClipTimer();
      interClipTimerRef.current = setTimeout(() => {
        interClipTimerRef.current = null;
        advance();
      }, INTER_CLIP_PAUSE_MS);
    }
  }, [activeTrack, clampedIndex, clearInterClipTimer, player.didJustFinish, player.isLoading, tracks]);

  const skipCurrentDirection = useCallback(() => {
    if (!activeTrack || activeTrack.kind !== 'direction') return;
    clearInterClipTimer();
    lastFinishedTrackIdRef.current = activeTrack.id;
    playedTrackIdRef.current = null;
    try {
      player.pause();
    } catch {
      // Ignore if player isn't loaded yet
    }
    const nextIndex = clampedIndex + 1;
    const nextTrack = tracks[nextIndex];
    if (!nextTrack) return;
    pendingAutoPlayTrackIdRef.current = userPausedRef.current ? null : nextTrack.id;
    setActiveIndex(nextIndex);
    if (nextTrack.kind === 'step') {
      const firstQuestionId = nextTrack.questionIds[0];
      if (firstQuestionId) {
        onAutoNavigateRef.current?.(nextTrack.stepIndex, firstQuestionId);
      }
    }
  }, [activeTrack, clampedIndex, clearInterClipTimer, player, tracks]);

  const selectTrackForStep = useCallback(
    (stepId: string, options?: { autoPlay?: boolean }) => {
      const idx = tracks.findIndex((t) => t.kind === 'step' && t.stepId === stepId);
      if (idx === -1) return;
      clearInterClipTimer();
      lastFinishedTrackIdRef.current = null;
      playedTrackIdRef.current = null;
      if (options?.autoPlay) {
        userPausedRef.current = false;
      }
      const target = tracks[idx]!;
      if (idx === clampedIndex) {
        if (options?.autoPlay) {
          if (!player.localUri || player.isLoading) {
            pendingAutoPlayTrackIdRef.current = target.id;
          } else {
            pendingAutoPlayTrackIdRef.current = null;
            void queuePlay({ fromStart: true });
          }
        }
        return;
      }
      pendingAutoPlayTrackIdRef.current = options?.autoPlay ? target.id : null;
      setActiveIndex(idx);
    },
    [clampedIndex, clearInterClipTimer, player.isLoading, player.localUri, queuePlay, tracks],
  );

  const startQueuePlayback = useCallback(() => {
    if (!activeTrack) return;
    userPausedRef.current = false;
    hasStartedRef.current = true;
    setHasStarted(true);
    if (!player.localUri || player.isLoading) {
      pendingAutoPlayTrackIdRef.current = activeTrack.id;
      return;
    }
    void player.play();
  }, [activeTrack, player]);

  const controller = useMemo<PlaybackController>(
    () => ({
      isPlaying: player.isPlaying,
      isLoading: player.isLoading,
      positionMs: player.positionMs,
      durationMs: player.durationMs,
      playbackRate: player.playbackRate,
      loopRange: player.loopRange,
      error: player.error,
      play: queuePlay,
      pause: queuePause,
      seekTo: player.seekTo,
      setRate: player.setRate,
      setLoopRange: player.setLoopRange,
      clearLoopRange: player.clearLoopRange,
      getPositionMs: player.getPositionMs,
      subscribePosition: player.subscribePosition,
    }),
    [player, queuePause, queuePlay],
  );

  return {
    tracks,
    activeIndex: clampedIndex,
    activeTrack,
    isDirectionActive: activeTrack?.kind === 'direction',
    playingStepQuestionNumber: activeTrack?.kind === 'step' ? activeTrack.firstQuestion : null,
    hasStarted,
    autoFollow,
    setAutoFollow,
    controller,
    retry: player.retry,
    skipCurrentDirection,
    selectTrackForStep,
    startQueuePlayback,
  };
}
