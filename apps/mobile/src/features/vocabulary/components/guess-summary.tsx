import { useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Mascot } from '@/components/ui/mascot';
import { ProgressRing } from '@/components/ui/progress-ring';
import { Text } from '@/components/ui/text';
import { feedbackKind, guessSummary } from '../guess-presentation';
import type { GuessSession } from '../practice-types';
import { GuessReveal } from './guess-reveal';
import { StudyDisclosure } from './study-shared';

export function GuessSummary({ session, onNew, onBack, audioAllowed }: { session: GuessSession; onNew: () => void; onBack: () => void; audioAllowed: boolean }) {
  const { t } = useTranslation('mobile'), summary = guessSummary(session), { fontScale } = useWindowDimensions();
  const [wrongOnly, setWrongOnly] = useState(false), [sourceId, setSourceId] = useState<string | null>(null);
  if (!summary) return null;
  const stats = session.result!.retryStats;
  const percent = stats?.firstAttemptAccuracyPercent ?? summary.accuracy;
  const feedback = session.result!.questions.filter(f => !wrongOnly || !f.correct);

  return <View className="gap-3">
    <Card padding="lg" className="items-center gap-3 rounded-2xl border-border bg-surface">
      <Mascot mood={percent >= 70 ? 'celebrate' : 'thinking'} size="sm" />
      <ProgressRing
        value={percent}
        size={84}
        tone={percent >= 70 ? 'success' : percent >= 40 ? 'primary' : 'warning'}
        accessibilityLabel={t('guessWord.summary')}
      />
      <Text variant="h2" className="text-center" accessibilityRole="header">{t('guessWord.summary')}</Text>
      <Text variant="h3" className="text-center text-primary">{t(stats ? 'guessWord.firstAccuracy' : 'guessWord.accuracy', { percent })}</Text>
      <Text variant="caption" className="text-center text-muted-foreground">{t('guessWord.total', { count: summary.total })}</Text>
      {stats ? <Text variant="caption" className="text-center">{t('guessWord.finalCorrect', { count: session.result!.correctCount, total: summary.total })}</Text> : null}
    </Card>

    {stats ? (
      <View className="flex-row flex-wrap gap-2">{([
        ['firstCorrect', stats.firstAttemptCorrectCount], ['afterRetry', stats.correctAfterRetryCount],
        ['givenUp', stats.gaveUpCount], ['unfinished', stats.unfinishedCount], ['completed', stats.completedCount],
        ['notRemembered', summary.total - session.result!.correctCount],
      ] as const).map(([key, count]) => <View key={key} className="flex-row items-center gap-2 border-b border-border py-2" style={{ width: fontScale >= 1.3 ? '100%' : '48%' }}>
        <Text className="flex-1">{t(`guessWord.stats.${key}`)}</Text><Text numeric className="font-semibold">{count}</Text>
      </View>)}</View>
    ) : <View className="flex-row flex-wrap gap-2">{(['correct', 'incorrect', 'gaveUp', 'unanswered'] as const).map(kind =>
      <View key={kind} className="flex-row items-center gap-3 border-b border-border py-2" style={{ width: fontScale >= 1.3 ? '100%' : '48%' }}><Text className="flex-1">{t(`guessWord.feedback.${kind}`)}</Text><Text numeric className="font-semibold">{summary[kind]}</Text></View>)}</View>}

    <Button className="min-h-12" labelClassName="shrink" onPress={onNew}>{t('guessWord.newSession')}</Button>
    <Button variant="outline" className="min-h-12" labelClassName="shrink" onPress={onBack}>{t('guessWord.backToContent')}</Button>

    {stats ? <StudyDisclosure title={t('guessWord.sessionDetails')}>
      {([['unassisted', stats.unassistedFirstCorrectCount], ['attempts', stats.attemptCount],
        ['wrongAttempts', stats.wrongAttemptCount], ['totalHints', stats.hintsUsed]] as const).map(([key, count]) =>
        <View key={key} className="flex-row items-center gap-3"><Text className="flex-1">{t(`guessWord.stats.${key}`)}</Text><Text numeric>{count}</Text></View>)}
      <Text variant="caption">{t('guessWord.firstHintNote')}</Text>
    </StudyDisclosure> : null}

    <Button variant="outline" labelClassName="shrink" accessibilityState={{ selected: wrongOnly }} onPress={() => { setWrongOnly(value => !value); setSourceId(null); }}>{t(wrongOnly ? 'guessWord.showAll' : 'guessWord.reviewWrong')}</Button>

    {feedback.map(f => <Card key={f.questionId} padding="sm" className="gap-2 rounded-2xl border-border bg-surface">
      <Text variant="h2" selectable>{f.correctAnswer}</Text><Text selectable>{f.prompt}</Text>
      <AlertBanner tone={f.correct ? 'success' : f.gaveUp ? 'warning' : 'info'} message={t(stats ? `guessWord.stats.${!session.questions.find(q => q.id === f.questionId)?.checked ? 'unfinished' : f.gaveUp ? 'givenUp' : session.questions.find(q => q.id === f.questionId)?.firstAttemptCorrect ? 'firstCorrect' : 'afterRetry'}` : `guessWord.feedback.${feedbackKind(f)}`)} />
      {f.learnerAnswer !== null ? <Text selectable>{t('guessWord.yourAnswer', { answer: f.learnerAnswer })}</Text> : null}
      <Text variant="caption">{t('guessWord.hintsUsed', { count: f.hintsUsed })}</Text>
      <Button variant="outline" labelClassName="shrink" className="min-h-12" onPress={() => setSourceId(id => id === f.questionId ? null : f.questionId)}>{t(sourceId === f.questionId ? 'guessWord.closeSource' : 'guessWord.chooseSense')}</Button>
      {sourceId === f.questionId ? <GuessReveal feedback={f} allowed={audioAllowed} /> : null}
    </Card>)}
    <Text variant="caption">{t('guessWord.noSrsChange')}</Text>
  </View>;
}
