import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activeSentenceAtBuffered,
  activeWatchSentenceAt,
  activeWordAtBuffered,
  buildAnnotatedWordRuns,
  lessonSentencePlayRange,
} from '../lesson-logic';
import type { LessonAnnotation, LessonSentence, LessonWord } from '../types';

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

test('activeWatchSentenceAt holds the most recent sentence across longer silences', () => {
  const s1 = makeSentence({ id: 's-1', audioStartMs: 1000, audioEndMs: 2000, words: [] });
  const s2 = makeSentence({ id: 's-2', position: 1, audioStartMs: 4500, audioEndMs: 5500, words: [] });
  assert.equal(activeWatchSentenceAt([s1, s2], 500), null);
  assert.equal(activeWatchSentenceAt([s1, s2], 3200)?.id, 's-1');
  assert.equal(activeWatchSentenceAt([s1, s2], 4600)?.id, 's-2');
});

test('buildAnnotatedWordRuns merges contiguous phrase spans and prefers vocabulary over grammar', () => {
  const words: LessonWord[] = [
    { position: 0, surfaceText: 'has', startMs: 0, endMs: 100, charStart: 0, charEnd: 3, tokenStart: 0, tokenEnd: 1, masked: false },
    { position: 1, surfaceText: 'evolved', startMs: 100, endMs: 200, charStart: 4, charEnd: 11, tokenStart: 1, tokenEnd: 2, masked: false },
    { position: 2, surfaceText: 'through', startMs: 200, endMs: 300, charStart: 12, charEnd: 19, tokenStart: 2, tokenEnd: 3, masked: false },
    { position: 3, surfaceText: 'generations', startMs: 300, endMs: 400, charStart: 20, charEnd: 31, tokenStart: 3, tokenEnd: 4, masked: false },
    { position: 4, surfaceText: 'over', startMs: 400, endMs: 500, charStart: 32, charEnd: 36, tokenStart: 4, tokenEnd: 5, masked: false },
    { position: 5, surfaceText: 'time', startMs: 500, endMs: 600, charStart: 37, charEnd: 41, tokenStart: 5, tokenEnd: 6, masked: false },
  ];
  const vocab: LessonAnnotation = {
    tokenStart: 1,
    tokenEnd: 4,
    surface: 'evolved through generations',
    label: 'LEXICAL',
    explanation: 'phát triển qua nhiều thế hệ',
    importance: null,
    canonicalForm: null,
    headwordId: null,
  };
  const grammarOverlap: LessonAnnotation = {
    tokenStart: 0,
    tokenEnd: 2,
    surface: 'has evolved',
    label: 'GRAMMAR',
    explanation: 'Present perfect',
    importance: null,
    canonicalForm: null,
    headwordId: null,
  };
  const grammarTrailing: LessonAnnotation = {
    tokenStart: 4,
    tokenEnd: 6,
    surface: 'over time',
    label: 'COLLOCATION',
    explanation: 'theo thời gian',
    importance: null,
    canonicalForm: null,
    headwordId: null,
  };

  const runs = buildAnnotatedWordRuns(words, [vocab], [grammarOverlap, grammarTrailing]);
  assert.equal(runs.length, 3);
  assert.equal(runs[0]?.kind, 'grammar');
  assert.deepEqual(runs[0]?.words.map((w) => w.surfaceText), ['has']);
  assert.equal(runs[1]?.kind, 'vocabulary');
  assert.deepEqual(runs[1]?.words.map((w) => w.surfaceText), ['evolved', 'through', 'generations']);
  assert.equal(runs[2]?.kind, 'grammar');
  assert.deepEqual(runs[2]?.words.map((w) => w.surfaceText), ['over', 'time']);
});
