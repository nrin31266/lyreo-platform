import { useEffect, useState } from 'react';
import { AccessibilityInfo, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Lightbulb } from 'lucide-react-native';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { Icon } from '@/components/ui/icon';
import { AlertBanner } from '@/components/ui/alert-banner';
import { AuthImage } from '@/media/auth-image';
import { coreMediaUrl } from './study-shared';
import { feedbackKind } from '../guess-presentation';
import type { PracticeQuestion, PracticeFeedback } from '../practice-types';
import { GuessReveal } from './guess-reveal';

export function GuessQuestion({ question: q, feedback, answer: initialAnswer, disabled, inputEditable, imageAllowed, audioAllowed, onHint, onCheck, onGiveUp }: {
  question: PracticeQuestion; feedback?: PracticeFeedback; answer?: string; disabled: boolean; inputEditable: boolean; imageAllowed: boolean; audioAllowed: boolean;
  onHint: () => void; onCheck: (answer: string) => void; onGiveUp: () => void;
}) {
  const { t } = useTranslation('mobile'), { fontScale } = useWindowDimensions();
  const [answer, setAnswer] = useState(initialAnswer ?? ''), [showSource, setShowSource] = useState(false);
  // This component is keyed by question identity, never by revision/hints/draft/theme.
  useEffect(() => { if (q.hintsUsed > 0) AccessibilityInfo.announceForAccessibility(t('guessWord.hintAnnouncement', { count: q.hintsRemaining, mask: q.maskedTerm })); }, [q.hintsUsed, t]);
  useEffect(() => { if (feedback) AccessibilityInfo.announceForAccessibility(t(`guessWord.feedback.${feedbackKind(feedback)}`) + '. ' + t('guessWord.correctAnswer', { answer: feedback.correctAnswer })); }, [feedback?.questionId, t]);
  const image = q.imageId ? `/api/v1/vocabulary/entries/${q.entryId}/media/${q.imageId}` : null;
  return <View className="gap-3">
    <View className={fontScale >= 1.5 ? 'gap-2' : 'flex-row items-start gap-3'}>
      <View className="min-w-0 flex-1 gap-2"><Text variant="caption">{q.pos}</Text><Text variant="h2" selectable accessibilityRole="header">{q.prompt}</Text>
        {q.secondaryPrompt && q.secondaryPrompt !== q.prompt ? <Text selectable variant="caption">{q.secondaryPrompt}</Text> : null}</View>
      {image && imageAllowed ? <AuthImage uri={coreMediaUrl(image)} fallbackVariant="cover" contentFit="contain" accessibilityLabel={t('guessWord.clueImage')}
        style={{ width: 80, height: 80 }} /> : null}
    </View>
    <View className="gap-2 rounded-xl bg-secondary px-4 py-3"><Text variant="h1" className="text-center" selectable accessibilityLabel={t('guessWord.maskLabel', { mask: q.maskedTerm })}>{q.maskedTerm}</Text>
      <Text variant="caption" className="text-center">{t('guessWord.hintsLeft', { count: q.hintsRemaining })}</Text></View>
    {q.clozeSentence ? <View className="gap-1"><Text selectable>{q.clozeSentence}</Text>{q.exampleVi ? <Text variant="caption" selectable>{q.exampleVi}</Text> : null}</View> : q.exampleVi ? <Text selectable>{q.exampleVi}</Text> : null}
    <Input label={t('guessWord.answerLabel')} value={q.checked ? feedback?.learnerAnswer ?? '' : answer} onChangeText={setAnswer} autoCapitalize="none" autoCorrect={false} spellCheck={false}
      autoComplete="off" textContentType="none" maxLength={500} editable={inputEditable && !q.checked} returnKeyType="done"
      onSubmitEditing={() => { if (!disabled && !q.checked && answer.trim()) onCheck(answer); }}
      placeholder={t('guessWord.answerPlaceholder')} className="min-h-12 text-base" />
    {!q.checked ? <View className="gap-2">
      <Button className="min-h-12" labelClassName="shrink" disabled={disabled || !answer.trim()} onPress={() => onCheck(answer)}>{t('guessWord.check')}</Button>
      <View className={fontScale >= 1.5 ? 'gap-2' : 'flex-row gap-2'}>
        <Button variant="outline" className="min-h-12 flex-1" labelClassName="shrink" leftIcon={<Icon icon={Lightbulb} size={18} />} disabled={disabled || q.hintsRemaining === 0} onPress={onHint}>{t('guessWord.hint')}</Button>
        <Button variant="ghost" className="min-h-12 flex-1" labelClassName="shrink" disabled={disabled} onPress={onGiveUp}>{t('guessWord.giveUp')}</Button>
      </View>
    </View> : null}
    {feedback ? <View className="gap-3" testID="guess-feedback">
      <AlertBanner tone={feedback.correct ? 'success' : feedback.gaveUp ? 'warning' : 'error'} message={t(`guessWord.feedback.${feedbackKind(feedback)}`)} />
      <Text selectable variant="h2">{t('guessWord.correctAnswer', { answer: feedback.correctAnswer })}</Text>
      {feedback.learnerAnswer !== null ? <Text selectable>{t('guessWord.yourAnswer', { answer: feedback.learnerAnswer })}</Text> : null}
      <Text variant="caption">{t('guessWord.hintsUsed', { count: feedback.hintsUsed })}</Text>
      <Button variant="outline" className="min-h-12" labelClassName="shrink" onPress={() => setShowSource(value => !value)}>{t(showSource ? 'guessWord.closeSource' : 'guessWord.chooseSense')}</Button>
      {showSource ? <GuessReveal feedback={feedback} allowed={audioAllowed} /> : null}
    </View> : null}
  </View>;
}
