import type { CurriculumContext } from '@/navigation/routes';

export type CurriculumCheckSession = {
  id: string;
  status: string;
  unitId: string | null;
  questions: ReadonlyArray<{ entryId: string }>;
};

export function readGuessCurriculumStatus(value: unknown, context: CurriculumContext, session: CurriculumCheckSession): 'completed' | 'pending' | 'unavailable' {
  if (session.status !== 'SUBMITTED' || !session.unitId || context.contentType !== 'VOCABULARY_REVIEW'
    || context.config?.entryIds?.some(id => !session.questions.some(q => q.entryId === id))) return 'unavailable';
  const path = value as { id?: string; locked?: boolean; sections?: { items?: { id?: string; contentType?: string; contentReferenceId?: string; progressStatus?: string }[] }[] };
  if (!path || path.id !== context.pathId || path.locked || !Array.isArray(path.sections)) return 'unavailable';
  const item = path.sections.flatMap(s => Array.isArray(s.items) ? s.items : []).find(i => i.id === context.itemId);
  if (!item || item.contentType !== 'VOCABULARY_REVIEW' || item.contentReferenceId !== session.unitId) return 'unavailable';
  return item.progressStatus === 'COMPLETED' ? 'completed' : ['LOCKED', 'UNLOCKED', 'IN_PROGRESS'].includes(item.progressStatus ?? '') ? 'pending' : 'unavailable';
}
