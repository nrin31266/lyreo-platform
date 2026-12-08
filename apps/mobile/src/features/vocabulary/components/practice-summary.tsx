import { RotateCcw, Shuffle } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Mascot, type MascotMood } from '@/components/ui/mascot';
import { ProgressRing } from '@/components/ui/progress-ring';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatTile } from '@/components/ui/stat-tile';
import { Text } from '@/components/ui/text';
import type { CurriculumContext } from '@/navigation/routes';
import { SaveWordButton } from '../save-word-button';
import type { StandardPracticeSession } from '../study-practice-types';
import { GuessCurriculumStatus } from './guess-curriculum-status';

function bandForAccuracy(accuracy: number): {
  mood: MascotMood;
  ringTone: 'success' | 'primary' | 'warning';
  key:
    | 'vocabularyPractice.summaryBandExcellent'
    | 'vocabularyPractice.summaryBandGood'
    | 'vocabularyPractice.summaryBandProgress'
    | 'vocabularyPractice.summaryBandKeepGoing';
} {
  if (accuracy >= 90) {
    return { mood: 'trophy', ringTone: 'success', key: 'vocabularyPractice.summaryBandExcellent' };
  }
  if (accuracy >= 70) {
    return { mood: 'celebrate', ringTone: 'success', key: 'vocabularyPractice.summaryBandGood' };
  }
  if (accuracy >= 50) {
    return { mood: 'flexing', ringTone: 'primary', key: 'vocabularyPractice.summaryBandProgress' };
  }
  return { mood: 'coffee-study', ringTone: 'warning', key: 'vocabularyPractice.summaryBandKeepGoing' };
}

