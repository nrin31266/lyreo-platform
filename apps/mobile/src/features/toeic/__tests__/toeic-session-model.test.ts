import assert from 'node:assert/strict';
import test from 'node:test';
import { buildToeicReviewModel, buildToeicSteps, expandWrongPlacementsToCompleteGroups,
  resolveNextStepMediaAssets, resolveToeicCurriculumStatus, splitTranscript } from '../toeic-session-model';
import { complete, question, questionId, view } from './toeic-fixtures';

test('orders Parts 1–7, groups shared stimuli, preserves Part 2 options, and prefetches unique audio', () => {
  const questions = [question(7, 147, '7'), question(1, 1), question(2, 7), question(3, 32, '3'),
    question(3, 33, '3'), question(4, 71, '4'), question(5, 101), question(6, 131, '6')];
  const audio = { role: 'audio' as const, assetId: 'p3-audio' };
  questions[3]!.media = [audio];
  const steps = buildToeicSteps(questions, [3, 4, 6, 7].map((part) => ({
    id: String(part), part, documents: [], media: part === 3 ? [audio] : [],
  })));
  assert.deepEqual(steps.map((step) => step.part), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(steps[1]?.questions[0]?.options.map((option) => option.key), ['A', 'B', 'C']);
  assert.deepEqual(steps[2]?.questions.map((item) => item.number), [32, 33]);
  assert.deepEqual(steps[2]?.questions[0]?.media, []);
  assert.deepEqual(resolveNextStepMediaAssets(steps, 0), ['audio-7', 'p3-audio']);
});

test('review uses unmasked result content and expands wrong answers to complete groups', () => {
  const open = view([question(2, 7), question(3, 32, 'g'), question(3, 33, 'g')], {
    groups: [{ id: 'g', part: 3, documents: [], media: [] }],
  });
  const submitted = complete(open, { [questionId(7)]: 'C', [questionId(32)]: 'A', [questionId(33)]: 'C' });
  const model = buildToeicReviewModel(submitted.result);
  assert.equal(open.questions[0]?.options[0]?.text, '');
  assert.equal(model.questions[0]?.content.options[0]?.text, 'Recorded option A');
  assert.equal(model.groups.get('g')?.id, 'g');
  assert.deepEqual(model.weakParts, [3]);
  assert.deepEqual(expandWrongPlacementsToCompleteGroups(submitted.result), [questionId(32), questionId(33)]);
  assert.deepEqual(splitTranscript(model.questions[0]!.content.transcriptEn!), ['M: Hello.', 'W: See you soon!']);
  const context = { pathId: 'path', itemId: 'item', contentType: 'TOEIC_DRILL' as const, config: { parts: [2, 3], questionCount: 3 } };
  assert.equal(resolveToeicCurriculumStatus(context, submitted), true);
  assert.equal(resolveToeicCurriculumStatus({ ...context, contentType: 'TOEIC_TEST' }, submitted), false);
  assert.equal(resolveToeicCurriculumStatus(context, open), false);
  assert.equal(resolveToeicCurriculumStatus({ ...context, config: { parts: [7] } }, submitted), false);
});
