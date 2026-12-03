import assert from 'node:assert/strict';
import test from 'node:test';
import type { ApiClient, ApiRequestInit } from '@/api/client';
import { createPracticeApi, readGuessSession } from '../practice-api';
import { normalizeGuessStart, PracticeContractError } from '../practice-types';
import { practiceSession, practiceStart, practiceFeedback, practiceIds as ids } from './practice-fixtures';
import { buildVocabularyGuessRoute, parseGuessLaunch } from '@/navigation/vocabulary-guess-route';
import { queryKeys } from '@/api/query-keys';
import { invalidatePracticeProgress } from '../practice-queries';

test('real API paths/body/header contracts keep GET, hint and check revision semantics separate', async () => {
  const calls: { path: string; init?: ApiRequestInit }[] = [];
  const client = { request: async (path: string, init?: ApiRequestInit) => {
    calls.push({ path, init });
    if (path.endsWith('/hint')) return { questionId: ids.question, maskedTerm: 'a****', hintsUsed: 1, hintsRemaining: 3, revealedPositions: [0] };
    if (path.endsWith('/check')) return { ...practiceFeedback(), revision: 2 };
    return practiceSession();
  } } as ApiClient;
  const api = createPracticeApi(client), signal = new AbortController().signal;
  await api.create({ ...practiceStart, entryIds: [ids.entry] }, ids.key, signal);
  await api.create({ scope: { type: 'PACK', id: ids.pack }, limit: 100 }, ids.key, signal);
  await api.get(ids.session, signal); await api.hint(ids.session, ids.question, ids.key, signal);
  await api.check(ids.session, ids.question, { revision: 1, answer: 'apple', giveUp: false }, signal);
  await api.check(ids.session, ids.question, { revision: 1, giveUp: true }, signal);
  await api.submit(ids.session, 2, ids.key, signal);
  assert.equal(calls[0].path, `/api/v1/vocabulary/units/${ids.unit}/sessions`);
  assert.deepEqual(JSON.parse(calls[0].init!.body as string), { mode: 'GUESS_WORD', interactionVersion: 2, limit: 1, entryIds: [ids.entry] });
  assert.equal(calls[1].path, `/api/v1/vocabulary/packs/${ids.pack}/sessions`);
  assert.equal(calls[3].init?.body, undefined); assert.equal(calls[3].init?.idempotencyKey, ids.key);
  assert.equal(calls[4].init?.idempotencyKey, undefined);
  assert.deepEqual(JSON.parse(calls[5].init!.body as string), { revision: 1, giveUp: true });
  assert.deepEqual(JSON.parse(calls[6].init!.body as string), { revision: 2 });
  assert.ok(calls.every(c => c.init?.signal === signal));
  await assert.rejects(api.get('https://external.test/path', signal), PracticeContractError);
  assert.equal(calls.length, 7);
});
for (const change of [
  (s: ReturnType<typeof practiceSession>) => { s.questions[0].ipaUk = '/revealing/'; },
  (s: ReturnType<typeof practiceSession>) => { s.questions[0].audioId = ids.other; },
  (s: ReturnType<typeof practiceSession>) => { Object.assign(s.questions[0], { correctAnswer: 'apple' }); },
  (s: ReturnType<typeof practiceSession>) => { s.checkedFeedback = [practiceFeedback()]; },
  (s: ReturnType<typeof practiceSession>) => { s.answers[ids.other] = 'foreign'; },
  (s: ReturnType<typeof practiceSession>) => { s.questions.push(s.questions[0]); },
  (s: ReturnType<typeof practiceSession>) => { s.questions[0].gaveUp = true; },
  (s: ReturnType<typeof practiceSession>) => { s.questions[0].hintsUsed = 2; },
  (s: ReturnType<typeof practiceSession>) => { s.mode = 'MIXED' as never; },
]) test('invalid/revealing session data is rejected before entering the UI/cache', () => {
  const value = practiceSession(); change(value); assert.throws(() => readGuessSession(value), PracticeContractError);
});
test('checked feedback is accepted only with server lock and matching identity/answer', () => {
  const value = practiceSession(); value.questions[0].checked = true; value.answers[ids.question] = 'apple'; value.checkedFeedback = [practiceFeedback()];
  assert.equal(readGuessSession(value).checkedFeedback[0].correctAnswer, 'apple');
  value.checkedFeedback[0].entryId = ids.other; assert.throws(() => readGuessSession(value));
});
test('input normalization handles duplicates and case but rejects empty/truncated/oversized slices and Flashcard limits', () => {
  assert.deepEqual(normalizeGuessStart({ ...practiceStart, entryIds: [ids.entry, ids.entry.toUpperCase()] }).entryIds, [ids.entry]);
  for (const input of [
    { ...practiceStart, limit: 0 }, { ...practiceStart, limit: 101 }, { ...practiceStart, limit: 200 },
    { ...practiceStart, entryIds: [] }, { ...practiceStart, entryIds: [ids.entry, ids.other] },
    { ...practiceStart, entryIds: Array(101).fill(ids.entry) },
  ]) assert.throws(() => normalizeGuessStart(input));
});
test('Unit/Pack/Curriculum route contracts validate slices without changing existing route parsers', () => {
  const ctx = { pathId: ids.pack, itemId: ids.entry, contentType: 'VOCABULARY_REVIEW' as const, config: { entryIds: [ids.entry] } };
  const route = buildVocabularyGuessRoute({ kind: 'CREATE', input: { ...practiceStart, entryIds: [ids.entry] }, curriculumContext: ctx });
  assert.equal(route.pathname, '/(app)/vocabulary-guess');
  assert.deepEqual(parseGuessLaunch(route.params), { kind: 'CREATE', input: { ...practiceStart, entryIds: [ids.entry] }, curriculumContext: ctx });
  assert.equal(parseGuessLaunch({ unitId: ids.unit, packId: ids.pack }), null);
  assert.equal(parseGuessLaunch({ packId: ids.pack, curriculumContext: JSON.stringify(ctx) }), null);
  assert.equal(parseGuessLaunch({ unitId: ids.unit, entryIds: '[]' }), null);
  assert.equal(parseGuessLaunch({ unitId: ids.unit, entryIds: JSON.stringify([ids.other]), curriculumContext: JSON.stringify(ctx) }), null);
  assert.equal(parseGuessLaunch({ unitId: ids.unit, curriculumContext: JSON.stringify({ ...ctx, config: { entryIds: Array(101).fill(ids.entry) } }) }), null);
  assert.equal(parseGuessLaunch({ unitId: [ids.unit, ids.other] }), null);
  assert.equal(parseGuessLaunch({ unitId: ids.unit, limit: '200' }), null);
  assert.equal(parseGuessLaunch({ unitId: ids.unit, curriculumContext: JSON.stringify({ ...ctx, contentType: 'LESSON' }) }), null);
  const resumed = buildVocabularyGuessRoute({ kind: 'RESUME', sessionId: ids.session, unitId: ids.unit, curriculumContext: ctx });
  assert.equal(parseGuessLaunch(resumed.params)?.kind, 'RESUME');
  assert.equal(parseGuessLaunch({ sessionId: ids.session, limit: '1' }), null);
});
test('only a submitted practice invalidates Vocabulary/Curriculum/Gamification/Analytics', async () => {
  const keys: unknown[] = [];
  const client = { invalidateQueries: async (input: { queryKey: unknown }) => { keys.push(input.queryKey); } };
  const session = practiceSession();
  await invalidatePracticeProgress(client as never, session); assert.equal(keys.length, 0);
  session.status = 'SUBMITTED'; await invalidatePracticeProgress(client as never, session);
  for (const expected of [queryKeys.curriculum.all(), queryKeys.gamification.all(), queryKeys.analytics.all(), queryKeys.vocabulary.unit(ids.unit)]) {
    assert.ok(keys.some(key => JSON.stringify(key) === JSON.stringify(expected)));
  }
});

