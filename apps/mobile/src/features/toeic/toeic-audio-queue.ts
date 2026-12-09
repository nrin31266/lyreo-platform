import type {
  AssessmentSessionView,
  ToeicSharedDirection,
} from '@/features/assessment/assessment-types';
import type { ToeicStep } from './toeic-types';

export type ToeicQueueDirectionTrack = {
  id: string;
  kind: 'direction';
  part: number;
  direction: ToeicSharedDirection;
  assetId: string;
};

export type ToeicQueueStepTrack = {
  id: string;
  kind: 'step';
  part: number;
  stepIndex: number;
  stepId: string;
  questionIds: string[];
  firstQuestion: number;
  lastQuestion: number;
  assetId: string;
};

export type ToeicQueueTrack = ToeicQueueDirectionTrack | ToeicQueueStepTrack;

const DIRECTION_CODE_BY_PART: Record<number, string> = {
  1: 'PART_1',
  2: 'PART_2',
  3: 'PART_3',
  4: 'PART_4',
};

function directionPartNumber(direction: ToeicSharedDirection): number {
  switch (direction.code) {
    case 'PART_1': return 1;
    case 'PART_2': return 2;
    case 'PART_3': return 3;
    case 'PART_4': return 4;
    default: return 0;
  }
}

export function buildToeicListeningQueue(
  session: Pick<AssessmentSessionView, 'mode' | 'directions'>,
  steps: readonly ToeicStep[],
): ToeicQueueTrack[] {
  const tracks: ToeicQueueTrack[] = [];
  const includeDirections = session.mode === 'FULL_TEST' && Boolean(session.directions?.length);
  const directionsByCode = new Map<string, ToeicSharedDirection>();
  if (includeDirections && session.directions) {
    for (const dir of session.directions) {
      directionsByCode.set(dir.code, dir);
    }
  }

  const listeningSteps = steps
    .map((step, stepIndex) => ({ step, stepIndex }))
    .filter(({ step }) => step.part >= 1 && step.part <= 4);

  if (!listeningSteps.length) {
    return tracks;
  }

  const intro = includeDirections ? directionsByCode.get('LISTENING_INTRO') : undefined;
  if (intro?.audioAssetId) {
    tracks.push({
      id: `dir:${intro.code}`,
      kind: 'direction',
      part: directionPartNumber(intro),
      direction: intro,
      assetId: intro.audioAssetId,
    });
  }

  const emittedPartDirections = new Set<number>();
  for (const { step, stepIndex } of listeningSteps) {
    if (includeDirections && !emittedPartDirections.has(step.part)) {
      emittedPartDirections.add(step.part);
      const code = DIRECTION_CODE_BY_PART[step.part];
      const partDir = code ? directionsByCode.get(code) : undefined;
      if (partDir?.audioAssetId) {
        tracks.push({
          id: `dir:${partDir.code}`,
          kind: 'direction',
          part: step.part,
          direction: partDir,
          assetId: partDir.audioAssetId,
        });
      }
    }

    const audio = step.media.find((asset) => asset.role === 'audio');
    if (!audio?.assetId || !step.questions.length) continue;

    const firstQuestion = step.questions[0]!.number;
    const lastQuestion = step.questions[step.questions.length - 1]!.number;
    tracks.push({
      id: `step:${step.id}`,
      kind: 'step',
      part: step.part,
      stepIndex,
      stepId: step.id,
      questionIds: step.questions.map((q) => q.id),
      firstQuestion,
      lastQuestion,
      assetId: audio.assetId,
    });
  }

  return tracks;
}

export function resolveQueuePreloadTargets(
  tracks: readonly ToeicQueueTrack[],
  activeIndex: number,
  lookahead = 2,
): string[] {
  if (!tracks.length || activeIndex < 0) return [];
  const activeAsset = tracks[activeIndex]?.assetId;
  const targets: string[] = [];
  const seen = new Set<string>(activeAsset ? [activeAsset] : []);
  for (let offset = 1; offset <= lookahead; offset += 1) {
    const candidate = tracks[activeIndex + offset];
    if (!candidate?.assetId || seen.has(candidate.assetId)) continue;
    seen.add(candidate.assetId);
    targets.push(candidate.assetId);
  }
  return targets;
}
