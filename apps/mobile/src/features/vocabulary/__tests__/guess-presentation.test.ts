import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesGuessLaunch, guessSummary, feedbackKind } from '../guess-presentation';
import { readGuessCurriculumStatus } from '../guess-curriculum';
import { practiceIds as ids, practiceSession, practiceFeedback } from './practice-fixtures';

test('summary distinguishes wrong, give-up and unanswered only from server feedback', () => {
  const value = practiceSession(), f = practiceFeedback();
  assert.equal(guessSummary(value), null);
  value.status = 'SUBMITTED';
  value.result = { totalCount: 4, correctCount: 1, accuracyPercent: 25, questions: [f,
    { ...f, correct: false, learnerAnswer: 'wrong' }, { ...f, correct: false, learnerAnswer: null, gaveUp: true },
    { ...f, correct: false, learnerAnswer: null }] };
  assert.deepEqual(guessSummary(value), { total: 4, accuracy: 25, correct: 1, incorrect: 1, gaveUp: 1, unanswered: 1 });
  assert.equal(feedbackKind({ ...f, correct: false, learnerAnswer: '' }), 'incorrect');
});
test('resume and new launches cannot substitute another scope or incomplete Curriculum targets', () => {
  const value = practiceSession();
  assert.equal(matchesGuessLaunch(value, { kind: 'RESUME', sessionId: ids.session, unitId: ids.unit }), true);
  assert.equal(matchesGuessLaunch(value, { kind: 'RESUME', sessionId: ids.session, unitId: ids.other }), false);
  assert.equal(matchesGuessLaunch(value, { kind: 'RESUME', sessionId: ids.session, unitId: ids.unit,
    curriculumContext: { pathId: ids.pack, itemId: ids.key, contentType: 'VOCABULARY_REVIEW', config: { entryIds: [ids.other] } } }), false);
  assert.equal(matchesGuessLaunch(value, { kind: 'CREATE', input: { scope: { type: 'PACK', id: ids.pack }, limit: 1 } }), false);
});
test('Curriculum completion needs a matching submitted Unit and exact server item status', () => {
  const value = practiceSession(), context = { pathId: ids.pack, itemId: ids.key, contentType: 'VOCABULARY_REVIEW' as const, config: { entryIds: [ids.entry] } };
  const item = { id: ids.key, contentType: 'VOCABULARY_REVIEW', contentReferenceId: ids.unit, progressStatus: 'COMPLETED' };
  const path = { id: ids.pack, sections: [{ items: [item] }] };
  assert.equal(readGuessCurriculumStatus(path, context, value), 'unavailable');
  value.status = 'SUBMITTED';
  assert.equal(readGuessCurriculumStatus(path, context, value), 'completed');
  item.progressStatus = 'UNLOCKED'; assert.equal(readGuessCurriculumStatus(path, context, value), 'pending');
  item.progressStatus = 'LOCKED'; assert.equal(readGuessCurriculumStatus(path, context, value), 'pending');
  value.unitId = null; assert.equal(readGuessCurriculumStatus(path, context, value), 'unavailable');
});
