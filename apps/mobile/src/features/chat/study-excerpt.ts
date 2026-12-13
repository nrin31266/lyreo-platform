import type { AssessmentFeedback } from '@/features/assessment/assessment-types';
import { senseDefinition, type senseGroups } from '@/features/lexicon/presentation';
import type { ReadingMode } from '@/features/lexicon/types';

// Only the active dictionary mode's meanings are visible. A deep-linked sense
// from a different mode must not override the one the learner can now read.
export function dictionaryExcerpt(groups: ReturnType<typeof senseGroups>, mode: ReadingMode, senseId?: string) {
  const focus = senseId ? groups.flatMap(group => group.senses).find(sense => sense.id === senseId) : undefined;
  const sense = focus ?? groups[0]?.senses[0];
  return sense ? senseDefinition(sense, mode) ?? undefined : undefined;
}

// This builder only accepts the post-answer feedback DTO. Tutor receives no
// learner selections, IDs, hidden media paths or raw metadata.
export function reviewExcerpt(feedback: AssessmentFeedback, evidence?: string | null) {
  const { content, correctAnswer } = feedback;
  const options = content.options.map(({ key, text }) =>
    [key === (correctAnswer ?? content.correctOption) ? '✓' : '', key, text?.trim()].filter(Boolean).join(' '));
  const lines = [content.title, options.join(' | '), content.transcriptEn, evidence,
    feedback.explanationVi ?? content.explanationVi];
  return [...new Set(lines.map(line => line?.trim()).filter(Boolean))].join('\n');
}
