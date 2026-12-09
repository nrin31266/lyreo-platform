import type {
  AssessmentFeedback, AssessmentGroupView, AssessmentMedia, AssessmentQuestionView, AssessmentSessionView,
} from '@/features/assessment/assessment-types';
import type { CurriculumContext } from '@/navigation/routes';
import type { ToeicStep } from './toeic-types';

export function uniqueMedia(media: AssessmentMedia[]) {
  return [...new Map(media.map((item) => [item.assetId, item])).values()];
}

export function buildToeicSteps(questions: AssessmentQuestionView[], groups: AssessmentGroupView[]): ToeicStep[] {
  const byGroup = new Map(groups.map((group) => [group.id, group]));
  const steps = new Map<string, ToeicStep>();
  for (const question of [...questions].sort((a, b) => a.number - b.number)) {
    const group = question.groupId && [3, 4, 6, 7].includes(question.part) ? byGroup.get(question.groupId) : undefined;
    const id = group?.id ?? question.id;
    const groupMedia = group?.media ?? [];
    const step = steps.get(id) ?? { id, group, part: question.part, questions: [], media: groupMedia };
    step.questions.push({ ...question, media: question.media.filter((asset) => !groupMedia.some((shared) => shared.assetId === asset.assetId)) });
    step.media = uniqueMedia([...step.media, ...question.media]);
    steps.set(id, step);
  }
  return [...steps.values()];
}

export function buildToeicReviewModel(result: AssessmentSessionView['result']) {
  const questions = [...(result?.questions ?? [])].sort((a, b) => a.number - b.number);
  const groups = new Map(result?.groups.map((group) => [group.id, group]));
  const byPart = new Map<number, AssessmentFeedback[]>();
  for (const question of questions) {
    const part = byPart.get(question.part) ?? [];
    part.push(question);
    byPart.set(question.part, part);
  }
  const partScores = [...byPart].map(([part, items]) => {
    const correct = items.filter((item) => item.correct).length;
    return { part, correct, total: items.length, accuracyPercent: Math.round(correct * 100 / items.length) };
  });
  return { questions, groups, byPart, partScores, weakParts: partScores.filter((score) => score.correct * 100 < score.total * 70).map(({ part }) => part) };
}

export function expandWrongPlacementsToCompleteGroups(result: AssessmentSessionView['result']) {
  const questions = result?.questions ?? [];
  const groups = new Set(questions.filter((question) => !question.correct && question.groupId).map((question) => question.groupId));
  return questions.filter((question) => !question.correct || (question.groupId && groups.has(question.groupId))).map((question) => question.id);
}

export function resolveNextStepMediaAssets(steps: ToeicStep[], index: number): string[] {
  return uniqueMedia(steps.slice(index + 1, index + 4).flatMap((step) => step.media))
    .filter((asset) => asset.role === 'audio').slice(0, 3).map((asset) => asset.assetId);
}

export function resolveToeicCurriculumStatus(context: CurriculumContext, session: AssessmentSessionView) {
  const parts = new Set(session.result?.questions.map((question) => question.part));
  const modeMatches = (context.contentType === 'TOEIC_DRILL' && session.mode === 'DRILL')
    || (context.contentType === 'TOEIC_TEST' && session.mode === 'FULL_TEST');
  return session.status === 'SUBMITTED' && session.domain === 'toeic' && modeMatches
    && Boolean(session.result) && (session.result?.total ?? 0) >= (context.config?.questionCount ?? 0)
    && (context.config?.parts ?? []).every((part) => parts.has(part));
}

export function splitTranscript(text: string) {
  return text.split(/\r?\n|\s+(?=(?:M|W|Man|Woman)\s*:)/i).map((line) => line.trim()).filter(Boolean);
}
