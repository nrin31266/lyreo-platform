import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createPendingAttemptStore,
  type PendingStorageDriver,
} from '../features/lessons/shadowing/pending-attempt-store';
import {
  buildMarkedReferenceParts,
  computeShadowingSessionSummary,
  createShadowingSubmission,
  isTerminalShadowingStatus,
  isWithinAudioRetentionWindow,
  mergeShadowingQuota,
  nextShadowingPollDelayMs,
  parseAttemptResult,
  SHADOWING_POLL_DELAYS_MS,
  shadowingScoreTone,
  sortPhonemesByWeakest,
  summarizeShadowingFeedback,
  wordPlaybackRangeMs,
} from '../features/lessons/shadowing/shadowing-logic';
import type { ShadowingQuotaSnapshot, ShadowingWord } from '../features/lessons/shadowing/shadowing-types';

test('nextShadowingPollDelayMs follows stepped backoff and stops on terminal states', () => {
  assert.deepEqual([...SHADOWING_POLL_DELAYS_MS], [1000, 1500, 2000, 3000]);
  assert.equal(nextShadowingPollDelayMs(0, 'QUEUED'), 1000);
  assert.equal(nextShadowingPollDelayMs(1, 'RUNNING'), 1500);
  assert.equal(nextShadowingPollDelayMs(2, 'RETRY_WAIT'), 2000);
  assert.equal(nextShadowingPollDelayMs(3, 'CANCEL_REQUESTED'), 3000);
  assert.equal(nextShadowingPollDelayMs(10, 'RUNNING'), 3000);

  assert.equal(isTerminalShadowingStatus('SUCCEEDED'), true);
  assert.equal(isTerminalShadowingStatus('FAILED'), true);
  assert.equal(isTerminalShadowingStatus('CANCELLED'), true);
  assert.equal(isTerminalShadowingStatus('QUEUED'), false);

  assert.equal(nextShadowingPollDelayMs(0, 'SUCCEEDED'), false);
  assert.equal(nextShadowingPollDelayMs(0, 'FAILED'), false);
  assert.equal(nextShadowingPollDelayMs(0, 'CANCELLED'), false);
});

test('createShadowingSubmission reuses Idempotency-Key on retry and regenerates on change', () => {
  let seq = 0;
  const createKey = () => `uuid-${++seq}`;

  const first = createShadowingSubmission(
    null,
    { sentenceId: 's1', revision: 4, recordingUri: 'file:///rec-1.m4a' },
    createKey,
  );
  assert.equal(first.idempotencyKey, 'uuid-1');

  const retrySame = createShadowingSubmission(
    first,
    { sentenceId: 's1', revision: 4, recordingUri: 'file:///rec-1.m4a' },
    createKey,
  );
  assert.equal(retrySame.idempotencyKey, 'uuid-1');

  const reRecorded = createShadowingSubmission(
    first,
    { sentenceId: 's1', revision: 4, recordingUri: 'file:///rec-2.m4a' },
    createKey,
  );
  assert.equal(reRecorded.idempotencyKey, 'uuid-2');

  const revisionChanged = createShadowingSubmission(
    reRecorded,
    { sentenceId: 's1', revision: 5, recordingUri: 'file:///rec-2.m4a' },
    createKey,
  );
  assert.equal(revisionChanged.idempotencyKey, 'uuid-3');
});

test('mergeShadowingQuota preserves existing quota when idempotent replay returns null fields', () => {
  const initial: ShadowingQuotaSnapshot = {
    quotaAllowed: true,
    tier: 'FREE',
    quotaLimit: 5,
    quotaRemaining: 4,
    quotaResetAt: '2026-12-12T00:00:00Z',
    lockReason: null,
  };

  const replayed = mergeShadowingQuota(initial, {
    quotaLimit: null,
    quotaRemaining: null,
    quotaResetAt: null,
  });
  assert.deepEqual(replayed, initial);

  const decremented = mergeShadowingQuota(initial, {
    quotaLimit: 5,
    quotaRemaining: 0,
    quotaResetAt: '2026-12-12T00:00:00Z',
  });
  assert.equal(decremented?.quotaRemaining, 0);
  assert.equal(decremented?.quotaAllowed, false);
  assert.equal(decremented?.lockReason, 'QUOTA_EXCEEDED');
});

