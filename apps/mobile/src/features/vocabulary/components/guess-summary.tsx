import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/ui/text';
import { Button } from '@/components/ui/button';
import { Mascot } from '@/components/ui/mascot';
import { AlertBanner } from '@/components/ui/alert-banner';
import { feedbackKind, guessSummary } from '../guess-presentation';
import type { GuessSession } from '../practice-types';
import { GuessReveal } from './guess-reveal';

export function GuessSummary({ session, onNew, onBack, audioAllowed }: { session: GuessSession; onNew: () => void; onBack: () => void; audioAllowed: boolean }) {
  const { t } = useTranslation('mobile'), summary = guessSummary(session);
  const [wrongOnly, setWrongOnly] = useState(false), [sourceId, setSourceId] = useState<string | null>(null);
  if (!summary) return null;
  const feedback = session.result!.questions.filter(f => !wrongOnly || !f.correct);
  return <View className="gap-4">
    <View className="flex-row items-center gap-3"><Mascot mood="celebrate" size="md" /><Text variant="h1" className="flex-1" accessibilityRole="header">{t('guessWord.summary')}</Text></View>
    <Text variant="h2">{t('guessWord.accuracy', { percent: summary.accuracy })}</Text>
    <Text>{t('guessWord.total', { count: summary.total })}</Text>
    <View className="gap-2">{(['correct', 'incorrect', 'gaveUp', 'unanswered'] as const).map(kind =>
      <View key={kind} className="flex-row gap-3"><Text className="flex-1">{t(`guessWord.feedback.${kind}`)}</Text><Text>{summary[kind]}</Text></View>)}</View>
    <Button variant="outline" labelClassName="shrink" accessibilityState={{ selected: wrongOnly }} onPress={() => { setWrongOnly(value => !value); setSourceId(null); }}>{t(wrongOnly ? 'guessWord.showAll' : 'guessWord.reviewWrong')}</Button>
    {feedback.map(f => <View key={f.questionId} className="gap-2 border-t border-border py-3">
      <Text variant="h2" selectable>{f.correctAnswer}</Text><Text selectable>{f.prompt}</Text>
      <AlertBanner tone={f.correct ? 'success' : f.gaveUp ? 'warning' : 'info'} message={t(`guessWord.feedback.${feedbackKind(f)}`)} />
      {f.learnerAnswer !== null ? <Text selectable>{t('guessWord.yourAnswer', { answer: f.learnerAnswer })}</Text> : null}
      <Text variant="caption">{t('guessWord.hintsUsed', { count: f.hintsUsed })}</Text>
      <Button variant="outline" labelClassName="shrink" className="min-h-12" onPress={() => setSourceId(id => id === f.questionId ? null : f.questionId)}>{t(sourceId === f.questionId ? 'guessWord.closeSource' : 'guessWord.chooseSense')}</Button>
      {sourceId === f.questionId ? <GuessReveal feedback={f} allowed={audioAllowed} /> : null}
    </View>)}
    <Text variant="caption">{t('guessWord.noSrsChange')}</Text>
    <Button className="min-h-12" labelClassName="shrink" onPress={onNew}>{t('guessWord.newSession')}</Button>
    <Button variant="outline" className="min-h-12" labelClassName="shrink" onPress={onBack}>{t('guessWord.backToContent')}</Button>
  </View>;
}
