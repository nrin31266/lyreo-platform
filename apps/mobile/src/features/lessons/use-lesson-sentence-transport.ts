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

function isMediaBusy(ctrl: PlaybackController | null | undefined): boolean {
  return Boolean(!ctrl || ctrl.isLoading || ctrl.isAdPlaying || ctrl.error);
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
  const modeBeforeLoopRef = useRef<LessonTransportMode>(
    mode === 'loopSentence' ? 'pauseAfterSentence' : mode,
  );
  if (mode !== 'loopSentence') {
    modeBeforeLoopRef.current = mode;
  }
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
  const seekGraceUntilRef = useRef(0);
  const targetRangeRef = useRef<{ sentenceId: string; startMs: number; endMs: number } | null>(null);

  const computeBoundedRange = useCallback((sentence: LessonSentence | null, index: number) => {
    const range = canonicalLessonSentenceRange(sentence);
    if (!sentence || !range) return null;
    const nextSentence = sentencesRef.current[index + 1] ?? null;
    const nextRange = nextSentence ? canonicalLessonSentenceRange(nextSentence) : null;
    const stopAtMs = nextRange && nextRange.startMs > range.startMs
      ? Math.max(range.startMs + 80, Math.min(range.endMs, nextRange.startMs - 60))
      : range.endMs;
    return { startMs: range.startMs, endMs: stopAtMs };
  }, []);

  const syncTargetRange = useCallback((sentence: LessonSentence | null, index = clampedIndexRef.current) => {
    const range = computeBoundedRange(sentence, index);
    if (!sentence || !range) {
      targetRangeRef.current = null;
      controllerRef.current?.setStopAtMs?.(null);
      return null;
    }
    targetRangeRef.current = { sentenceId: sentence.id, startMs: range.startMs, endMs: range.endMs };
    controllerRef.current?.setStopAtMs?.(modeRef.current === 'pauseAfterSentence' ? range.endMs : null);
    return range;
  }, [computeBoundedRange]);

  // Reset intent and loop on activity/mode lifecycle transitions.
  useEffect(() => {
    intentIdRef.current += 1;
    intentRef.current = 'idle';
    seekGraceUntilRef.current = 0;
    targetRangeRef.current = null;
    controllerRef.current?.clearLoopRange();
    controllerRef.current?.setStopAtMs?.(null);
  }, [resetKey]);

  // Keep targetRangeRef and native/webview stopAtMs aligned when activeIndex or mode changes.
  useEffect(() => {
    if (mode !== 'pauseAfterSentence') {
      targetRangeRef.current = null;
      controller?.setStopAtMs?.(null);
      return;
    }
    syncTargetRange(currentSentence, clampedIndex);
  }, [clampedIndex, controller, currentSentence, mode, syncTargetRange]);

  // Sync external playback triggers and external pauses (e.g. tapping YouTube iframe controls).
  useEffect(() => {
    if (controller?.isPlaying) {
      seekGraceUntilRef.current = 0;
      if (intentRef.current === 'idle') {
        intentRef.current = 'playing';
        if (modeRef.current === 'pauseAfterSentence' && !targetRangeRef.current && currentSentenceRef.current) {
          syncTargetRange(currentSentenceRef.current, clampedIndexRef.current);
        }
      }
    } else if (
      intentRef.current === 'playing'
      && Date.now() >= seekGraceUntilRef.current
      && modeRef.current !== 'loopSentence'
      && !controller?.isAdPlaying
    ) {
      intentRef.current = 'idle';
      intentIdRef.current += 1;
    }
  }, [controller?.isAdPlaying, controller?.isPlaying, syncTargetRange]);

  // Keep position subscription always attached while controller exists (zero commit-delay overshoot).
  const subscribePosition = controller?.subscribePosition;
  useEffect(() => {
    if (!subscribePosition) return;
    return subscribePosition((posMs) => {
      if (intentRef.current !== 'playing' || modeRef.current !== 'pauseAfterSentence') return;
      const target = targetRangeRef.current;
      if (!target) return;
      const activeCtrl = controllerRef.current;
      if (activeCtrl?.isAdPlaying) return;
      const rate = Math.max(0.5, activeCtrl?.playbackRate ?? 1);
      const leadMs = activeCtrl?.sourceKind === 'youtube' ? Math.round(110 * rate) : 20;
      if (posMs >= target.endMs - leadMs) {
        intentRef.current = 'idle';
        intentIdRef.current += 1;
        seekGraceUntilRef.current = 0;
        activeCtrl?.setStopAtMs?.(null);
        void activeCtrl?.pause();
      }
    });
  }, [controller, subscribePosition]);

  const seekAndPlay = useCallback(
    (seekMs: number, myIntent: number) => {
      const activeCtrl = controllerRef.current;
      if (!activeCtrl) return;
      seekGraceUntilRef.current = Date.now() + 900;
      void Promise.resolve(activeCtrl.seekTo(seekMs))
        .then(() => {
          if (intentIdRef.current !== myIntent || intentRef.current !== 'playing') return;
          return controllerRef.current?.play();
        })
        .catch(() => {
          if (intentIdRef.current === myIntent) {
            seekGraceUntilRef.current = 0;
          }
        });
    },
    [],
  );

  const pause = useCallback(() => {
    intentIdRef.current += 1;
    intentRef.current = 'idle';
    seekGraceUntilRef.current = 0;
    controllerRef.current?.setStopAtMs?.(null);
    void controllerRef.current?.pause();
  }, []);

  const playSentence = useCallback(
    (sentence: LessonSentence, options?: { seekMs?: number; loop?: boolean }) => {
      const activeCtrl = controllerRef.current;
      if (isMediaBusy(activeCtrl) || !activeCtrl) return;
      const sentenceIdx = sentencesRef.current.findIndex((item) => item.id === sentence.id);
      const range = computeBoundedRange(sentence, sentenceIdx >= 0 ? sentenceIdx : clampedIndexRef.current);
      const shouldLoop = options?.loop ?? modeRef.current === 'loopSentence';
      if (shouldLoop && range) {
        activeCtrl.setLoopRange(range);
        activeCtrl.setStopAtMs?.(null);
      } else {
        activeCtrl.clearLoopRange();
        activeCtrl.setStopAtMs?.(modeRef.current === 'pauseAfterSentence' ? (range?.endMs ?? null) : null);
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
    [computeBoundedRange, seekAndPlay],
  );

  const togglePlay = useCallback(() => {
    const activeCtrl = controllerRef.current;
    if (isMediaBusy(activeCtrl) || !activeCtrl) return;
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

    if (modeRef.current === 'continuous') {
      if (activeCtrl.hasEnded && sentencesRef.current.length > 0) {
        const firstSentence = sentencesRef.current[0]!;
        const firstRange = canonicalLessonSentenceRange(firstSentence);
        onSelectIndex?.(0, firstSentence);
        seekAndPlay(firstRange?.startMs ?? firstSentence.audioStartMs ?? 0, myIntent);
        return;
      }
      void activeCtrl.play();
      return;
    }

    if (range) {
      const livePos = activeCtrl.getPositionMs?.() ?? activeCtrl.positionMs;
      const endRestartMargin = activeCtrl.sourceKind === 'youtube'
        ? Math.round(220 * Math.max(0.5, activeCtrl.playbackRate || 1))
        : 80;
      if (livePos < range.startMs - 50 || livePos >= range.endMs - endRestartMargin) {
        seekAndPlay(range.startMs, myIntent);
        return;
      }
    }
    void activeCtrl.play();
  }, [onSelectIndex, pause, seekAndPlay, syncTargetRange]);

  const replayCurrent = useCallback(() => {
    const sentence = currentSentenceRef.current;
    if (!sentence) return;
    playSentence(sentence);
  }, [playSentence]);

  const toggleLoop = useCallback(() => {
    const activeCtrl = controllerRef.current;
    const range = currentRangeRef.current;
    if (!range || isMediaBusy(activeCtrl) || !activeCtrl) return;
    const isCurrentlyLooping = modeRef.current === 'loopSentence'
      || Boolean(activeCtrl.isPlaying && activeCtrl.loopRange && activeCtrl.loopRange.startMs === range.startMs);
    if (isCurrentlyLooping) {
      activeCtrl.clearLoopRange();
      onModeChange(modeBeforeLoopRef.current);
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
      if (autoPlay && !isMediaBusy(controllerRef.current)) {
        playSentence(target);
      } else {
        intentIdRef.current += 1;
        intentRef.current = 'idle';
        seekGraceUntilRef.current = 0;
        syncTargetRange(target, nextIndex);
        if (!isMediaBusy(controllerRef.current)) {
          controllerRef.current?.clearLoopRange();
          void controllerRef.current?.pause();
        }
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

  return useMemo(() => ({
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
  }), [
    clampedIndex,
    currentRange,
    currentRate,
    currentSentence,
    cycleRate,
    isRepeating,
    jumpDelta,
    pause,
    playSentence,
    rateLabel,
    replayCurrent,
    toggleLoop,
    togglePlay,
  ]);
}
