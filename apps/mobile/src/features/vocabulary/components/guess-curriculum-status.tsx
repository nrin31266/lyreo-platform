import { CurriculumNextStepBar } from '@/features/curriculum/curriculum-study';
import type { CurriculumContext } from '@/navigation/routes';
import { readGuessCurriculumStatus, type CurriculumCheckSession } from '../guess-curriculum';

/** Bounded read-after-submit; does not mutate or infer Curriculum completion. */
export function GuessCurriculumStatus({ context, session }: { context: CurriculumContext; session: CurriculumCheckSession }) {
  return <CurriculumNextStepBar context={context}
    matchesOutcome={path => readGuessCurriculumStatus(path, context, session) === 'completed'} />;
}