test('buildMarkedReferenceParts preserves punctuation and maps NONE, MISPRONUNCIATION, OMISSION, INSERTION', () => {
  const words: ShadowingWord[] = [
    { text: 'Hello', referenceIndex: 0, error: 'NONE', accuracy: 96, startMs: 0, endMs: 400, phonemes: [] },
    { text: 'uh', referenceIndex: null, error: 'INSERTION', accuracy: null, startMs: 410, endMs: 520, phonemes: [] },
    { text: "don't", referenceIndex: 1, error: 'MISPRONUNCIATION', accuracy: 48, startMs: 550, endMs: 900, phonemes: [] },
    { text: 'stop', referenceIndex: 2, error: 'OMISSION', accuracy: null, startMs: null, endMs: null, phonemes: [] },
  ];

  const parts = buildMarkedReferenceParts("Hello, don’t stop!", words);
  assert.ok(parts);
  assert.deepEqual(parts, [
    { text: 'Hello', wordIndex: 0 },
    { text: ', ' },
    { text: 'uh', wordIndex: 1 },
    { text: 'don’t', wordIndex: 2 },
    { text: ' ' },
    { text: 'stop', wordIndex: 3 },
    { text: '!' },
  ]);

  const mismatched = buildMarkedReferenceParts('Different text', words);
  assert.equal(mismatched, null);
});

test('wordPlaybackRangeMs pads -15ms/+25ms clamped to duration and rejects invalid spans', () => {
  assert.deepEqual(wordPlaybackRangeMs({ startMs: 10, endMs: 490 }, 500), {
    startMs: 0,
    endMs: 500,
  });
  assert.deepEqual(wordPlaybackRangeMs({ startMs: 100, endMs: 300 }, 1000), {
    startMs: 85,
    endMs: 325,
  });
  assert.equal(wordPlaybackRangeMs({ startMs: null, endMs: 300 }, 1000), null);
  assert.equal(wordPlaybackRangeMs({ startMs: 300, endMs: 300 }, 1000), null);
  assert.equal(wordPlaybackRangeMs({ startMs: 200, endMs: 1200 }, 1000), null);
});

test('shadowingScoreTone, sortPhonemesByWeakest, retention, and summary helpers', () => {
  assert.equal(shadowingScoreTone(85), 'success');
  assert.equal(shadowingScoreTone(79), 'warning');
  assert.equal(shadowingScoreTone(60), 'warning');
  assert.equal(shadowingScoreTone(59), 'destructive');

  const sorted = sortPhonemesByWeakest([
    { ipa: 'p', accuracy: 92, startMs: 0, endMs: 100 },
    { ipa: 'ɪ', accuracy: 40, startMs: 100, endMs: 200 },
    { ipa: 't', accuracy: null, startMs: 200, endMs: 300 },
  ]);
  assert.deepEqual(sorted.map((p) => p.ipa), ['ɪ', 'p', 't']);

  const parsed = parseAttemptResult({
    schemaVersion: 1,
    outcome: 'SCORED',
    durationMs: 1500,
    transcript: 'Hello',
    scores: { overall: 88, accuracy: 90, fluency: 85, completeness: 100 },
    words: [{ text: 'Hello', referenceIndex: 0, error: 'NONE', accuracy: 90, phonemes: [] }],
  });
  assert.equal(parsed?.scores.overall, 88);
  assert.equal(parseAttemptResult({ outcome: 'UNKNOWN' }), null);

  const now = Date.parse('2026-12-11T12:00:00Z');
  assert.equal(isWithinAudioRetentionWindow('2026-12-11T00:00:00Z', now), true);
  assert.equal(isWithinAudioRetentionWindow('2026-12-10T00:00:00Z', now), false);

  const summary = computeShadowingSessionSummary([
    { bestScore: 90 },
    { bestScore: 65 },
    { bestScore: 72 },
  ]);
  assert.equal(summary.completedCount, 2);
  assert.equal(summary.totalCount, 3);
  assert.equal(summary.averageBestScore, 76);
  assert.equal(summary.allCompleted, false);
  assert.equal(summary.weakestSentenceIndex, 1);
});

