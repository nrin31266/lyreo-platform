import type { AssessmentSessionView } from '@/features/assessment/assessment-types';
import type { CurriculumContext } from '@/navigation/routes';

export function readGrammarCurriculumStatus(
  value: unknown,
  context: CurriculumContext,
  session: AssessmentSessionView,
): 'completed' | 'pending' | 'unavailable' {
  if (
    session.status !== 'SUBMITTED' ||
    session.domain !== 'grammar' ||
    context.contentType !== 'GRAMMAR_PRACTICE'
  ) {
    return 'unavailable';
  }
  const minQuestions = context.config?.questionCount;
  if (
    typeof minQuestions === 'number' &&
    minQuestions > 0 &&
    (session.result?.total ?? session.questions.length) < minQuestions
  ) {
    return 'pending';
  }

  const path = value as {
    id?: string;
    locked?: boolean;
    sections?: {
      items?: {
        id?: string;
        contentType?: string;
        contentReferenceId?: string;
        progressStatus?: string;
      }[];
    }[];
  };
  if (!path || path.id !== context.pathId || path.locked || !Array.isArray(path.sections)) {
    return 'unavailable';
  }
  const item = path.sections
    .flatMap((section) => (Array.isArray(section.items) ? section.items : []))
    .find((candidate) => candidate.id === context.itemId);
  if (!item || item.contentType !== 'GRAMMAR_PRACTICE') {
    return 'unavailable';
  }
  if (item.progressStatus === 'COMPLETED') return 'completed';
  if (['LOCKED', 'UNLOCKED', 'IN_PROGRESS'].includes(item.progressStatus ?? '')) {
    return 'pending';
  }
  return 'unavailable';
}
