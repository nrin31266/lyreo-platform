import type { DisplayTiming } from '@/features/preferences/api';
import type { LessonSentence, LessonWord } from './types';

export type DictationSubmission = { sentenceId: string; answer: string; idempotencyKey: string };

export function createDictationSubmission(
  pending: DictationSubmission | null,
  sentenceId: string,
  rawAnswer: string,
  createKey: () => string,
): DictationSubmission {
  const answer = rawAnswer.trim();
  if (pending?.sentenceId === sentenceId && pending.answer === answer) return pending;
  return { sentenceId, answer, idempotencyKey: createKey() };
}

export function lessonSentenceRange(sentence: Pick<LessonSentence, 'audioStartMs' | 'audioEndMs'>) {
  const { audioStartMs: startMs, audioEndMs: endMs } = sentence;
  return startMs == null || endMs == null || startMs < 0 || endMs <= startMs ? null : { startMs, endMs };
}

export function toLessonPosition(absolutePositionMs: number, sourceStartMs = 0): number {
  return Math.max(0, absolutePositionMs - Math.max(0, sourceStartMs));
}

export function fromLessonPosition(lessonPositionMs: number, sourceStartMs = 0): number {
  return Math.max(0, lessonPositionMs) + Math.max(0, sourceStartMs);
}

export function activeSentenceAt(
  sentences: LessonSentence[],
  positionMs: number,
): LessonSentence | null {
  return sentences.find((sentence) => (
    sentence.audioStartMs !== null
    && sentence.audioEndMs !== null
    && positionMs >= sentence.audioStartMs
    && positionMs < sentence.audioEndMs
  )) ?? null;
}

export function activeWordAt(words: LessonWord[], positionMs: number): LessonWord | null {
  return words.find((word) => positionMs >= word.startMs && positionMs < word.endMs) ?? null;
}

export function shouldShowContext(
  timing: DisplayTiming,
  state: { attempted: boolean; tapped: boolean },
): boolean {
  switch (timing) {
    case 'ALWAYS':
      return true;
    case 'AFTER_ATTEMPT':
      return state.attempted;
    case 'TAP_TO_SHOW':
      return state.tapped;
    case 'OFF':
    default:
      return false;
  }
}

export function lessonDurationMs(sourceStartMs?: number | null, sourceEndMs?: number | null): number {
  if (sourceStartMs == null || sourceEndMs == null) return 0;
  return Math.max(0, sourceEndMs - sourceStartMs);
}
