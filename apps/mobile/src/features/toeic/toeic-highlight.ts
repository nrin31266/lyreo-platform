export type HighlightSpan = {
  start: number;
  end: number;
};

export type HighlightTapState = {
  spans: HighlightSpan[];
  anchor: number | null;
};

export type PassageTextToken = {
  text: string;
  isWord: boolean;
};

const TOKEN_SPLIT_RE = /(\s+)/;

export function tokenizePassageText(text: string): PassageTextToken[] {
  if (!text) return [];
  const rawParts = text.split(TOKEN_SPLIT_RE);
  const tokens: PassageTextToken[] = [];
  for (const part of rawParts) {
    if (!part) continue;
    tokens.push({
      text: part,
      isWord: /\S/.test(part),
    });
  }
  return tokens;
}

export function mergeSpans(spans: readonly HighlightSpan[]): HighlightSpan[] {
  if (spans.length === 0) return [];
  const sorted = spans
    .map((span) => ({
      start: Math.min(span.start, span.end),
      end: Math.max(span.start, span.end),
    }))
    .sort((a, b) => (a.start - b.start) || (a.end - b.end));

  const merged: HighlightSpan[] = [sorted[0]!];
  for (let i = 1; i < sorted.length; i += 1) {
    const next = sorted[i]!;
    const current = merged[merged.length - 1]!;
    if (next.start <= current.end + 1) {
      current.end = Math.max(current.end, next.end);
    } else {
      merged.push({ ...next });
    }
  }
  return merged;
}

export function isTokenHighlighted(spans: readonly HighlightSpan[] | undefined, index: number): boolean {
  if (!spans || spans.length === 0) return false;
  return spans.some((span) => index >= span.start && index <= span.end);
}

export function addHighlightRange(
  spans: readonly HighlightSpan[],
  start: number,
  end: number,
): HighlightSpan[] {
  const normalized: HighlightSpan = {
    start: Math.min(start, end),
    end: Math.max(start, end),
  };
  return mergeSpans([...spans, normalized]);
}

export function removeHighlightAt(
  spans: readonly HighlightSpan[],
  tokenIndex: number,
): HighlightSpan[] {
  return spans.filter((span) => tokenIndex < span.start || tokenIndex > span.end);
}

function removeSingleToken(
  spans: readonly HighlightSpan[],
  tokenIndex: number,
): HighlightSpan[] {
  const out: HighlightSpan[] = [];
  for (const span of spans) {
    if (tokenIndex < span.start || tokenIndex > span.end) {
      out.push(span);
      continue;
    }
    if (span.start < tokenIndex) {
      out.push({ start: span.start, end: tokenIndex - 1 });
    }
    if (span.end > tokenIndex) {
      out.push({ start: tokenIndex + 1, end: span.end });
    }
  }
  return out;
}

/**
 * Interactive highlighter state transition on word tap:
 * - Tapping a highlighted word (with no active anchor) removes that contiguous highlight span.
 * - First tap on an unhighlighted word adds a 1-word highlight and arms `anchor` so a second
 *   tap sweeps the whole phrase from `anchor` to `tokenIndex`.
 * - Tapping the armed `anchor` word again cancels the single-word highlight and disarms `anchor`.
 */
export function handleHighlightTokenTap(
  state: HighlightTapState,
  tokenIndex: number,
): HighlightTapState {
  if (state.anchor === null) {
    if (isTokenHighlighted(state.spans, tokenIndex)) {
      return {
        spans: removeHighlightAt(state.spans, tokenIndex),
        anchor: null,
      };
    }
    return {
      spans: addHighlightRange(state.spans, tokenIndex, tokenIndex),
      anchor: tokenIndex,
    };
  }

  if (state.anchor === tokenIndex) {
    return {
      spans: removeSingleToken(state.spans, tokenIndex),
      anchor: null,
    };
  }

  return {
    spans: addHighlightRange(state.spans, state.anchor, tokenIndex),
    anchor: null,
  };
}
