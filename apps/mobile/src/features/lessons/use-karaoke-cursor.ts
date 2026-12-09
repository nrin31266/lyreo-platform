import { useEffect, useRef, useState } from 'react';
import type { PlaybackController } from '@/media/types';
import { activeSentenceAtBuffered, activeWordAtBuffered } from './lesson-logic';
import type { LessonSentence } from './types';

export type KaraokeCursor = {
  activeSentenceId: string | null;
  activeWordPosition: number | null;
};

const EMPTY_CURSOR: KaraokeCursor = {
  activeSentenceId: null,
  activeWordPosition: null,
};

function computeCursor(
  sentences: readonly LessonSentence[],
  positionMs: number,
  enabled: boolean,
): KaraokeCursor {
  if (!enabled || sentences.length === 0) return EMPTY_CURSOR;
  const sentence = activeSentenceAtBuffered(sentences as LessonSentence[], positionMs);
  if (!sentence) return EMPTY_CURSOR;
  const word = activeWordAtBuffered(sentence, positionMs);
  return {
    activeSentenceId: sentence.id,
    activeWordPosition: word?.position ?? null,
  };
}

/**
 * Tracks active Karaoke sentence & word via `subscribePosition` and triggers
 * state updates ONLY when the highlighted sentence or word actually changes.
 */
export function useKaraokeCursor(
  sentences: readonly LessonSentence[],
  controller: PlaybackController | null,
  enabled: boolean,
): KaraokeCursor {
  const subscribe = controller?.subscribePosition;
  const getPositionMs = controller?.getPositionMs;
  const fallbackPos = controller?.positionMs ?? 0;
  const fallbackPosRef = useRef(fallbackPos);
  fallbackPosRef.current = fallbackPos;

  const [cursor, setCursor] = useState<KaraokeCursor>(() =>
    computeCursor(sentences, getPositionMs ? getPositionMs() : fallbackPos, enabled),
  );

  useEffect(() => {
    const sync = (posMs: number) => {
      const next = computeCursor(sentences, posMs, enabled);
      setCursor((prev) => (
        prev.activeSentenceId === next.activeSentenceId
        && prev.activeWordPosition === next.activeWordPosition
          ? prev
          : next
      ));
    };

    sync(getPositionMs ? getPositionMs() : fallbackPosRef.current);

    if (!enabled || !subscribe) {
      return undefined;
    }
    return subscribe(sync);
  }, [enabled, getPositionMs, sentences, subscribe]);

  useEffect(() => {
    if (subscribe || !enabled) return;
    const next = computeCursor(sentences, fallbackPos, enabled);
    setCursor((prev) => (
      prev.activeSentenceId === next.activeSentenceId
      && prev.activeWordPosition === next.activeWordPosition
        ? prev
        : next
    ));
  }, [enabled, fallbackPos, sentences, subscribe]);

  return cursor;
}
