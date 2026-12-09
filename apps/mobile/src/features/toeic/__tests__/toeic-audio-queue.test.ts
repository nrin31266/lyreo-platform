import assert from 'node:assert/strict';
import test from 'node:test';
import type { AssessmentSessionView, ToeicSharedDirection } from '@/features/assessment/assessment-types';
import type { ToeicStep } from '../toeic-types';
import { buildToeicListeningQueue, resolveQueuePreloadTargets } from '../toeic-audio-queue';

function makeDirection(code: string, sortOrder: number): ToeicSharedDirection {
  return {
    code,
    sortOrder,
    titleEn: code,
    titleVi: code,
    bodyEn: `${code} English body`,
    bodyVi: `${code} Vietnamese body`,
    audioAssetId: `dir-audio-${code}`,
    durationSeconds: 30,
    sampleImageAssetId: code === 'PART_1' ? 'dir-sample-p1' : null,
    sampleCaptionEn: code === 'PART_1' ? 'Statement (C)' : null,
    sampleCaptionVi: code === 'PART_1' ? 'Câu (C)' : null,
  };
}

function makeListeningStep(part: number, numbers: number[]): ToeicStep {
  return {
    id: `step-p${part}-${numbers[0]}`,
    part,
    media: [{ assetId: `clip-p${part}-${numbers[0]}`, role: 'audio' }],
    questions: numbers.map((number) => ({
      id: `q-${number}`,
      itemId: `item-${number}`,
      part,
      number,
      groupId: part >= 3 ? `group-p${part}-${numbers[0]}` : null,
      text: null,
      options: [],
      media: [],
      gapNumber: null,
    })),
  };
}

const directions: ToeicSharedDirection[] = [
  makeDirection('LISTENING_INTRO', 1),
  makeDirection('PART_1', 2),
  makeDirection('PART_2', 3),
  makeDirection('PART_3', 4),
  makeDirection('PART_4', 5),
];

const steps: ToeicStep[] = [
  makeListeningStep(1, [1]),
  makeListeningStep(1, [2]),
  makeListeningStep(2, [7]),
  makeListeningStep(3, [32, 33, 34]),
  makeListeningStep(4, [71, 72, 73]),
  {
    id: 'step-p5',
    part: 5,
    media: [],
    questions: [
      {
        id: 'q-101',
        itemId: 'item-101',
        part: 5,
        number: 101,
        groupId: null,
        text: 'Test ___ question.',
        options: [],
        media: [],
        gapNumber: null,
      },
    ],
  },
];

test('buildToeicListeningQueue interleaves 5 shared directions ahead of Parts 1–4 in FULL_TEST mode and ignores Part 5+', () => {
  const session = { mode: 'FULL_TEST', directions } as Pick<AssessmentSessionView, 'mode' | 'directions'>;
  const queue = buildToeicListeningQueue(session, steps);
  assert.deepEqual(
    queue.map((t) => t.id),
    [
      'dir:LISTENING_INTRO',
      'dir:PART_1',
      'step:step-p1-1',
      'step:step-p1-2',
      'dir:PART_2',
      'step:step-p2-7',
      'dir:PART_3',
      'step:step-p3-32',
      'dir:PART_4',
      'step:step-p4-71',
    ],
  );
});

test('buildToeicListeningQueue omits directions in DRILL or STUDY mode', () => {
  const drillSession = { mode: 'DRILL', directions } as Pick<AssessmentSessionView, 'mode' | 'directions'>;
  const queue = buildToeicListeningQueue(drillSession, steps);
  assert.equal(queue.every((t) => t.kind === 'step'), true);
  assert.deepEqual(
    queue.map((t) => t.id),
    [
      'step:step-p1-1',
      'step:step-p1-2',
      'step:step-p2-7',
      'step:step-p3-32',
      'step:step-p4-71',
    ],
  );
});

test('resolveQueuePreloadTargets returns distinct lookahead N+1 and N+2 assets', () => {
  const session = { mode: 'FULL_TEST', directions } as Pick<AssessmentSessionView, 'mode' | 'directions'>;
  const queue = buildToeicListeningQueue(session, steps);
  assert.deepEqual(resolveQueuePreloadTargets(queue, 0, 2), ['dir-audio-PART_1', 'clip-p1-1']);
  assert.deepEqual(resolveQueuePreloadTargets(queue, queue.length - 2, 2), ['clip-p4-71']);
  assert.deepEqual(resolveQueuePreloadTargets(queue, queue.length - 1, 2), []);
});
