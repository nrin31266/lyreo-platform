import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { PlaybackController } from '@/media/types';
import { lessonSentencePlayRange, lessonSentenceRange } from './lesson-logic';
import type { LessonSentence } from './types';

export type LessonTransportMode = 'pauseAfterSentence' | 'continuous' | 'loopSentence';

export const LESSON_SPEED_CYCLE = [0.75, 1, 1.25, 1.5] as const;

export function canonicalLessonSentenceRange(sentence: LessonSentence | undefined | null) {
  if (!sentence) return null;
  return lessonSentencePlayRange(sentence) ?? lessonSentenceRange(sentence);
}

export function nextLessonSpeedRate(current: number): number {
  const idx = LESSON_SPEED_CYCLE.findIndex((rate) => Math.abs(rate - current) < 0.05);
  return idx === -1 ? 1 : (LESSON_SPEED_CYCLE[(idx + 1) % LESSON_SPEED_CYCLE.length] ?? 1);
}

/**
 * Shared serialized sentence transport and auto-pause engine for Watch, Dictation, and Shadowing.
 * Keeps target range & playback intent in synchronous refs so seekTo -> play chains and position
 * subscribers never race behind React commit cycles.
 */
export function useLessonSentenceTransport({
  controller,
  sentences,
  activeIndex,
  mode,
  resetKey,
  onModeChange,
  onSelectIndex,
}: {
  controller: PlaybackController | null;
  sentences: readonly LessonSentence[];
  activeIndex: number;
  mode: LessonTransportMode;
  resetKey?: string;
  onModeChange: (nextMode: LessonTransportMode) => void;
  onSelectIndex?: (nextIndex: number, sentence: LessonSentence) => void;
}) {
  const clampedIndex = sentences.length > 0 ? Math.max(0, Math.min(sentences.length - 1, activeIndex)) : 0;
  const currentSentence = sentences[clampedIndex] ?? null;
  const currentRange = useMemo(() => canonicalLessonSentenceRange(currentSentence), [currentSentence]);

  const controllerRef = useRef(controller);
  controllerRef.current = controller;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const currentRangeRef = useRef(currentRange);
  currentRangeRef.current = currentRange;
  const currentSentenceRef = useRef(currentSentence);
  currentSentenceRef.current = currentSentence;
  const sentencesRef = useRef(sentences);
  sentencesRef.current = sentences;
  const clampedIndexRef = useRef(clampedIndex);
  clampedIndexRef.current = clampedIndex;

  const intentRef = useRef<'idle' | 'playing'>('idle');
  const intentIdRef = useRef(0);
  const pendingSeekIntentRef = useRef<number | null>(null);
  const targetRangeRef = useRef<{ sentenceId: string; startMs: number; endMs: number } | null>(null);

  const syncTargetRange = useCallback((sentence: LessonSentence | null) => {
    const range = canonicalLessonSentenceRange(sentence);
    if (!sentence || !range) {
      targetRangeRef.current = null;
      return null;
    }
    targetRangeRef.current = { sentenceId: sentence.id, startMs: range.startMs, endMs: range.endMs };
    return range;
  }, []);

  // Reset intent and loop on activity/mode lifecycle transitions.
  useEffect(() => {
    intentIdRef.current += 1;
    intentRef.current = 'idle';
    pendingSeekIntentRef.current = null;
    targetRangeRef.current = null;
    controllerRef.current?.clearLoopRange();
  }, [resetKey]);

  // Keep targetRangeRef aligned when activeIndex changes cleanly, without clearing intentional jumps.
  useEffect(() => {
    if (mode !== 'pauseAfterSentence') {
      targetRangeRef.current = null;
      return;
    }
    if (currentSentence && targetRangeRef.current?.sentenceId !== currentSentence.id) {
      syncTargetRange(currentSentence);
    }
  }, [currentSentence, mode, syncTargetRange]);

  // Sync external playback triggers and external pauses (e.g. tapping YouTube iframe controls).
  useEffect(() => {
    if (controller?.isPlaying) {
      pendingSeekIntentRef.current = null;
      if (intentRef.current === 'idle') {
        intentRef.current = 'playing';
        if (modeRef.current === 'pauseAfterSentence' && !targetRangeRef.current && currentSentenceRef.current) {
          syncTargetRange(currentSentenceRef.current);
        }
      }
    } else if (
      intentRef.current === 'playing'
      && pendingSeekIntentRef.current !== intentIdRef.current
      && modeRef.current !== 'loopSentence'
    ) {
      intentRef.current = 'idle';
      intentIdRef.current += 1;
    }
  }, [controller?.isPlaying, syncTargetRange]);

  // Keep position subscription always attached while controller exists (zero commit-delay overshoot).
  const subscribePosition = controller?.subscribePosition;
  useEffect(() => {
    if (!subscribePosition) return;
    return subscribePosition((posMs) => {
      if (intentRef.current !== 'playing' || modeRef.current !== 'pauseAfterSentence') return;
      const target = targetRangeRef.current;
      if (!target) return;
      if (posMs >= target.endMs - 25) {
        intentRef.current = 'idle';
        intentIdRef.current += 1;
        pendingSeekIntentRef.current = null;
        void controllerRef.current?.pause();
      }
    });
  }, [controller, subscribePosition]);

  const seekAndPlay = useCallback(
    (seekMs: number, myIntent: number) => {
      const activeCtrl = controllerRef.current;
      if (!activeCtrl) return;
      pendingSeekIntentRef.current = myIntent;
      void Promise.resolve(activeCtrl.seekTo(seekMs))
        .then(() => {
          if (intentIdRef.current !== myIntent || intentRef.current !== 'playing') return;
          return controllerRef.current?.play();
        })
        .catch(() => undefined)
        .finally(() => {
          if (pendingSeekIntentRef.current === myIntent) {
            pendingSeekIntentRef.current = null;
          }
        });
    },
    [],
  );

  const pause = useCallback(() => {
    intentIdRef.current += 1;
    intentRef.current = 'idle';
    pendingSeekIntentRef.current = null;
    void controllerRef.current?.pause();
  }, []);

  const playSentence = useCallback(
    (sentence: LessonSentence, options?: { seekMs?: number; loop?: boolean }) => {
      const activeCtrl = controllerRef.current;
      if (!activeCtrl) return;
      const range = canonicalLessonSentenceRange(sentence);
      const shouldLoop = options?.loop ?? modeRef.current === 'loopSentence';
      if (shouldLoop && range) {
        activeCtrl.setLoopRange(range);
      } else {
        activeCtrl.clearLoopRange();
      }
      targetRangeRef.current = range ? { sentenceId: sentence.id, ...range } : null;
      intentIdRef.current += 1;
      const myIntent = intentIdRef.current;
      intentRef.current = 'playing';

      const targetSeek = options?.seekMs ?? range?.startMs ?? sentence.audioStartMs;
      if (targetSeek != null) {
        seekAndPlay(targetSeek, myIntent);
      } else {
        void activeCtrl.play();
      }
    },
    [seekAndPlay],
  );

  const togglePlay = useCallback(() => {
    const activeCtrl = controllerRef.current;
    if (!activeCtrl || activeCtrl.isLoading || activeCtrl.error) return;
    if (activeCtrl.isPlaying) {
      pause();
      return;
    }
    const sentence = currentSentenceRef.current;
    const range = syncTargetRange(sentence);
    if (modeRef.current === 'loopSentence' && range) {
      activeCtrl.setLoopRange(range);
    } else {
      activeCtrl.clearLoopRange();
    }

    intentIdRef.current += 1;
    const myIntent = intentIdRef.current;
    intentRef.current = 'playing';

    if (range && modeRef.current !== 'continuous') {
      const livePos = activeCtrl.getPositionMs?.() ?? activeCtrl.positionMs;
      if (livePos < range.startMs - 50 || livePos >= range.endMs - 80) {
        seekAndPlay(range.startMs, myIntent);
        return;
      }
    }
    void activeCtrl.play();
  }, [pause, seekAndPlay, syncTargetRange]);

  const replayCurrent = useCallback(() => {
    const sentence = currentSentenceRef.current;
    if (!sentence) return;
    playSentence(sentence);
  }, [playSentence]);

  const toggleLoop = useCallback(() => {
    const activeCtrl = controllerRef.current;
    const range = currentRangeRef.current;
    if (!activeCtrl || !range || activeCtrl.isLoading || activeCtrl.error) return;
    const isCurrentlyLooping = modeRef.current === 'loopSentence'
      || Boolean(activeCtrl.isPlaying && activeCtrl.loopRange && activeCtrl.loopRange.startMs === range.startMs);
    if (isCurrentlyLooping) {
      activeCtrl.clearLoopRange();
      onModeChange('pauseAfterSentence');
      if (activeCtrl.isPlaying) {
        intentRef.current = 'idle';
        intentIdRef.current += 1;
        void activeCtrl.pause();
      }
      return;
    }
    const sentence = currentSentenceRef.current;
    if (!sentence) return;
    onModeChange('loopSentence');
    playSentence(sentence, { loop: true });
  }, [onModeChange, playSentence]);

  const jumpDelta = useCallback(
    (delta: number, autoPlay = true) => {
      const list = sentencesRef.current;
      const nextIndex = clampedIndexRef.current + delta;
      if (nextIndex < 0 || nextIndex >= list.length) return;
      const target = list[nextIndex];
      if (!target) return;
      onSelectIndex?.(nextIndex, target);
      if (autoPlay) {
        playSentence(target);
      } else {
        intentIdRef.current += 1;
        intentRef.current = 'idle';
        syncTargetRange(target);
        controllerRef.current?.clearLoopRange();
        void controllerRef.current?.pause();
      }
    },
    [onSelectIndex, playSentence, syncTargetRange],
  );

  const cycleRate = useCallback(() => {
    const activeCtrl = controllerRef.current;
    if (!activeCtrl) return;
    void activeCtrl.setRate(nextLessonSpeedRate(activeCtrl.playbackRate));
  }, []);

  const currentRate = controller?.playbackRate ?? 1;
  const rateLabel = `${Number(currentRate.toFixed(2))}x`;
  const isRepeating = Boolean(
    mode === 'loopSentence'
    || (controller?.isPlaying
      && currentRange
      && controller.loopRange
      && controller.loopRange.startMs === currentRange.startMs),
  );

  return {
    clampedIndex,
    currentSentence,
    currentRange,
    isRepeating,
    currentRate,
    rateLabel,
    playSentence,
    pause,
    togglePlay,
    replayCurrent,
    toggleLoop,
    jumpDelta,
    cycleRate,
  };
}
