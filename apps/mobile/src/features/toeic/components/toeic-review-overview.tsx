import { FlashList } from '@shopify/flash-list';
import { Flag } from 'lucide-react-native';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { ProgressRing } from '@/components/ui/progress-ring';
import { Text } from '@/components/ui/text';
import type { AssessmentFeedback, AssessmentResult } from '@/features/assessment/assessment-types';
import { toeicPartKey } from '../toeic-presentation';
import type { buildToeicReviewModel } from '../toeic-session-model';
import { toeicAnswerLabel } from './toeic-review-card';

type MatrixRow = { key: string; part: number; questions?: AssessmentFeedback[] };
const rowKey = (row: MatrixRow) => row.key;
const rowType = (row: MatrixRow) => row.questions ? 'questions' : 'part';

export function ToeicReviewOverview({ result, model, target, flags, reviewed, canRetry = true, onFocus, onRetry, curriculum }: {
  result: AssessmentResult; model: ReturnType<typeof buildToeicReviewModel>; target?: number | null;
  flags: ReadonlySet<string>; reviewed: ReadonlySet<string>;
  canRetry?: boolean;
  onFocus: (filter: 'all' | 'missed', part?: number, id?: string) => void;
  onRetry: (selection: 'wrong' | 'weak') => void;
  curriculum?: React.ReactNode;
}) {
  const { t } = useTranslation('mobile');
  const skipped = model.questions.filter((question) => !question.answer).length;
  const wrong = result.total - result.correct - skipped;
  const total = result.totalScaledScore;
  const partialListeningScaled = total == null ? result.listeningScaledScore : null;
  const partialReadingScaled = total == null ? result.readingScaledScore : null;
  const partialScaled = partialListeningScaled ?? partialReadingScaled;
  const rows = useMemo(() => {
    const entries: MatrixRow[] = [];
    for (const [part, questions] of model.byPart) {
      entries.push({ key: `p${part}`, part });
      for (let index = 0; index < questions.length; index += 4) {
        entries.push({ key: `p${part}-${index}`, part, questions: questions.slice(index, index + 4) });
      }
    }
    return entries;
  }, [model.byPart]);
  const renderItem = useCallback(({ item }: { item: MatrixRow }) => !item.questions
    ? <Text variant="subtitle" className="pb-2 pt-3">{t(toeicPartKey(item.part))}</Text>
    : <View className="flex-row flex-wrap gap-1.5 pb-1.5">
      {item.questions.map((question) => <Pressable key={question.id} accessibilityRole="button"
        onPress={() => onFocus('all', question.part, question.id)}
        accessibilityLabel={`${t('toeic.question', { number: question.number })} · ${toeicAnswerLabel(question)}${reviewed.has(question.id) ? ` · ${t('toeic.reviewed')}` : ''}`}
        className={`min-h-11 min-w-16 flex-1 flex-row items-center justify-center gap-1 rounded-md px-1.5 py-2 ${question.correct
          ? 'bg-success-subtle' : question.answer ? 'bg-destructive-subtle' : 'bg-muted'}`}>
        <Text variant="caption" numeric>{question.number} · {toeicAnswerLabel(question)}{reviewed.has(question.id) ? ' •' : ''}</Text>
        {flags.has(question.id) && <Icon icon={Flag} size="inline" tone="warning" />}
      </Pressable>)}
      {item.questions.length < 4 ? Array.from({ length: 4 - item.questions.length }, (_v, padIndex) => (
        <View key={`pad-${padIndex}`} className="min-w-16 flex-1" />
      )) : null}
    </View>, [flags, onFocus, reviewed, t]);

  return <View className="min-h-0 flex-1"><FlashList data={rows} renderItem={renderItem} keyExtractor={rowKey} getItemType={rowType}
    ListHeaderComponent={<View className="gap-4 pb-1 pt-2">
      <Text variant="h1" accessibilityRole="header">{t('toeic.results')}</Text>
      <View className="gap-3 border-b border-border pb-3">
        {total != null ? <>
          <Text variant="h1" numeric className="text-primary">{total}/990</Text>
          <Text variant="caption">{t('toeic.estimated')}</Text>
          <View className="flex-row flex-wrap gap-4">
            {[{ label: 'toeic.listening', scaled: result.listeningScaledScore, correct: result.listeningCorrect, total: result.listeningTotal },
              { label: 'toeic.reading', scaled: result.readingScaledScore, correct: result.readingCorrect, total: result.readingTotal }].map((section) =>
              <View key={section.label} className="min-w-24 flex-1 gap-0.5">
                <Text variant="subtitle">{t(section.label as 'toeic.listening' | 'toeic.reading')}</Text>
                <Text numeric>{section.scaled}/495 · {section.correct}/{section.total}</Text>
              </View>)}
          </View>
          {target != null && target > 0 && <View className="gap-1">
            <Text numeric>{t('toeic.target', { score: target })}</Text>
            <ProgressBar value={total * 100 / target} accessibilityLabel={t('toeic.target', { score: target })} />
          </View>}
        </> : partialScaled != null ? (
          <View className="gap-1.5">
            <Text variant="subtitle">
              {t(partialListeningScaled != null ? 'toeic.listeningScaledOnly' : 'toeic.readingScaledOnly')}
            </Text>
            <Text variant="h1" numeric className="text-primary">{partialScaled}/495</Text>
            <Text variant="caption" numeric>
              {`${t('toeic.estimated')} · ${result.correct}/${result.total} (${result.accuracyPercent}%)`}
            </Text>
          </View>
        ) : <ProgressRing value={result.accuracyPercent} size={64} />}
        <View className="flex-row flex-wrap gap-x-4 gap-y-2">
          {[
            { label: 'correct', count: result.correct }, { label: 'wrong', count: wrong },
            { label: 'skipped', count: skipped }, { label: 'flagged', count: flags.size },
          ].map(({ label, count }) => <Text key={label} variant="caption" numeric>
            <Text className="font-semibold">{count}</Text>{' '}{t(`toeic.${label as 'correct' | 'wrong' | 'skipped' | 'flagged'}`)}
          </Text>)}
        </View>
      </View>
      {curriculum}
      <Button variant={curriculum ? 'outline' : 'default'} onPress={() => onFocus(wrong + skipped > 0 ? 'missed' : 'all')}>
        {wrong + skipped > 0
          ? t('toeic.reviewMissed', { count: wrong + skipped })
          : t('toeic.reviewAll', { count: result.total })}
      </Button>
      {wrong + skipped > 0 && <View className="flex-row flex-wrap gap-x-1">
        <Button size="sm" variant="ghost" className="min-h-12" onPress={() => onFocus('all')}>{t('toeic.reviewAll', { count: result.total })}</Button>
        {canRetry ? <Button size="sm" variant="ghost" className="min-h-12" onPress={() => onRetry('wrong')}>{t('toeic.retryWrong')}</Button> : null}
        {canRetry && model.weakParts.length > 0 && <Button size="sm" variant="ghost" className="min-h-12" onPress={() => onRetry('weak')}>{t('toeic.retryWeak')}</Button>}
      </View>}
      <View className="gap-2">
        <Text variant="h3">{t('toeic.partScores')}</Text>
        {model.partScores.map(({ part, correct, total: count, accuracyPercent }) =>
          <Pressable key={part} accessibilityRole="button" onPress={() => onFocus('all', part)} className="min-h-12 justify-center gap-1">
            <View className="flex-row items-center justify-between gap-2">
              <Text className="flex-1">{t(toeicPartKey(part))}</Text>
              <Text numeric>{correct}/{count} · {accuracyPercent}%</Text>
            </View>
            <ProgressBar value={accuracyPercent} tone={accuracyPercent >= 70 ? 'success' : 'warning'} />
          </Pressable>)}
      </View>
      <Text variant="h3">{t('toeic.answerKey')}</Text>
    </View>}
    ListFooterComponent={<View className="h-5" />}
  /></View>;
}
