import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activeSentenceAtBuffered,
  activeWordAtBuffered,
  lessonSentencePlayRange,
} from '../lesson-logic';
import type { LessonSentence, LessonWord } from '../types';

function makeWord(position: number, startMs: number, endMs: number, surfaceText: string): LessonWord {
  return {
    position,
    surfaceText,
    charStart: position * 5,
    charEnd: position * 5 + surfaceText.length,
    tokenStart: position * 5,
    tokenEnd: position * 5 + surfaceText.length,
    startMs,
    endMs,
    masked: false,
  };
}

function makeSentence(overrides: Partial<LessonSentence> = {}): LessonSentence {
  return {
    id: 's-1',
    position: 0,
    audioStartMs: 1000,
    audioEndMs: 3000,
    text: 'Hello my friend',
    words: [
      makeWord(0, 1000, 1400, 'Hello'),
      makeWord(1, 1650, 2000, 'my'),
      makeWord(2, 2600, 3000, 'friend'),
    ],
    properNounHints: [],
    vocabulary: [],
    grammar: [],
    notes: [],
    thoughtGroups: [],
    wordPool: [],
    attempted: false,
    bestScore: null,
    expectedText: 'Hello my friend',
    ...overrides,
  };
}

test('derives padded play range from timed words when present', () => {
  const sentence = makeSentence({
    audioStartMs: 900,
    audioEndMs: 3200,
    words: [makeWord(0, 1050, 1500, 'Hi'), makeWord(1, 1600, 2400, 'there')],
  });
  assert.deepEqual(lessonSentencePlayRange(sentence), { startMs: 1035, endMs: 2425 });
});

test('adds +60ms lookahead and bridges short <=350ms inter-word gaps', () => {
  const sentence = makeSentence();
  assert.equal(activeWordAtBuffered(sentence, 950)?.surfaceText, 'Hello');
  assert.equal(activeWordAtBuffered(sentence, 1460)?.surfaceText, 'Hello');
  assert.equal(activeWordAtBuffered(sentence, 1555)?.surfaceText, 'my');
  assert.equal(activeWordAtBuffered(sentence, 2320), null);
});

test('falls back to proportional interpolation when words lack timestamps', () => {
  const untimed = makeSentence({
    audioStartMs: 1000,
    audioEndMs: 4000,
    words: [makeWord(0, 0, 0, 'One'), makeWord(1, 0, 0, 'two'), makeWord(2, 0, 0, 'three')],
  });
  assert.equal(activeWordAtBuffered(untimed, 1100)?.surfaceText, 'One');
  assert.equal(activeWordAtBuffered(untimed, 2500)?.surfaceText, 'two');
  assert.equal(activeWordAtBuffered(untimed, 3800)?.surfaceText, 'three');
});

test('bridges brief <300ms silences between sentences cleanly', () => {
  const s1 = makeSentence({ id: 's-1', audioStartMs: 1000, audioEndMs: 2000, words: [] });
  const s2 = makeSentence({ id: 's-2', position: 1, audioStartMs: 2500, audioEndMs: 3500, words: [] });
  assert.equal(activeSentenceAtBuffered([s1, s2], 2150)?.id, 's-1');
  assert.equal(activeSentenceAtBuffered([s1, s2], 2400), null);
});
