import assert from 'node:assert/strict';
import test from 'node:test';
import {
  annotateWordPool,
  computeWrongWordCursorOffset,
  insertWordAtCursor,
  removeWordOccurrence,
} from '../features/lessons/dictation/dictation-logic';

test('annotateWordPool tracks used multiplicities, punctuation, case, and nextHintWord', () => {
  const pool = ['To', 'go', 'to', 'school!'];
  const state1 = annotateWordPool(pool, 'to', 'go');
  assert.deepEqual(
    state1.map((c) => ({ word: c.word, used: c.used, isNextHint: c.isNextHint })),
    [
      { word: 'To', used: true, isNextHint: false },
      { word: 'go', used: false, isNextHint: true },
      { word: 'to', used: false, isNextHint: false },
      { word: 'school!', used: false, isNextHint: false },
    ],
  );

  const state2 = annotateWordPool(pool, 'To school, to', null);
  assert.deepEqual(
    state2.map((c) => c.used),
    [true, false, true, true],
  );
});

test('insertWordAtCursor and removeWordOccurrence keep natural spacing and cursor offsets', () => {
  const ins1 = insertWordAtCursor('We learn', { start: 8, end: 8 }, 'today');
  assert.equal(ins1.nextAnswer, 'We learn today');
  assert.equal(ins1.nextCursor, 'We learn today'.length);

  const insMid = insertWordAtCursor('We today', { start: 3, end: 3 }, 'learn');
  assert.equal(insMid.nextAnswer, 'We learn today');
  assert.equal(insMid.nextCursor, 9);

  const rem = removeWordOccurrence('We learn today', 'learn');
  assert.equal(rem.nextAnswer, 'We today');
});

test('computeWrongWordCursorOffset places cursor right after the first incorrect word', () => {
  assert.equal(computeWrongWordCursorOffset('Today wrong is cold', 1), 'Today wrong'.length);
  assert.equal(computeWrongWordCursorOffset('Today wrong is', 0), 'Today'.length);
  assert.equal(computeWrongWordCursorOffset('Today', 3), 'Today'.length);
  assert.equal(computeWrongWordCursorOffset('', 0), 0);
});
