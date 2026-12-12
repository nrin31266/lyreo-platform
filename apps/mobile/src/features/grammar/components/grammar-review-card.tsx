import { useRouter } from 'expo-router';
import {
  BookOpen,
  CheckCircle2,
  Languages,
  Lightbulb,
  MinusCircle,
  XCircle,
} from 'lucide-react-native';
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Divider } from '@/components/ui/divider';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import type { AssessmentFeedback } from '@/features/assessment/assessment-types';
import { DifficultyLevelBadge } from '@/features/assessment/components/difficulty-level-badge';
import { AskAiTrigger, type AskAiContext } from '@/features/chat/ask-ai-trigger';
import { useTutorLauncher } from '@/features/chat/tutor-launcher';
import { SaveWordButton } from '@/features/vocabulary/save-word-button';
import { vocabularyNoteEntries } from '@/features/vocabulary/vocabulary-note';
import { formatStudyText } from '@/lib/format-study-text';
import { cn } from '@/lib/utils';
import { buildLexiconSearchRoute } from '@/navigation/routes';
import { buildGrammarAskAiContext } from '../grammar-presentation';
import { GrammarStemText } from './grammar-stem-text';

type GrammarReviewCardProps = {
  feedback: AssessmentFeedback;
  sessionTitle?: string;
  onAskAi?: (context: AskAiContext) => void;
};