test('invalid command keys, revisions and answers fail before network; malformed feedback fails closed', async () => {
  let calls = 0, response: unknown;
  const signal = new AbortController().signal;
  const api = createPracticeApi({ request: async () => { calls++; return response; } } as ApiClient);
  await assert.rejects(api.hint(ids.session, ids.question, 'bad-key', signal));
  await assert.rejects(api.submit(ids.session, 0, ids.key, signal));
  await assert.rejects(api.check(ids.session, ids.question, { revision: 0, answer: 'apple', giveUp: false }, signal));
  await assert.rejects(api.check(ids.session, ids.question, { revision: 1, answer: 'x'.repeat(501), giveUp: false }, signal));
  assert.equal(calls, 0);
  response = { questionId: ids.question, maskedTerm: 'a****', hintsUsed: 1, hintsRemaining: 3, revealedPositions: [99] };
  await assert.rejects(api.hint(ids.session, ids.question, ids.key, signal), PracticeContractError);
  response = { ...practiceFeedback(), revision: 1 };
  await assert.rejects(api.check(ids.session, ids.question, { revision: 2, answer: 'apple', giveUp: false }, signal), PracticeContractError);
});

test('retry API accepts only a non-revealing OPEN receipt with the original Check key', async () => {
  const value = { ...practiceFeedback(), revision: 2, retryAllowed: true, correct: false,
    attemptId: ids.key, attemptCount: 1, wrongAttemptCount: 1, firstAttemptCorrect: false, firstAttemptHints: 0 };
  delete (value as Partial<typeof value>).baseTerm; delete (value as Partial<typeof value>).correctAnswer;
  const request = async (_path: string, init?: ApiRequestInit) => { assert.equal(init?.idempotencyKey, ids.key); return value; };
  const api = createPracticeApi({ request } as ApiClient), signal = new AbortController().signal;
  const input = { revision: 1, answer: 'wrong', giveUp: false };
  assert.equal((await api.check(ids.session, ids.question, input, signal, ids.key)).retryAllowed, true);
  Object.assign(value, { correctAnswer: 'apple' });
  await assert.rejects(api.check(ids.session, ids.question, input, signal, ids.key), PracticeContractError);
});
test('retry GET accepts wrong counters without checked feedback, rejects forged terminal/first metrics', () => {
  const s = practiceSession(true), q = s.questions[0];
  q.attemptCount = 2; q.wrongAttemptCount = 2; q.firstAttemptCorrect = false; q.firstAttemptHints = 0; q.latestAttemptId = ids.key;
  s.answers[q.id] = 'wrong'; s.revision = 3;
  assert.equal(readGuessSession(s).questions[0].checked, false);
  q.firstAttemptCorrect = true; assert.throws(() => readGuessSession(s));
  q.firstAttemptCorrect = false; q.checked = true; assert.throws(() => readGuessSession(s));
});

test('retry summary rejects missing numeric metrics rather than showing invented/undefined values', () => {
  const s = practiceSession(true), q = s.questions[0];
  s.status = 'SUBMITTED'; s.submittedAt = new Date().toISOString();
  s.result = { correctCount: 0, totalCount: 1, accuracyPercent: 0,
    questions: [{ ...practiceFeedback(), learnerAnswer: null, correct: false }],
    retryStats: { firstAttemptCorrectCount: 0, firstAttemptAccuracyPercent: 0, correctAfterRetryCount: 0,
      gaveUpCount: 0, unfinishedCount: 1, completedCount: 0, unassistedFirstCorrectCount: 0,
      attemptCount: 0, wrongAttemptCount: 0, hintsUsed: 0 } };
  assert.equal(readGuessSession(s).result!.retryStats!.unfinishedCount, 1);
  delete (s.result.retryStats as Partial<NonNullable<typeof s.result.retryStats>>).unassistedFirstCorrectCount;
  assert.throws(() => readGuessSession(s), PracticeContractError);
});
