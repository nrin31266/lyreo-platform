import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { QuestionGrid } from '@/components/study/question-grid';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import type { AssessmentFeedback, AssessmentQuestionView } from '../assessment-types';

type AssessmentQuestionSheetProps = {
  open: boolean;
  onClose: () => void;
  questions: ReadonlyArray<AssessmentQuestionView>;
  currentQuestionId: string;
  answers: Readonly<Record<string, string>>;
  flaggedIds: ReadonlySet<string>;
  checkedFeedbackById?: Readonly<Record<string, AssessmentFeedback>>;
  onSelectQuestion: (questionId: string) => void;
};

export function AssessmentQuestionSheet({
  open,
  onClose,
  questions,
  currentQuestionId,
  answers,
  flaggedIds,
  checkedFeedbackById,
  onSelectQuestion,
}: AssessmentQuestionSheetProps) {
  const { t } = useTranslation(['mobile', 'common']);

  const answeredCount = useMemo(
    () => questions.filter((q) => Boolean(answers[q.id])).length,
    [answers, questions],
  );

  const gridItems = useMemo(
    () =>
      questions.map((question, index) => {
        const displayNumber = String(question.number > 0 ? question.number : index + 1);
        const answered = Boolean(answers[question.id]);
        const flagged = flaggedIds.has(question.id);
        const feedback = checkedFeedbackById?.[question.id];
        return {
          id: question.id,
          number: displayNumber,
          answered,
          flagged,
          status: feedback ? (feedback.correct ? ('correct' as const) : ('wrong' as const)) : undefined,
          accessibilityLabel: t('assessment.questionJumpItemA11y', {
            number: displayNumber,
            status: answered ? t('assessment.answered') : t('assessment.unanswered'),
            flagged: flagged ? t('assessment.flagged') : '',
          }).trim(),
        };
      }),
    [answers, checkedFeedbackById, flaggedIds, questions, t],
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('assessment.questionNavigatorTitle')}
      closeLabel={t('common:actions.close')}
    >
      <View className="gap-4 pb-2">
        <View className="flex-row flex-wrap items-center justify-between gap-2 rounded-md bg-muted px-3 py-2">
          <Text variant="caption" numeric className="font-medium text-foreground">
            {t('assessment.answeredSummary', {
              answered: answeredCount,
              total: questions.length,
            })}
          </Text>
          <Text variant="caption" numeric>
            {t('assessment.flaggedSummary', { count: flaggedIds.size })}
          </Text>
        </View>

        <QuestionGrid
          title={t('assessment.tapToJump')}
          currentId={currentQuestionId}
          questions={gridItems}
          onQuestionPress={(id) => {
            onSelectQuestion(id);
            onClose();
          }}
        />
      </View>
    </Sheet>
  );
}