export const GrammarReviewCard = memo(function GrammarReviewCard({
  feedback,
  sessionTitle,
  onAskAi,
}: GrammarReviewCardProps) {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const tutor = useTutorLauncher();
  const launchTutor = onAskAi ?? tutor;
  const { content } = feedback;
  const skipped = !feedback.answer;

  const statusBadge = useMemo(() => {
    if (feedback.correct) {
      return {
        tone: 'success' as const,
        label: t('grammar.review.correct'),
        icon: CheckCircle2,
        iconTone: 'success' as const,
      };
    }
    if (skipped) {
      return {
        tone: 'warning' as const,
        label: t('grammar.review.skipped'),
        icon: MinusCircle,
        iconTone: 'warning' as const,
      };
    }
    return {
      tone: 'destructive' as const,
      label: t('grammar.review.wrong'),
      icon: XCircle,
      iconTone: 'destructive' as const,
    };
  }, [feedback.correct, skipped, t]);

  const correctOptionText = useMemo(() => {
    if (!feedback.correctAnswer) return null;
    return content.options.find((opt) => opt.key === feedback.correctAnswer)?.text ?? null;
  }, [content.options, feedback.correctAnswer]);

  const explanationVi = formatStudyText(feedback.explanationVi ?? content.explanationVi) || null;
  const translationVi = formatStudyText(feedback.translationVi ?? content.translationVi) || null;
  const combinedTranslationVi = content.combinedTranslationVi?.trim() || null;
  const answerTranslationVi = content.answerTranslationVi?.trim() || null;
  const vocabularyNote = content.vocabularyNote?.trim() || null;
  const vocabularyTerms = vocabularyNote ? vocabularyNoteEntries(vocabularyNote) : [];
  const singleTerm = vocabularyNote && !vocabularyTerms.length && vocabularyNote.split(/\s+/).length <= 5
    ? vocabularyNote : undefined;

  const hasTranslations = Boolean(translationVi || combinedTranslationVi || answerTranslationVi);

  const askAiContext = useMemo(
    () => (launchTutor ? buildGrammarAskAiContext(feedback, sessionTitle) : null),
    [feedback, launchTutor, sessionTitle],
  );

  return (
    <View className="gap-4 rounded-lg border border-border bg-surface p-4">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <View className="flex-row flex-wrap items-center gap-2">
          <Text variant="subtitle" numeric className="text-foreground">
            {t('grammar.questionLabel', { number: feedback.number })}
          </Text>
          <Badge
            tone={statusBadge.tone}
            label={statusBadge.label}
            icon={
              <Icon
                icon={statusBadge.icon}
                size="inline"
                tone={statusBadge.iconTone}
                accessible={false}
                importantForAccessibility="no"
              />
            }
          />
        </View>
        <DifficultyLevelBadge level={content.difficultyLevel} />
      </View>

      {content.title ? (
        <GrammarStemText
          text={content.title}
          filledText={correctOptionText}
          mode="review"
          variant="body"
        />
      ) : null}

      <View className="gap-2">
        {content.options.map((option) => {
          const isCorrectOption = option.key === feedback.correctAnswer;
          const isUserWrongSelection = option.key === feedback.answer && !feedback.correct;

          return (
            <View
              key={option.key}
              accessibilityLabel={`${option.key}. ${option.text}${isCorrectOption ? `. ${t('grammar.review.correctOptionLabel')}` : isUserWrongSelection ? `. ${t('grammar.review.yourChoiceLabel')}` : ''}`}
              className={cn(
                'flex-row items-center gap-3 rounded-lg border px-3 py-2.5',
                isCorrectOption
                  ? 'border-success bg-success-subtle'
                  : isUserWrongSelection
                    ? 'border-destructive bg-destructive-subtle'
                    : 'border-border bg-background',
              )}
            >
              <Text
                variant="caption"
                className={cn(
                  'rounded-md px-2 py-1 font-bold',
                  isCorrectOption
                    ? 'bg-success text-success-foreground'
                    : isUserWrongSelection
                      ? 'bg-destructive text-destructive-foreground'
                      : 'bg-muted text-foreground',
                )}
              >
                {option.key}
              </Text>
              <Text
                variant="body"
                className={cn(
                  'min-w-0 flex-1',
                  isCorrectOption
                    ? 'font-semibold text-success-subtle-foreground'
                    : isUserWrongSelection
                      ? 'font-semibold text-destructive-subtle-foreground'
                      : 'text-foreground',
                )}
              >
                {option.text}
              </Text>
              {isCorrectOption ? (
                <Icon
                  icon={CheckCircle2}
                  size="inline"
                  tone="success"
                  accessible={false}
                  importantForAccessibility="no"
                />
              ) : isUserWrongSelection ? (
                <Icon
                  icon={XCircle}
                  size="inline"
                  tone="destructive"
                  accessible={false}
                  importantForAccessibility="no"
                />
              ) : null}
            </View>
          );
        })}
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
            <Text variant="subtitle" className="text-primary-subtle-foreground">
              {t('grammar.review.explanationTitle')}
            </Text>
          </View>
          <Text variant="body" className="leading-6 text-primary-subtle-foreground">
            {explanationVi}
          </Text>
        </View>
      ) : null}

      {hasTranslations ? (
        <View className="gap-2.5 rounded-xl bg-muted p-3.5">
          {translationVi ? (
            <View className="gap-1">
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

          {translationVi && combinedTranslationVi ? <Divider /> : null}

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

          {(translationVi || combinedTranslationVi) && answerTranslationVi ? <Divider /> : null}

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
        </View>
      ) : null}

      {vocabularyNote ? (
        <View className="gap-2 rounded-xl border border-border bg-background p-3.5">
          <View className="flex-row items-center gap-1.5">
            <Icon
              icon={BookOpen}
              size="inline"
              tone="primary"
              accessible={false}
              importantForAccessibility="no"
            />
            <Text variant="caption" className="font-semibold text-foreground">
              {t('grammar.review.vocabularyNoteTitle')}
            </Text>
          </View>
          <Text variant="body" className="leading-6 text-foreground">
            {vocabularyNote}
          </Text>
          <View className="flex-row flex-wrap items-center gap-2 pt-1">
            <Button
              size="sm"
              variant="outline"
              leftIcon={<Icon icon={BookOpen} size="inline" tone="primary" />}
              onPress={() => router.push(buildLexiconSearchRoute(vocabularyTerms[0]?.term ?? singleTerm))}
            >
              {t('grammar.review.openLexicon')}
            </Button>
            {askAiContext ? (
              <AskAiTrigger context={askAiContext} onPress={launchTutor} />
            ) : null}
            {singleTerm ? <SaveWordButton item={{ term: singleTerm, sourceContextType: 'GRAMMAR', sourceContextId: feedback.itemId }} /> : null}
          </View>
          {vocabularyTerms.map(({ term, meaningVi }) => <View key={term} className="flex-row flex-wrap items-center gap-2">
            <Text variant="caption" className="min-w-24 flex-1">{term}</Text>
            <SaveWordButton item={{ term, meaningVi, sourceContextType: 'GRAMMAR', sourceContextId: feedback.itemId }} />
          </View>)}
        </View>
      ) : askAiContext ? (
        <View className="flex-row">
          <AskAiTrigger context={askAiContext} onPress={launchTutor} />
        </View>
      ) : null}
    </View>
  );
});