export function PracticeSummary({
  session,
  curriculumContext,
  onRetryWrong,
  onSwitchMode,
  onNewSession,
  onBack,
}: {
  session: StandardPracticeSession;
  curriculumContext?: CurriculumContext;
  onRetryWrong: (entryIds: string[]) => void;
  onSwitchMode: () => void;
  onNewSession: () => void;
  onBack: () => void;
}) {
  const { t } = useTranslation('mobile');
  const [filter, setFilter] = useState<'all' | 'wrong'>('all');

  const result = session.result;
  if (!result) return null;

  const wrongQuestions = result.questions.filter((q) => !q.correct);
  const wrongEntryIds = [...new Set(wrongQuestions.map((q) => q.entryId))];
  const gaveUpCount = result.questions.filter((q) => q.gaveUp).length;
  const unansweredCount = result.questions.filter((q) => !q.gaveUp && q.learnerAnswer === null).length;
  const wrongOnlyCount = Math.max(0, result.totalCount - result.correctCount - unansweredCount);
  const band = bandForAccuracy(result.accuracyPercent);

  const visibleItems = filter === 'wrong' ? wrongQuestions : result.questions;

  return (
    <View className="gap-4 pb-8">
      {curriculumContext ? (
        <GuessCurriculumStatus context={curriculumContext} session={session} />
      ) : null}

      <Card padding="lg" className="items-center gap-3 rounded-2xl border-border bg-surface">
        <Mascot mood={band.mood} size="sm" />
        <ProgressRing
          value={result.accuracyPercent}
          size={88}
          tone={band.ringTone}
          accessibilityLabel={t('vocabularyPractice.summaryTitle')}
        />
        <Text variant="h2" className="text-center" accessibilityRole="header">
          {t('vocabularyPractice.summaryTitle')}
        </Text>
        <Text variant="caption" className="text-center text-muted-foreground">
          {t(band.key)}
        </Text>
      </Card>

      <View className="flex-row gap-2">
        <StatTile
          label={t('vocabularyPractice.statCorrect')}
          value={String(result.correctCount)}
          className="flex-1 border-success/30 bg-success-subtle"
        />
        <StatTile
          label={t('vocabularyPractice.statWrong')}
          value={String(wrongOnlyCount)}
          className="flex-1 border-destructive/30 bg-destructive-subtle"
        />
        <StatTile
          label={t('vocabularyPractice.statUnanswered')}
          value={String(unansweredCount + (gaveUpCount > 0 ? 0 : 0))}
          className="flex-1 border-warning/30 bg-warning-subtle"
        />
      </View>

      <View className="gap-2">
        {wrongEntryIds.length > 0 ? (
          <Button
            leftIcon={<Icon icon={RotateCcw} size="inline" tone="primaryForeground" />}
            onPress={() => onRetryWrong(wrongEntryIds)}
          >
            {t('vocabularyPractice.retryWrongWords', { count: wrongEntryIds.length })}
          </Button>
        ) : null}
        <View className="flex-row gap-2">
          <Button
            variant="outline"
            className="flex-1"
            leftIcon={<Icon icon={Shuffle} size="inline" tone="primary" />}
            onPress={onSwitchMode}
          >
            {t('vocabularyPractice.tryAnotherMode')}
          </Button>
          <Button variant="outline" className="flex-1" onPress={onNewSession}>
            {t('vocabularyPractice.newSession')}
          </Button>
        </View>
        <Button variant="ghost" onPress={onBack}>
          {t('vocabularyPractice.backToContent')}
        </Button>
      </View>

      <AlertBanner tone="info" message={t('vocabularyPractice.noSrsNote')} />

      <SegmentedControl
        value={filter}
        onValueChange={setFilter}
        options={[
          { value: 'all', label: t('vocabularyPractice.filterAll', { count: result.questions.length }) },
          { value: 'wrong', label: t('vocabularyPractice.filterWrong', { count: wrongQuestions.length }) },
        ]}
      />

      <View className="gap-2.5">
        {visibleItems.map((item) => {
          const matchedQuestion = session.questions.find((q) => q.id === item.questionId);
          return (
            <Card key={item.questionId} padding="sm" className="gap-2 rounded-2xl border-border bg-surface">
              <View className="flex-row items-start justify-between gap-2">
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text variant="h3" className="font-bold" selectable>
                    {item.baseTerm || item.correctAnswer}
                  </Text>
                  <Text variant="caption" className="text-muted-foreground" selectable>
                    {item.prompt}
                  </Text>
                </View>
                <Badge
                  label={t(
                    item.correct
                      ? 'vocabularyPractice.correctBadge'
                      : item.gaveUp
                        ? 'vocabularyPractice.gaveUpBadge'
                        : item.learnerAnswer === null
                          ? 'vocabularyPractice.unansweredBadge'
                          : 'vocabularyPractice.wrongBadge',
                  )}
                  tone={item.correct ? 'success' : item.gaveUp ? 'warning' : 'destructive'}
                />
              </View>
              {!item.correct && item.learnerAnswer !== null ? (
                <Text variant="caption" className="text-destructive">
                  {t('vocabularyPractice.yourAnswerWas', { answer: item.learnerAnswer })}
                </Text>
              ) : null}
              <View className="flex-row items-center justify-between gap-2 pt-1">
                <Text variant="caption" className="flex-1 font-semibold text-success">
                  {t('vocabularyPractice.correctAnswerIs', { answer: item.correctAnswer })}
                </Text>
                <SaveWordButton
                  item={{
                    sourceEntryId: item.entryId,
                    senseIndex: 0,
                    sourceContextType: 'VOCABULARY',
                    ...(item.unitId ? { sourceContextId: item.unitId } : {}),
                    term: item.baseTerm || item.correctAnswer,
                    ...(matchedQuestion?.pos ? { partOfSpeech: matchedQuestion.pos } : {}),
                    ...(matchedQuestion?.secondaryPrompt ? { meaningVi: matchedQuestion.secondaryPrompt } : {}),
                  }}
                  size="sm"
                />
              </View>
            </Card>
          );
        })}
      </View>
    </View>
  );
}
