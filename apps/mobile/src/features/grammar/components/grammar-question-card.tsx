import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Languages,
  Lightbulb,
  XCircle,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { ChoiceRow, type ChoiceRowState } from '@/components/study/choice-row';
import { Button } from '@/components/ui/button';
import { Divider } from '@/components/ui/divider';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import type {
  AssessmentFeedback,
  AssessmentQuestionView,
} from '@/features/assessment/assessment-types';
import { formatStudyText } from '@/lib/format-study-text';
import { GrammarStemText } from './grammar-stem-text';

export type GrammarQuestionCardProps = {
  question: AssessmentQuestionView;
  selectedOptionKey?: string | null;
  selectedOptionText?: string | null;
  checkedFeedback?: AssessmentFeedback | null;
  isChecking?: boolean;
  disabled?: boolean;
  reducedMotion: boolean;
  onSelectOption: (questionId: string, optionKey: string) => void;
  onOpenLexicon?: () => void;
};

/**
 * Interactive single-question card with live blank preview and optional instant-check feedback.
 */
export function GrammarQuestionCard({
  question,
  selectedOptionKey,
  selectedOptionText,
  checkedFeedback,
  isChecking = false,
  disabled = false,
  reducedMotion,
  onSelectOption,
  onOpenLexicon,
}: GrammarQuestionCardProps) {
  const { t } = useTranslation('mobile');
  const [detailsOpen, setDetailsOpen] = useState(false);

  useEffect(() => {
    setDetailsOpen(false);
  }, [question.id]);

  const isChecked = Boolean(checkedFeedback);
  const correctOptionText =
    checkedFeedback?.content.options.find((opt) => opt.key === checkedFeedback.correctAnswer)?.text ??
    question.options.find((opt) => opt.key === checkedFeedback?.correctAnswer)?.text ??
    null;
  const stemFill = isChecked ? correctOptionText : selectedOptionText;

  const explanationVi =
    formatStudyText(checkedFeedback?.explanationVi ?? checkedFeedback?.content.explanationVi) || null;
  const translationVi =
    formatStudyText(checkedFeedback?.translationVi ?? checkedFeedback?.content.translationVi) || null;
  const combinedTranslationVi = checkedFeedback?.content.combinedTranslationVi ?? null;
  const answerTranslationVi = checkedFeedback?.content.answerTranslationVi ?? null;
  const vocabularyNote = checkedFeedback?.content.vocabularyNote ?? null;
  const hasExtraDetails = Boolean(
    combinedTranslationVi || answerTranslationVi || vocabularyNote,
  );

  const entering =
    !reducedMotion && typeof FadeIn?.duration === 'function'
      ? FadeIn.duration(160)
      : undefined;

  return (
    <Animated.View key={question.id} entering={entering} className="gap-4">
      <View className="rounded-lg border border-border bg-surface p-4">
        <GrammarStemText
          text={question.text ?? ''}
          filledText={stemFill}
          mode={isChecked ? 'review' : 'quiz'}
          variant="h3"
        />
      </View>

      <View className="gap-2.5">
        {question.options.map((option) => {
          let rowState: ChoiceRowState = 'default';
          if (checkedFeedback) {
            if (option.key === checkedFeedback.correctAnswer) {
              rowState = 'correct';
            } else if (
              option.key === checkedFeedback.answer &&
              !checkedFeedback.correct
            ) {
              rowState = 'wrong';
            }
          }
          return (
            <ChoiceRow
              key={option.key}
              marker={option.key}
              label={option.text}
              selected={selectedOptionKey === option.key}
              state={rowState}
              disabled={disabled || isChecked || isChecking}
              onPress={() => onSelectOption(question.id, option.key)}
            />
          );
        })}
      </View>

      {checkedFeedback ? (
        <Animated.View
          entering={entering}
          className="gap-3 rounded-lg border border-border bg-surface p-4"
        >
          <View className="flex-row items-center gap-2">
            <Icon
              icon={checkedFeedback.correct ? CheckCircle2 : XCircle}
              tone={checkedFeedback.correct ? 'success' : 'destructive'}
              accessible={false}
              importantForAccessibility="no"
            />
            <Text
              variant="subtitle"
              className={
                checkedFeedback.correct
                  ? 'text-success-subtle-foreground'
                  : 'text-destructive-subtle-foreground'
              }
            >
              {checkedFeedback.correct
                ? t('grammar.instant.correctBanner')
                : t('grammar.instant.wrongBanner', {
                    answer: checkedFeedback.correctAnswer ?? '',
                  })}
            </Text>
          </View>

          {explanationVi ? (
            <View className="gap-1.5 rounded-xl bg-primary-subtle p-3.5">
              <View className="flex-row items-center gap-1.5">
                <Icon
                  icon={Lightbulb}
                  size="inline"
                  tone="primary"
                  accessible={false}
                  importantForAccessibility="no"
                />
                <Text variant="caption" className="font-semibold text-primary-subtle-foreground">
                  {t('grammar.review.explanationTitle')}
                </Text>
              </View>
              <Text variant="body" className="leading-6 text-primary-subtle-foreground">
                {explanationVi}
              </Text>
            </View>
          ) : null}

          {translationVi ? (
            <View className="gap-1 rounded-xl bg-muted p-3.5">
              <View className="flex-row items-center gap-1.5">
                <Icon
                  icon={Languages}
                  size="inline"
                  tone="muted"
                  accessible={false}
                  importantForAccessibility="no"
                />
                <Text variant="caption" className="font-semibold text-foreground">
                  {t('grammar.review.translationTitle')}
                </Text>
              </View>
              <Text variant="body" className="leading-6 text-foreground">
                {translationVi}
              </Text>
            </View>
          ) : null}

          {hasExtraDetails ? (
            <View className="gap-2.5">
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: detailsOpen }}
                onPress={() => setDetailsOpen((prev) => !prev)}
                className="flex-row items-center justify-between rounded-xl border border-border px-3 py-2.5 active:opacity-75"
              >
                <Text variant="caption" className="font-semibold text-primary">
                  {t('grammar.instant.moreDetails')}
                </Text>
                <Icon
                  icon={detailsOpen ? ChevronUp : ChevronDown}
                  size="inline"
                  tone="primary"
                  accessible={false}
                  importantForAccessibility="no"
                />
              </Pressable>

              {detailsOpen ? (
                <View className="gap-2.5 rounded-xl bg-background p-3">
                  {answerTranslationVi ? (
                    <View className="gap-1">
                      <Text variant="caption" className="font-semibold text-foreground">
                        {t('grammar.review.answerTranslationTitle')}
                      </Text>
                      <Text variant="body" className="leading-6 text-foreground">
                        {answerTranslationVi}
                      </Text>
                    </View>
                  ) : null}
                  {answerTranslationVi && combinedTranslationVi ? <Divider /> : null}
                  {combinedTranslationVi ? (
                    <View className="gap-1">
                      <Text variant="caption" className="font-semibold text-foreground">
                        {t('grammar.review.combinedTranslationTitle')}
                      </Text>
                      <Text variant="body" className="leading-6 text-foreground">
                        {combinedTranslationVi}
                      </Text>
                    </View>
                  ) : null}
                  {(answerTranslationVi || combinedTranslationVi) && vocabularyNote ? (
                    <Divider />
                  ) : null}
                  {vocabularyNote ? (
                    <View className="gap-1.5">
                      <Text variant="caption" className="font-semibold text-foreground">
                        {t('grammar.review.vocabularyNoteTitle')}
                      </Text>
                      <Text variant="body" className="leading-6 text-foreground">
                        {vocabularyNote}
                      </Text>
                    </View>
                  ) : null}
                  {onOpenLexicon ? (
                    <View className="flex-row pt-1">
                      <Button
                        size="sm"
                        variant="outline"
                        leftIcon={<Icon icon={BookOpen} size="inline" tone="primary" />}
                        onPress={onOpenLexicon}
                      >
                        {t('grammar.review.openLexicon')}
                      </Button>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>
          ) : null}
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}
