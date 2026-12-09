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

export const SENTENCE_LEAD_PAD_MS = 15;
export const SENTENCE_TAIL_PAD_MS = 25;
export const KARAOKE_LOOKAHEAD_MS = 60;
export const MAX_WORD_GAP_BRIDGE_MS = 350;
export const WORD_NEXT_ANTICIPATE_MS = 40;
export const SENTENCE_HOLD_MS = 300;

export function lessonSentenceRange(sentence: Pick<LessonSentence, 'audioStartMs' | 'audioEndMs'>) {
  const { audioStartMs: startMs, audioEndMs: endMs } = sentence;
  return startMs == null || endMs == null || startMs < 0 || endMs <= startMs ? null : { startMs, endMs };
}

export function lessonSentencePlayRange(
  sentence: Pick<LessonSentence, 'audioStartMs' | 'audioEndMs'> & { words?: readonly Pick<LessonWord, 'startMs' | 'endMs'>[] },
) {
  const words = sentence.words ?? [];
  const timed = words.filter((word) => word.endMs > word.startMs && word.startMs >= 0);
  let base = lessonSentenceRange(sentence);
  if (timed.length > 0) {
    const startMs = timed[0]!.startMs;
    const endMs = timed[timed.length - 1]!.endMs;
    if (endMs > startMs) {
      base = { startMs, endMs };
    }
  }
  if (!base) return null;
  return {
    startMs: Math.max(0, base.startMs - SENTENCE_LEAD_PAD_MS),
    endMs: base.endMs + SENTENCE_TAIL_PAD_MS,
  };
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

export function activeSentenceAtBuffered(
  sentences: LessonSentence[],
  positionMs: number,
): LessonSentence | null {
  for (const sentence of sentences) {
    const range = lessonSentenceRange(sentence);
    if (range && positionMs >= range.startMs && positionMs < range.endMs) {
      return sentence;
    }
  }
  // Match canonical play range (words-derived bounds with -15ms/+25ms padding) when word timestamps precede audioStartMs.
  for (const sentence of sentences) {
    const playRange = lessonSentencePlayRange(sentence);
    if (playRange && positionMs >= playRange.startMs && positionMs < playRange.endMs) {
      return sentence;
    }
  }
  // Bridge brief inter-sentence silences (<= 300ms) unless another sentence already starts.
  for (let i = 0; i < sentences.length; i += 1) {
    const sentence = sentences[i]!;
    const range = lessonSentenceRange(sentence);
    if (!range) continue;
    if (positionMs >= range.endMs && positionMs - range.endMs < SENTENCE_HOLD_MS) {
      const next = sentences[i + 1];
      const nextRange = next ? lessonSentenceRange(next) : null;
      if (!nextRange || positionMs < nextRange.startMs) {
        return sentence;
      }
    }
  }
  return null;
}

export function activeWordAt(words: LessonWord[], positionMs: number): LessonWord | null {
  return words.find((word) => positionMs >= word.startMs && positionMs < word.endMs) ?? null;
}

/**
 * Buffered word lookup for smooth Karaoke highlighting:
 * adds +60ms lookahead lead, bridges brief <=350ms pauses between spoken words,
 * and falls back to proportional sentence progress for untimed transcripts.
 */
export function activeWordAtBuffered(
  sentence: Pick<LessonSentence, 'audioStartMs' | 'audioEndMs' | 'words'>,
  positionMs: number,
  leadMs = KARAOKE_LOOKAHEAD_MS,
): LessonWord | null {
  const { words } = sentence;
  if (words.length === 0) return null;

  const timedWords = words.filter((w) => w.endMs > w.startMs);
  if (timedWords.length === 0) {
    const range = lessonSentenceRange(sentence);
    if (!range || positionMs < range.startMs || positionMs > range.endMs) {
      return null;
    }
    const fraction = (positionMs - range.startMs) / (range.endMs - range.startMs);
    const idx = Math.min(words.length - 1, Math.max(0, Math.floor(fraction * words.length)));
    return words[idx] ?? null;
  }

  const effectiveMs = positionMs + leadMs;
  for (const word of timedWords) {
    if (effectiveMs >= word.startMs && effectiveMs < word.endMs) {
      return word;
    }
  }

  let prev: LessonWord | null = null;
  let next: LessonWord | null = null;
  for (const word of timedWords) {
    if (word.endMs <= effectiveMs) {
      prev = word;
    } else if (word.startMs > effectiveMs) {
      next = word;
      break;
    }
  }

  if (next && next.startMs - effectiveMs <= WORD_NEXT_ANTICIPATE_MS) {
    return next;
  }
  if (prev) {
    const sincePrev = effectiveMs - prev.endMs;
    const gapWidth = next ? next.startMs - prev.endMs : sincePrev;
    if (sincePrev <= MAX_WORD_GAP_BRIDGE_MS && gapWidth <= MAX_WORD_GAP_BRIDGE_MS) {
      return prev;
    }
  }
  return null;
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
