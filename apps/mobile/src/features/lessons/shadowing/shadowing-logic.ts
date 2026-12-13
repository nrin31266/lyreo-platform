import type { LessonSentence } from '../types';
import type {
  ShadowingAccepted,
  ShadowingAssessmentResult,
  ShadowingJobStatus,
  ShadowingPhoneme,
  ShadowingQuotaSnapshot,
  ShadowingSpan,
  ShadowingWord,
  ShadowingWordError,
} from './shadowing-types';

export const SHADOWING_PASS_SCORE = 70;
export const SHADOWING_AUDIO_RETENTION_MS = 24 * 60 * 60 * 1000;
export const SHADOWING_POLL_DELAYS_MS = [1000, 1500, 2000, 3000] as const;

export type ShadowingSubmission = {
  sentenceId: string;
  revision: number;
  recordingUri: string;
  idempotencyKey: string;
};

export type MarkedReferencePart = {
  text: string;
  wordIndex?: number;
};

export type ShadowingScoreTone = 'success' | 'warning' | 'destructive';

export type ShadowingFeedbackFocusKind =
  | 'passed'
  | 'omission'
  | 'mispronunciation'
  | 'fluency'
  | 'general';

export type ShadowingFeedbackSummary = {
  mispronouncedCount: number;
  omittedCount: number;
  insertedCount: number;
  issueIndices: number[];
  weakestPhoneme: string | null;
  lowestMetric: 'accuracy' | 'fluency' | 'completeness' | null;
  focusKind: ShadowingFeedbackFocusKind;
};

export type ShadowingSessionSummary = {
  completedCount: number;
  totalCount: number;
  averageBestScore: number | null;
  allCompleted: boolean;
  weakestSentenceIndex: number;
};