test('createPendingAttemptStore persists, prunes expired entries, and clears on purge', async () => {
  const backing = new Map<string, string>();
  const driver: PendingStorageDriver = {
    async getItem(key) {
      return backing.get(key) ?? null;
    },
    async setItem(key, value) {
      backing.set(key, value);
    },
    async removeItem(key) {
      backing.delete(key);
    },
  };

  let clock = Date.parse('2026-12-11T00:00:00Z');
  const store = createPendingAttemptStore(driver, () => clock);

  await store.save({
    attemptId: 'att-1',
    jobId: 'job-1',
    lessonId: 'l1',
    activityId: 'a1',
    sentenceId: 's1',
    revision: 3,
    expiresAt: '2026-12-11T01:00:00Z',
    createdAt: '2026-12-11T00:00:00Z',
  });
  assert.equal((await store.get('l1', 'a1', 's1'))?.attemptId, 'att-1');

  clock = Date.parse('2026-12-11T02:00:00Z');
  assert.equal(await store.get('l1', 'a1', 's1'), null);

  await store.save({
    attemptId: 'att-2',
    jobId: 'job-2',
    lessonId: 'l1',
    activityId: 'a1',
    sentenceId: 's2',
    revision: 3,
    expiresAt: '2026-12-11T05:00:00Z',
    createdAt: '2026-12-11T02:00:00Z',
  });
  await store.clearAll();
  assert.equal(await store.get('l1', 'a1', 's2'), null);
});

test('summarizeShadowingFeedback extracts actionable coaching focus and issue indices', () => {
  const mispronounced = summarizeShadowingFeedback({
    scores: { overall: 64, accuracy: 58, fluency: 80, completeness: 90, prosody: null },
    words: [
      { text: 'Good', referenceIndex: 0, error: 'NONE', accuracy: 92, startMs: 0, endMs: 300, phonemes: [] },
      {
        text: 'morning',
        referenceIndex: 1,
        error: 'MISPRONUNCIATION',
        accuracy: 42,
        startMs: 310,
        endMs: 800,
        phonemes: [
          { ipa: 'ɔː', accuracy: 38, startMs: 360, endMs: 520 },
          { ipa: 'n', accuracy: 91, startMs: 520, endMs: 620 },
        ],
      },
    ],
  });
  assert.equal(mispronounced.focusKind, 'mispronunciation');
  assert.equal(mispronounced.weakestPhoneme, 'ɔː');
  assert.deepEqual(mispronounced.issueIndices, [1]);
  assert.equal(mispronounced.lowestMetric, 'accuracy');

  const omitted = summarizeShadowingFeedback({
    scores: { overall: 45, accuracy: 70, fluency: 60, completeness: 30, prosody: null },
    words: [
      { text: 'Good', referenceIndex: 0, error: 'OMISSION', accuracy: null, startMs: null, endMs: null, phonemes: [] },
      { text: 'morning', referenceIndex: 1, error: 'OMISSION', accuracy: null, startMs: null, endMs: null, phonemes: [] },
    ],
  });
  assert.equal(omitted.focusKind, 'omission');
  assert.equal(omitted.omittedCount, 2);
  assert.deepEqual(omitted.issueIndices, [0, 1]);
});
