import type { StandardPracticeQuestion, StandardPracticeSession } from './study-practice-types';

/**
 * Strips all checked or gave-up questions from the PUT /answers payload so the server's
 * locked answers are preserved without triggering 409 STATE_CONFLICT.
 */
export function stripLockedPracticeAnswers(
  questions: ReadonlyArray<Pick<StandardPracticeQuestion, 'id' | 'mode' | 'options' | 'checked' | 'gaveUp'>>,
  draft: Record<string, string>,
  extraLockedIds?: ReadonlySet<string>,
): Record<string, string> {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const clean: Record<string, string> = {};
  for (const [questionId, rawValue] of Object.entries(draft)) {
    const q = byId.get(questionId);
    if (!q) continue;
    if (q.checked || q.gaveUp || extraLockedIds?.has(questionId)) continue;
    if (typeof rawValue !== 'string') continue;
    const trimmed = rawValue.trim();
    if (!trimmed) continue;
    if ((q.mode === 'CHOOSE_MEANING' || q.mode === 'CHOOSE_WORD' || q.mode === 'CONTEXT_CLOZE') && q.options?.length) {
      if (!q.options.some((opt) => opt.key === rawValue)) continue;
      clean[questionId] = rawValue;
    } else {
      clean[questionId] = rawValue.slice(0, 500);
    }
  }
  return clean;
}

/**
 * Joins picked letter indices into the normalized answer string expected by VocabularyAnswerGrader,
 * inserting spaces between words according to wordLengths (e.g. [4, 2] -> "take up").
 */
export function joinScrambledLetters(
  selectedIndices: ReadonlyArray<number>,
  scrambledLetters: ReadonlyArray<string>,
  wordLengths?: ReadonlyArray<number> | null,
): string {
  const letters = selectedIndices
    .map((idx) => scrambledLetters[idx])
    .filter((ch): ch is string => typeof ch === 'string');
  if (!letters.length) return '';
  if (!wordLengths || wordLengths.length <= 1) {
    return letters.join('');
  }
  const chunks: string[] = [];
  let cursor = 0;
  for (const len of wordLengths) {
    if (cursor >= letters.length) break;
    chunks.push(letters.slice(cursor, cursor + len).join(''));
    cursor += len;
  }
  if (cursor < letters.length) {
    chunks.push(letters.slice(cursor).join(''));
  }
  return chunks.join(' ');
}

/**
 * Reconstructs selected tray indices from a saved draft string, supporting duplicate letters.
 */
export function hydrateScrambledIndices(
  savedAnswer: string | undefined,
  scrambledLetters: ReadonlyArray<string>,
): number[] {
  if (!savedAnswer) return [];
  const compact = savedAnswer.replace(/\s+/g, '').toLowerCase();
  const used = new Set<number>();
  const indices: number[] = [];
  for (const ch of compact) {
    const matchIndex = scrambledLetters.findIndex(
      (letter, idx) => !used.has(idx) && letter.toLowerCase() === ch,
    );
    if (matchIndex === -1) break;
    used.add(matchIndex);
    indices.push(matchIndex);
  }
  return indices;
}

/**
 * Reconstructs the full word string for MISSING_LETTERS by filling blankPositions in maskedTerm.
 * Returns empty string if no blank has been filled yet.
 */
export function buildMissingLettersAnswer(
  maskedTerm: string,
  blankPositions: ReadonlyArray<number>,
  slotChars: ReadonlyArray<string>,
): string {
  const hasAnyChar = slotChars.some((ch) => ch.trim().length > 0);
  if (!hasAnyChar) return '';
  const chars = [...maskedTerm];
  for (let i = 0; i < blankPositions.length; i++) {
    const pos = blankPositions[i];
    const ch = slotChars[i];
    if (pos >= 0 && pos < chars.length) {
      chars[pos] = ch && ch.trim().length > 0 ? ch.trim()[0] : '_';
    }
  }
  return chars.join('');
}

/**
 * Extracts per-blank slot characters from a saved MISSING_LETTERS draft string.
 */
export function extractMissingLettersSlots(
  savedAnswer: string | undefined,
  maskedTerm: string,
  blankPositions: ReadonlyArray<number>,
): string[] {
  if (!savedAnswer) return blankPositions.map(() => '');
  const chars = [...savedAnswer];
  return blankPositions.map((pos) => {
    const ch = chars[pos];
    if (!ch || ch === '_' || (maskedTerm[pos] !== '_' && ch === maskedTerm[pos])) {
      return '';
    }
    return ch;
  });
}

export function validateEntrySliceCoverage(
  session: Pick<StandardPracticeSession, 'questions'>,
  requiredEntryIds?: ReadonlyArray<string>,
): boolean {
  if (!requiredEntryIds?.length) return true;
  const covered = new Set(session.questions.map((q) => q.entryId.toLowerCase()));
  return requiredEntryIds.every((id) => covered.has(id.toLowerCase()));
}

export function formatSessionTimeLeft(
  expiresAt: string,
  now = Date.now(),
): { kind: 'hours' | 'minutes' | 'expired'; value: number } {
  const diffMs = Date.parse(expiresAt) - now;
  if (!Number.isFinite(diffMs) || diffMs <= 0) {
    return { kind: 'expired', value: 0 };
  }
  const minutes = Math.max(1, Math.ceil(diffMs / 60000));
  if (minutes >= 60) {
    return { kind: 'hours', value: Math.ceil(diffMs / 3600000) };
  }
  return { kind: 'minutes', value: minutes };
}

export function resolveOptionDisplay(question: StandardPracticeQuestion | undefined, value: string) {
  const text = question?.options?.find((option) => option.key === value)?.text;
  return text ? `${value} · ${text}` : value;
}

export function resolvePracticeMeaning(
  question: StandardPracticeQuestion | undefined,
  feedback: import('./practice-types').PracticeFeedback,
) {
  if (question?.mode === 'CHOOSE_MEANING') {
    return question.options?.find((option) => option.key === feedback.correctAnswer)?.text ?? feedback.meaningVi;
  }
  if (feedback.meaningVi) return feedback.meaningVi;
  if (!question) return undefined;
  if (question.mode === 'CHOOSE_WORD') return question.prompt;
  if (question.mode === 'LETTER_SCRAMBLE' || question.mode === 'MISSING_LETTERS') {
    return question.prompt !== question.secondaryPrompt ? question.prompt : undefined;
  }
  return question.secondaryPrompt;
}

export function practiceCharacterTone(value: string, expected: string) {
  const normalize = (character: string) => character.normalize('NFKC').toLowerCase();
  return normalize(value) === normalize(expected)
    ? 'bg-success-subtle text-success'
    : 'bg-destructive-subtle text-destructive';
}
