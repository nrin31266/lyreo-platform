import type { AssessmentFeedback, AssessmentQuestionView, AssessmentSessionView } from '@/features/assessment/assessment-types';
import type { ToeicCatalogItem } from '../toeic-types';

export const testId = '10000000-0000-4000-8000-000000000020';
export const sessionId = '10000000-0000-4000-8000-000000000021';
export const learnerId = '10000000-0000-4000-8000-000000000022';
export const questionId = (number: number) => `20000000-0000-4000-8000-${String(number).padStart(12, '0')}`;

export function question(part: number, number: number, groupId: string | null = null): AssessmentQuestionView {
  return {
    id: questionId(number), itemId: `item-${number}`, part, number, groupId,
    text: part <= 2 || part === 6 ? null : `Question text ${number} ___ .`,
    options: (part === 2 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D']).map((key) => ({ key, text: part <= 2 ? '' : `Choice ${key} ${number}` })),
    media: part <= 2 ? [{ assetId: `audio-${number}`, role: 'audio' }] : [],
    gapNumber: part === 6 ? number : null,
  };
}

export function feedback(q: AssessmentQuestionView, answer: string | null): AssessmentFeedback {
  return {
    id: q.id, itemId: q.itemId, number: q.number, part: q.part, groupId: q.groupId, gapNumber: q.gapNumber,
    answer, correctAnswer: 'C', correct: answer === 'C', explanationVi: 'A pinned explanation', translationVi: null,
    content: {
      title: q.text ?? 'This title was masked', kind: 'MCQ_SINGLE',
      correctOption: 'C', difficultyLevel: null, explanationVi: null, translationVi: null,
      answerTranslationVi: null, transcriptEn: 'M: Hello. W: See you soon!', vocabularyNote: null,
      media: q.media, options: q.options.map((option) => ({ ...option, text: option.text || `Recorded option ${option.key}` })),
    },
  };
}

export function view(questions: AssessmentQuestionView[], override: Partial<AssessmentSessionView> = {}): AssessmentSessionView {
  const now = Date.now();
  return {
    id: sessionId, catalogId: testId, domain: 'toeic', title: 'TOEIC sample test', mode: 'DRILL',
    revision: 1, status: 'OPEN', createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 86_400_000).toISOString(), answers: {}, groups: [], result: null, questions,
    ...override,
  };
}

export function complete(session: AssessmentSessionView, answers: Record<string, string>, scaled = false): AssessmentSessionView {
  const questions = session.questions.map((q) => feedback(q, answers[q.id] ?? null));
  const listening = questions.filter((q) => q.part <= 4);
  const reading = questions.filter((q) => q.part > 4);
  const correct = questions.filter((q) => q.correct).length;
  return {
    ...session, revision: session.revision + 1, answers, status: 'SUBMITTED',
    result: {
      questions, groups: session.groups, correct, total: questions.length, accuracyPercent: Math.round(correct * 100 / questions.length),
      listeningCorrect: listening.filter((q) => q.correct).length, listeningTotal: listening.length,
      readingCorrect: reading.filter((q) => q.correct).length, readingTotal: reading.length,
      listeningScaledScore: scaled ? 350 : null, readingScaledScore: scaled ? 400 : null, totalScaledScore: scaled ? 750 : null,
    },
  };
}

export const catalog: ToeicCatalogItem = {
  id: testId, title: 'TOEIC sample test', year: 2026, type: 'FULL_TEST', questionCount: 200,
  listeningDurationSeconds: 2700, readingDurationSeconds: 4500, accessMode: 'FEATURE', locked: false,
  requiredFeatureKey: 'toeic.full-access', lockReason: null,
  parts: [
    { part: 2, section: 'LISTENING', questionCount: 100, groupCount: 0, placementIds: [] },
    { part: 5, section: 'READING', questionCount: 100, groupCount: 0, placementIds: [] },
  ],
};
