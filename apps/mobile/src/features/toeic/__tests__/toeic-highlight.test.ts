import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addHighlightRange,
  handleHighlightTokenTap,
  isTokenHighlighted,
  mergeSpans,
  removeHighlightAt,
  tokenizePassageText,
} from '../toeic-highlight';

test('tokenizes words and whitespace symmetrically', () => {
  const tokens = tokenizePassageText('Dear Ms. Rivera, please\nconfirm.');
  const words = tokens.filter((t) => t.isWord).map((t) => t.text);
  assert.deepEqual(words, ['Dear', 'Ms.', 'Rivera,', 'please', 'confirm.']);
  assert.equal(tokens.map((t) => t.text).join(''), 'Dear Ms. Rivera, please\nconfirm.');
});

test('highlights a single word, extends to a phrase range, and merges overlaps', () => {
  const first = handleHighlightTokenTap({ spans: [], anchor: null }, 3);
  assert.deepEqual(first, { spans: [{ start: 3, end: 3 }], anchor: 3 });
  assert.equal(isTokenHighlighted(first.spans, 3), true);

  const second = handleHighlightTokenTap(first, 7);
  assert.deepEqual(second, { spans: [{ start: 3, end: 7 }], anchor: null });
  assert.equal(isTokenHighlighted(second.spans, 5), true);
  assert.equal(isTokenHighlighted(second.spans, 8), false);

  assert.deepEqual(mergeSpans([{ start: 1, end: 3 }, { start: 4, end: 6 }, { start: 10, end: 11 }]), [
    { start: 1, end: 6 },
    { start: 10, end: 11 },
  ]);
});

test('removes a highlighted span when tapping inside it and cancels on same-word re-tap', () => {
  const armed = handleHighlightTokenTap({ spans: [], anchor: null }, 2);
  const canceled = handleHighlightTokenTap(armed, 2);
  assert.deepEqual(canceled, { spans: [], anchor: null });

  const withSpans = addHighlightRange([{ start: 1, end: 4 }], 10, 12);
  const removed = handleHighlightTokenTap({ spans: withSpans, anchor: null }, 3);
  assert.deepEqual(removed, { spans: [{ start: 10, end: 12 }], anchor: null });
  assert.deepEqual(removeHighlightAt(removed.spans, 11), []);
});
