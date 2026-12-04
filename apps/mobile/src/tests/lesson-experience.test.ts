import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildLessonCatalogPath,
  buildLessonActivityPath,
  type LessonCatalogFilters,
} from '@/features/lessons/api';
import {
  activeSentenceAt,
  activeWordAt,
  createDictationSubmission,
  fromLessonPosition,
  lessonSentenceRange,
  shouldShowContext,
  toLessonPosition,
} from '@/features/lessons/lesson-logic';
import type { LessonSentence } from '@/features/lessons/types';

const sentence: LessonSentence = {
  id: 'sentence-1',
  position: 0,
  audioStartMs: 1_000,
  audioEndMs: 2_000,
  text: 'Listen closely',
  expectedText: 'Listen closely',
  attempted: false,
  words: [
    {
      position: 0,
      surfaceText: 'Listen',
      startMs: 1_000,
      endMs: 1_400,
      charStart: 0,
      charEnd: 6,
      tokenStart: 0,
      tokenEnd: 1,
      masked: false,
    },
    {
      position: 1,
      surfaceText: 'closely',
      startMs: 1_500,
      endMs: 2_000,
      charStart: 7,
      charEnd: 14,
      tokenStart: 1,
      tokenEnd: 2,
      masked: false,
    },
  ],
  properNounHints: [],
  vocabulary: [],
  grammar: [],
  notes: [],
  thoughtGroups: [],
  wordPool: [],
};

test('catalog path keeps combined filters and omits empty values', () => {
  const filters: LessonCatalogFilters = {
    q: 'coffee break',
    categoryId: 'category-1',
    cefr: 'B1',
    sourceType: 'YOUTUBE',
    activity: 'DICTATION',
  };

  assert.equal(
    buildLessonCatalogPath(filters, 2, 12),
    '/api/v1/lessons?q=coffee+break&categoryId=category-1&cefr=B1&sourceType=YOUTUBE&activity=DICTATION&page=2&size=12',
  );
});

test('dictation retries identical payloads and starts a new operation after editing', () => {
  const first = createDictationSubmission(null, 's1', ' Hello ', () => 'key-1');
  assert.deepEqual(first, { sentenceId: 's1', answer: 'Hello', idempotencyKey: 'key-1' });
  assert.equal(createDictationSubmission(first, 's1', 'Hello', () => 'wrong'), first);
  assert.equal(createDictationSubmission(first, 's1', 'Hello again', () => 'key-2').idempotencyKey, 'key-2');
  assert.equal(createDictationSubmission(first, 's2', 'Hello', () => 'key-3').idempotencyKey, 'key-3');
});

test('dictation only repeats a sentence with valid clip bounds', () => {
  assert.deepEqual(lessonSentenceRange(sentence), { startMs: 1000, endMs: 2000 });
  assert.equal(lessonSentenceRange({ ...sentence, audioStartMs: null }), null);
  assert.equal(lessonSentenceRange({ ...sentence, audioEndMs: 999 }), null);
});

test('activity path includes a repeated curriculum sentence slice', () => {
  assert.equal(
    buildLessonActivityPath('lesson-1', 'activity-1', {
      hintLevel: 'MEDIUM',
      properNounHints: true,
      wordPool: true,
      sentenceIds: ['sentence-2', 'sentence-1'],
    }),
    '/api/v1/lessons/lesson-1/activities/activity-1?hintLevel=MEDIUM&properNounHints=true&wordPool=true&sentenceIds=sentence-2&sentenceIds=sentence-1',
  );
});

test('lesson clock normalizes non-zero YouTube offsets', () => {
  assert.equal(toLessonPosition(63_400, 60_000), 3_400);
  assert.equal(fromLessonPosition(3_400, 60_000), 63_400);
  assert.equal(toLessonPosition(59_000, 60_000), 0);
});

test('karaoke does not invent highlights during timing gaps', () => {
  assert.equal(activeSentenceAt([sentence], 1_250)?.id, sentence.id);
  assert.equal(activeSentenceAt([sentence], 2_300), null);
  assert.equal(activeWordAt(sentence.words, 1_250)?.surfaceText, 'Listen');
  assert.equal(activeWordAt(sentence.words, 1_450), null);
});

test('display timing respects attempt and explicit tap state', () => {
  assert.equal(shouldShowContext('OFF', { attempted: true, tapped: true }), false);
  assert.equal(shouldShowContext('ALWAYS', { attempted: false, tapped: false }), true);
  assert.equal(shouldShowContext('AFTER_ATTEMPT', { attempted: false, tapped: true }), false);
  assert.equal(shouldShowContext('AFTER_ATTEMPT', { attempted: true, tapped: false }), true);
  assert.equal(shouldShowContext('TAP_TO_SHOW', { attempted: false, tapped: true }), true);
});