const REFERENCE_TOKEN_RE = /[\p{L}\p{N}]+(?:['’‘][\p{L}\p{N}]+)*/gu;
const WORD_PAD_LEAD_MS = 15;
const WORD_PAD_TAIL_MS = 25;

export function isTerminalShadowingStatus(status?: ShadowingJobStatus | null): boolean {
  return status === 'SUCCEEDED' || status === 'FAILED' || status === 'CANCELLED';
}

export function nextShadowingPollDelayMs(
  pollCount: number,
  status?: ShadowingJobStatus | null,
): number | false {
  if (isTerminalShadowingStatus(status)) {
    return false;
  }
  const idx = Math.max(0, Math.min(SHADOWING_POLL_DELAYS_MS.length - 1, pollCount));
  return SHADOWING_POLL_DELAYS_MS[idx] ?? SHADOWING_POLL_DELAYS_MS[SHADOWING_POLL_DELAYS_MS.length - 1];
}

export function createShadowingSubmission(
  pending: ShadowingSubmission | null,
  input: { sentenceId: string; revision: number; recordingUri: string },
  createKey: () => string,
): ShadowingSubmission {
  if (
    pending
    && pending.sentenceId === input.sentenceId
    && pending.revision === input.revision
    && pending.recordingUri === input.recordingUri
  ) {
    return pending;
  }
  return {
    sentenceId: input.sentenceId,
    revision: input.revision,
    recordingUri: input.recordingUri,
    idempotencyKey: createKey(),
  };
}

/**
 * Merges quota fields returned from POST .../attempts without letting
 * idempotent replay `null` fields overwrite valid local quota state.
 */
export function mergeShadowingQuota(
  current: ShadowingQuotaSnapshot | null,
  accepted: Pick<ShadowingAccepted, 'quotaLimit' | 'quotaRemaining' | 'quotaResetAt'>,
): ShadowingQuotaSnapshot | null {
  if (!current) {
    if (accepted.quotaLimit == null && accepted.quotaRemaining == null && accepted.quotaResetAt == null) {
      return null;
    }
    return {
      quotaAllowed: accepted.quotaRemaining == null ? true : accepted.quotaRemaining > 0,
      tier: null,
      quotaLimit: accepted.quotaLimit,
      quotaRemaining: accepted.quotaRemaining,
      quotaResetAt: accepted.quotaResetAt,
      lockReason: accepted.quotaRemaining === 0 ? 'QUOTA_EXCEEDED' : null,
    };
  }

  const nextRemaining = accepted.quotaRemaining ?? current.quotaRemaining;
  const nextLimit = accepted.quotaLimit ?? current.quotaLimit;
  const nextResetAt = accepted.quotaResetAt ?? current.quotaResetAt;
  const quotaAllowed = nextRemaining == null ? current.quotaAllowed : nextRemaining > 0;

  return {
    ...current,
    quotaLimit: nextLimit,
    quotaRemaining: nextRemaining,
    quotaResetAt: nextResetAt,
    quotaAllowed,
    lockReason: quotaAllowed ? null : (current.lockReason ?? 'QUOTA_EXCEEDED'),
  };
}

function normalizeTokenKey(value: string): string {
  return value.replace(/[’‘]/g, "'").toLowerCase();
}

/**
 * Aligns assessed word entries back onto the original reference sentence while
 * preserving punctuation, casing, and spacing. Returns null if alignment diverges.
 */
export function buildMarkedReferenceParts(
  referenceText: string,
  words: readonly ShadowingWord[],
): MarkedReferencePart[] | null {
  if (!referenceText || words.length === 0) return null;
  const tokens = [...referenceText.matchAll(REFERENCE_TOKEN_RE)];
  if (tokens.length === 0) return null;

  const parts: MarkedReferencePart[] = [];
  let nextToken = 0;
  let offset = 0;

  for (const [wordIndex, word] of words.entries()) {
    if (word.error === 'INSERTION') {
      if (word.referenceIndex != null) return null;
      parts.push({ text: word.text, wordIndex });
      continue;
    }
    const token = tokens[nextToken];
    const tokenIndex = token?.index;
    if (
      word.referenceIndex !== nextToken
      || !token
      || tokenIndex === undefined
      || normalizeTokenKey(token[0]) !== normalizeTokenKey(word.text)
    ) {
      return null;
    }
    if (offset < tokenIndex) {
      parts.push({ text: referenceText.slice(offset, tokenIndex) });
    }
    parts.push({ text: token[0], wordIndex });
    offset = tokenIndex + token[0].length;
    nextToken += 1;

    const nextOffset = tokens[nextToken]?.index ?? referenceText.length;
    if (offset < nextOffset) {
      parts.push({ text: referenceText.slice(offset, nextOffset) });
    }
    offset = nextOffset;
  }

  if (nextToken !== tokens.length) return null;
  return parts;
}

export function wordPlaybackRangeMs(
  span: ShadowingSpan | null | undefined,
  durationMs: number,
): { startMs: number; endMs: number } | null {
  if (!span) return null;
  const { startMs, endMs } = span;
  if (
    startMs == null
    || endMs == null
    || !Number.isFinite(startMs)
    || !Number.isFinite(endMs)
    || !Number.isFinite(durationMs)
    || durationMs <= 0
    || startMs < 0
    || endMs <= startMs
    || endMs > durationMs
  ) {
    return null;
  }
  return {
    startMs: Math.max(0, startMs - WORD_PAD_LEAD_MS),
    endMs: Math.min(durationMs, endMs + WORD_PAD_TAIL_MS),
  };
}

export function shadowingScoreTone(score: number | null | undefined): ShadowingScoreTone {
  if (typeof score !== 'number' || !Number.isFinite(score)) return 'warning';
  if (score >= 80) return 'success';
  if (score >= 60) return 'warning';
  return 'destructive';
}

export function sortPhonemesByWeakest(
  phonemes: readonly ShadowingPhoneme[],
): ShadowingPhoneme[] {
  return [...phonemes].sort(
    (a, b) => (a.accuracy ?? Number.POSITIVE_INFINITY) - (b.accuracy ?? Number.POSITIVE_INFINITY),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toFiniteNumberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function toWordError(value: unknown): ShadowingWordError {
  if (value === 'OMISSION' || value === 'INSERTION' || value === 'MISPRONUNCIATION') {
    return value;
  }
  return 'NONE';
}

export function parseAttemptResult(raw: unknown): ShadowingAssessmentResult | null {
  if (!isRecord(raw)) return null;
  const outcome = raw.outcome === 'SCORED' || raw.outcome === 'NO_SPEECH' ? raw.outcome : null;
  if (!outcome) return null;

  const scoresRecord = isRecord(raw.scores) ? raw.scores : {};
  const rawWords = Array.isArray(raw.words) ? raw.words : [];
  const words: ShadowingWord[] = rawWords.flatMap((entry) => {
    if (!isRecord(entry) || typeof entry.text !== 'string') return [];
    const rawPhonemes = Array.isArray(entry.phonemes) ? entry.phonemes : [];
    const phonemes: ShadowingPhoneme[] = rawPhonemes.flatMap((phoneme) => {
      if (!isRecord(phoneme) || typeof phoneme.ipa !== 'string') return [];
      return [{
        ipa: phoneme.ipa,
        accuracy: toFiniteNumberOrNull(phoneme.accuracy),
        startMs: toFiniteNumberOrNull(phoneme.startMs),
        endMs: toFiniteNumberOrNull(phoneme.endMs),
      }];
    });
    return [{
      text: entry.text,
      referenceIndex: toFiniteNumberOrNull(entry.referenceIndex),
      error: toWordError(entry.error),
      accuracy: toFiniteNumberOrNull(entry.accuracy),
      startMs: toFiniteNumberOrNull(entry.startMs),
      endMs: toFiniteNumberOrNull(entry.endMs),
      phonemes,
    }];
  });

  return {
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 1,
    outcome,
    language: typeof raw.language === 'string' ? raw.language : undefined,
    durationMs: toFiniteNumberOrNull(raw.durationMs) ?? 0,
    transcript: typeof raw.transcript === 'string' ? raw.transcript : null,
    scores: {
      overall: toFiniteNumberOrNull(scoresRecord.overall),
      accuracy: toFiniteNumberOrNull(scoresRecord.accuracy),
      fluency: toFiniteNumberOrNull(scoresRecord.fluency),
      completeness: toFiniteNumberOrNull(scoresRecord.completeness),
      prosody: toFiniteNumberOrNull(scoresRecord.prosody),
    },
    words,
  };
}

export function isWithinAudioRetentionWindow(
  createdAt: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!createdAt) return false;
  const parsed = Date.parse(createdAt);
  if (!Number.isFinite(parsed)) return false;
  return nowMs - parsed < SHADOWING_AUDIO_RETENTION_MS;
}

export function computeShadowingSessionSummary(
  sentences: readonly Pick<LessonSentence, 'bestScore'>[],
): ShadowingSessionSummary {
  const totalCount = sentences.length;
  if (totalCount === 0) {
    return {
      completedCount: 0,
      totalCount: 0,
      averageBestScore: null,
      allCompleted: false,
      weakestSentenceIndex: 0,
    };
  }

  let completedCount = 0;
  let scoreSum = 0;
  let scoredCount = 0;
  let weakestSentenceIndex = 0;
  let lowestScore = Number.POSITIVE_INFINITY;

  for (let i = 0; i < totalCount; i += 1) {
    const score = sentences[i]?.bestScore;
    const effective = typeof score === 'number' && Number.isFinite(score) ? score : -1;
    if (effective >= SHADOWING_PASS_SCORE) {
      completedCount += 1;
    }
    if (typeof score === 'number' && Number.isFinite(score)) {
      scoreSum += score;
      scoredCount += 1;
    }
    if (effective < lowestScore) {
      lowestScore = effective;
      weakestSentenceIndex = i;
    }
  }

  return {
    completedCount,
    totalCount,
    averageBestScore: scoredCount > 0 ? Math.round(scoreSum / scoredCount) : null,
    allCompleted: completedCount === totalCount,
    weakestSentenceIndex,
  };
}

/**
 * Summarizes assessment errors and scores into concrete coaching focus cues
 * so learners immediately know what went wrong and what to fix first.
 */
export function summarizeShadowingFeedback(
  result: Pick<ShadowingAssessmentResult, 'scores' | 'words'>,
): ShadowingFeedbackSummary {
  const issueIndices: number[] = [];
  let mispronouncedCount = 0;
  let omittedCount = 0;
  let insertedCount = 0;
  let weakestPhoneme: string | null = null;
  let lowestPhonemeAccuracy = 80;

  result.words.forEach((word, index) => {
    if (word.error !== 'NONE') {
      issueIndices.push(index);
    }
    if (word.error === 'MISPRONUNCIATION') mispronouncedCount += 1;
    else if (word.error === 'OMISSION') omittedCount += 1;
    else if (word.error === 'INSERTION') insertedCount += 1;

    if (word.error !== 'OMISSION') {
      for (const phoneme of word.phonemes) {
        if (
          phoneme.ipa
          && phoneme.accuracy != null
          && Number.isFinite(phoneme.accuracy)
          && phoneme.accuracy < lowestPhonemeAccuracy
        ) {
          lowestPhonemeAccuracy = phoneme.accuracy;
          weakestPhoneme = phoneme.ipa;
        }
      }
    }
  });

  const metricCandidates = (['accuracy', 'fluency', 'completeness'] as const)
    .map((key) => ({ key, val: result.scores[key] }))
    .filter((entry): entry is { key: 'accuracy' | 'fluency' | 'completeness'; val: number } =>
      entry.val != null && Number.isFinite(entry.val));
  const lowestMetric = metricCandidates.length > 0
    ? metricCandidates.reduce((low, cur) => (cur.val < low.val ? cur : low)).key
    : null;

  const overall = result.scores.overall;
  const passed = overall != null && Math.round(overall) >= SHADOWING_PASS_SCORE;
  let focusKind: ShadowingFeedbackFocusKind = 'general';
  if (passed && issueIndices.length === 0) {
    focusKind = 'passed';
  } else if (omittedCount > 0 && omittedCount >= mispronouncedCount) {
    focusKind = 'omission';
  } else if (mispronouncedCount > 0) {
    focusKind = 'mispronunciation';
  } else if (lowestMetric === 'fluency' && (result.scores.fluency ?? 100) < 70) {
    focusKind = 'fluency';
  } else if (passed) {
    focusKind = 'passed';
  }

  return {
    mispronouncedCount,
    omittedCount,
    insertedCount,
    issueIndices,
    weakestPhoneme,
    lowestMetric,
    focusKind,
  };
}
