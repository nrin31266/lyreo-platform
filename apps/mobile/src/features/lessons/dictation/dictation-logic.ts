export type WordPoolChipState = {
  word: string;
  used: boolean;
  isNextHint: boolean;
};

export type TextSelection = {
  start: number;
  end: number;
};

const WORD_TOKEN_REGEX = /[\p{L}\p{N}]+(?:['\u2018\u2019][\p{L}\p{N}]+)*/gu;

export function normalizeDictationToken(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .toLowerCase();
}

export function extractNormalizedTokens(text: string): string[] {
  const tokens: string[] = [];
  const normalizedInput = text.normalize('NFKC').replace(/[\u2018\u2019\u02BC]/g, "'");
  const matches = normalizedInput.match(WORD_TOKEN_REGEX) ?? [];
  for (const match of matches) {
    const clean = normalizeDictationToken(match);
    if (clean) tokens.push(clean);
  }
  return tokens;
}

/**
 * Annotates each Word Pool chip with `used` (respecting duplicate word counts)
 * and `isNextHint` when a check reveals the next expected word.
 */
export function annotateWordPool(
  wordPool: readonly string[],
  answer: string,
  nextHintWord?: string | null,
): WordPoolChipState[] {
  const answerCounts = new Map<string, number>();
  for (const token of extractNormalizedTokens(answer)) {
    answerCounts.set(token, (answerCounts.get(token) ?? 0) + 1);
  }
  const normalizedHint = nextHintWord ? normalizeDictationToken(nextHintWord) : '';
  let hintHighlighted = false;

  return wordPool.map((word) => {
    const key = normalizeDictationToken(word);
    const remaining = key ? (answerCounts.get(key) ?? 0) : 0;
    const used = remaining > 0;
    if (used && key) {
      answerCounts.set(key, remaining - 1);
    }
    const isNextHint = !used && Boolean(normalizedHint) && key === normalizedHint && !hintHighlighted;
    if (isNextHint) {
      hintHighlighted = true;
    }
    return { word, used, isNextHint };
  });
}

/**
 * Inserts a word cleanly at the current cursor/selection inside `answer` and returns the new cursor offset.
 */
export function insertWordAtCursor(
  answer: string,
  selection: TextSelection | null | undefined,
  word: string,
  maxLength = 1000,
): { nextAnswer: string; nextCursor: number } {
  const cleanWord = word.trim();
  if (!cleanWord) {
    const end = Math.min(answer.length, maxLength);
    return { nextAnswer: answer, nextCursor: end };
  }
  const start = selection
    ? Math.max(0, Math.min(answer.length, selection.start))
    : answer.length;
  const end = selection
    ? Math.max(start, Math.min(answer.length, selection.end))
    : answer.length;

  const before = answer.slice(0, start);
  const after = answer.slice(end);
  const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
  const needsTrailingSpace = after.length > 0 && !/^\s/.test(after);

  const inserted = `${needsLeadingSpace ? ' ' : ''}${cleanWord}${needsTrailingSpace ? ' ' : ''}`;
  const combined = `${before}${inserted}${after}`.slice(0, maxLength);
  const cursorTarget = Math.min(
    combined.length,
    before.length + (needsLeadingSpace ? 1 : 0) + cleanWord.length + (needsTrailingSpace ? 1 : 0),
  );
  return { nextAnswer: combined, nextCursor: cursorTarget };
}

/**
 * Removes one matching occurrence of `word` (preferring the last match) from `answer`.
 */
export function removeWordOccurrence(
  answer: string,
  word: string,
): { nextAnswer: string; nextCursor: number } {
  const target = normalizeDictationToken(word);
  if (!target) {
    return { nextAnswer: answer, nextCursor: answer.length };
  }
  const regex = new RegExp(WORD_TOKEN_REGEX.source, 'gu');
  const matches: Array<{ index: number; length: number; normalized: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = regex.exec(answer)) !== null) {
    matches.push({
      index: m.index,
      length: m[0].length,
      normalized: normalizeDictationToken(m[0]),
    });
  }
  const toRemove = [...matches].reverse().find((item) => item.normalized === target);
  if (!toRemove) {
    return { nextAnswer: answer, nextCursor: answer.length };
  }
  const before = answer.slice(0, toRemove.index).replace(/\s+$/g, '');
  const after = answer.slice(toRemove.index + toRemove.length).replace(/^\s+/g, '');
  const nextAnswer = before && after ? `${before} ${after}` : `${before}${after}`;
  const nextCursor = Math.min(nextAnswer.length, before.length);
  return { nextAnswer, nextCursor };
}

/**
 * Computes where to place the cursor right after the first incorrect word (DailyDictation style),
 * or at the end when the user has not typed that word yet.
 */
export function computeWrongWordCursorOffset(
  answer: string,
  firstWrongWordIndex: number | null | undefined,
): number {
  if (firstWrongWordIndex == null || firstWrongWordIndex < 0) {
    return answer.length;
  }
  const regex = new RegExp(WORD_TOKEN_REGEX.source, 'gu');
  let idx = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(answer)) !== null) {
    if (idx === firstWrongWordIndex) {
      return m.index + m[0].length;
    }
    idx += 1;
  }
  return answer.length;
}
