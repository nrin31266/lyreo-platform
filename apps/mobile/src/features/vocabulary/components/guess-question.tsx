import { useEffect, useState } from 'react';
import { AccessibilityInfo, Keyboard, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Lightbulb } from 'lucide-react-native';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { PartOfSpeechBadge } from '@/components/study/study-badges';
import { StudyPassage } from '@/components/study/study-passage';
import { cn } from '@/lib/utils';
import { AuthImage } from '@/media/auth-image';
import { feedbackKind } from '../guess-presentation';
import type { PracticeFeedback, PracticeQuestion } from '../practice-types';
import { GuessReveal } from './guess-reveal';
import { coreMediaUrl } from './study-shared';

export function GuessQuestion({ question: q, feedback, answer: initialAnswer, disabled, inputEditable, imageAllowed, audioAllowed, claimAutoplay, onHint, onCheck, onGiveUp }: {
  question: PracticeQuestion; feedback?: PracticeFeedback; answer?: string; disabled: boolean; inputEditable: boolean; imageAllowed: boolean; audioAllowed: boolean;
  onHint: () => void; onCheck: (answer: string) => void; onGiveUp: () => void;
  claimAutoplay?: (questionId: string) => boolean;
}) {
  const { t } = useTranslation('mobile'), { fontScale } = useWindowDimensions();
  const [answer, setAnswer] = useState(initialAnswer ?? ''), [showSource, setShowSource] = useState(false);
  useEffect(() => { if (q.checked) Keyboard.dismiss(); }, [q.checked]);
  // This component is keyed by question identity, never by revision/hints/draft/theme.
  useEffect(() => { if (q.hintsUsed > 0) AccessibilityInfo.announceForAccessibility(t('guessWord.hintAnnouncement', { count: q.hintsRemaining, mask: q.maskedTerm })); }, [q.hintsUsed, t]);
  const retryWrong = !q.checked && (q.wrongAttemptCount ?? 0) > 0;
  useEffect(() => { if (retryWrong) AccessibilityInfo.announceForAccessibility(t('guessWord.retryWrong')); }, [q.latestAttemptId, retryWrong, t]);
  useEffect(() => { if (feedback) AccessibilityInfo.announceForAccessibility(t(`guessWord.feedback.${feedbackKind(feedback)}`) + '. ' + t('guessWord.correctAnswer', { answer: feedback.correctAnswer })); }, [feedback?.questionId, t]);
  const image = q.imageId ? `/api/v1/vocabulary/entries/${q.entryId}/media/${q.imageId}` : null;
  const wordChunks = q.maskedTerm.split(' ');

  return <View className="gap-3">
    <Card padding="md" className="gap-3 rounded-2xl border-border bg-surface">
      <View className={fontScale >= 1.5 ? 'gap-2' : 'flex-row items-start gap-3'}>
        <View className="min-w-0 flex-1 gap-1.5">
          <PartOfSpeechBadge pos={q.pos} />
          <Text variant="h3" selectable accessibilityRole="header">{q.prompt}</Text>
          {q.secondaryPrompt && q.secondaryPrompt !== q.prompt ? <Text selectable variant="caption">{q.secondaryPrompt}</Text> : null}
        </View>
        {image && imageAllowed ? <AuthImage uri={coreMediaUrl(image)} fallbackVariant="cover" contentFit="contain" accessibilityLabel={t('guessWord.clueImage')}
          className="rounded-xl" style={{ width: 68, height: 68 }} /> : null}
      </View>

      <View className="flex-row flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <View
          testID="guess-masked-boxes"
          accessible
          accessibilityLabel={t('guessWord.maskLabel', { mask: q.maskedTerm })}
          className="flex-1 flex-row flex-wrap items-center gap-2"
        >
          {wordChunks.map((chunk, chunkIdx) => (
            <View key={chunkIdx} className="flex-row flex-wrap gap-1.5">
              {chunk.split('').map((ch, idx) => {
                const isBlank = ch === '*';
                return (
                  <View
                    key={`${chunkIdx}-${idx}`}
                    className={cn(
                      'min-w-[30px] items-center justify-center rounded-lg border px-1.5 py-1.5',
                      isBlank ? 'border-border bg-surface-subtle' : 'border-primary/40 bg-primary-subtle',
                    )}
                  >
                    <Text className={cn('text-base font-bold', isBlank ? 'text-muted-foreground' : 'text-primary')}>
                      {isBlank ? '•' : ch}
                    </Text>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
        <Text variant="caption" className="font-medium text-muted-foreground">{t('guessWord.hintsLeft', { count: q.hintsRemaining })}</Text>
      </View>
    </Card>

    {q.clozeSentence ? (
      <StudyPassage passage={q.clozeSentence} support={q.exampleVi ?? undefined} />
    ) : q.exampleVi ? <StudyPassage passage={q.exampleVi} /> : null}

    <Input label={t('guessWord.answerLabel')} value={q.checked ? feedback?.learnerAnswer ?? '' : answer} onChangeText={setAnswer} autoCapitalize="none" autoCorrect={false} spellCheck={false}
      autoComplete="off" textContentType="none" maxLength={500} editable={inputEditable && !q.checked} returnKeyType="done" submitBehavior="submit"
      onSubmitEditing={() => { if (!disabled && !q.checked && answer.trim()) onCheck(answer); }}
      placeholder={t('guessWord.answerPlaceholder')} className="min-h-12 text-base" />

    {!q.checked ? <View className="gap-2">
      <View style={{ minHeight: 36 * fontScale }}><Text variant="caption" className={retryWrong ? 'text-destructive' : 'text-muted-foreground'} accessibilityLiveRegion="polite">
        {t(retryWrong ? 'guessWord.retryWrong' : 'guessWord.retryHelp')}
      </Text></View>
      <Button className="min-h-12" labelClassName="shrink" disabled={disabled || !answer.trim()} onPress={() => onCheck(answer)}>{t('guessWord.check')}</Button>
      <View className={fontScale >= 1.5 ? 'gap-2' : 'flex-row gap-2'}>
        <Button variant="outline" className="min-h-12 flex-1" labelClassName="shrink" leftIcon={<Icon icon={Lightbulb} />} disabled={disabled || q.hintsRemaining === 0} onPress={onHint}>{t('guessWord.hint')}</Button>
        <Button variant="ghost" className="min-h-12 flex-1" labelClassName="shrink" disabled={disabled} onPress={onGiveUp}>{t('guessWord.giveUp')}</Button>
      </View>
    </View> : null}

    {feedback ? <Card padding="md" className="gap-3 rounded-2xl border-border bg-surface" testID="guess-feedback">
      <AlertBanner tone={feedback.correct ? 'success' : feedback.gaveUp ? 'warning' : 'error'} message={t(`guessWord.feedback.${feedbackKind(feedback)}`)} />
      <Text selectable variant="h2">{t('guessWord.correctAnswer', { answer: feedback.correctAnswer })}</Text>
      {feedback.learnerAnswer !== null ? <Text selectable>{t('guessWord.yourAnswer', { answer: feedback.learnerAnswer })}</Text> : null}
      <Text variant="caption">{t('guessWord.hintsUsed', { count: feedback.hintsUsed })}</Text>
      <Button variant="outline" className="min-h-12" labelClassName="shrink" onPress={() => setShowSource(value => !value)}>{t(showSource ? 'guessWord.closeSource' : 'guessWord.chooseSense')}</Button>
      {showSource || feedback.correct || feedback.gaveUp ? <GuessReveal feedback={feedback} allowed={audioAllowed} showDetails={showSource}
        claimAutoplay={feedback.correct || feedback.gaveUp ? () => claimAutoplay?.(q.id) ?? false : undefined} /> : null}
    </Card> : null}
  </View>;
}
