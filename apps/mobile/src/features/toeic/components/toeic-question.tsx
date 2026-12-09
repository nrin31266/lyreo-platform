import { CheckCircle2, EyeOff, Flag, XCircle } from 'lucide-react-native';
import { memo, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, View } from 'react-native';
import { ChoiceRow, type ChoiceRowState } from '@/components/study/choice-row';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Text } from '@/components/ui/text';
import { DifficultyLevelBadge } from '@/features/assessment/components/difficulty-level-badge';
import type { AssessmentFeedback, AssessmentQuestionView } from '@/features/assessment/assessment-types';
import { GrammarStemText } from '@/features/grammar/components/grammar-stem-text';
import { formatStudyText } from '@/lib/format-study-text';
import { cn } from '@/lib/utils';
import { ToeicImageViewer } from './toeic-image-viewer';

export type ToeicQuestionControls = {
  sessionId: string;
  answers: Record<string, string>;
  flags: ReadonlySet<string>;
  currentId: string;
  disabled: boolean;
  onAnswer: (id: string, key: string) => void;
  onFlag: (id: string) => void;
  checkedFeedbackById?: Record<string, AssessmentFeedback>;
  checkingQuestionId?: string | null;
  eliminatedByQuestion?: Record<string, string[]>;
  onToggleEliminate?: (id: string, key: string) => void;
};

const ToeicQuestion = memo(function ToeicQuestion({
  sessionId,
  question,
  selected,
  flagged,
  current,
  disabled,
  onAnswer,
  onFlag,
  sharedImageIds,
  checkedFeedback,
  checking,
  eliminatedKeys,
  onToggleEliminate,
  compact = false,
}: {
  sessionId: string;
  question: AssessmentQuestionView;
  selected?: string;
  flagged: boolean;
  current: boolean;
  disabled: boolean;
  onAnswer: ToeicQuestionControls['onAnswer'];
  onFlag: ToeicQuestionControls['onFlag'];
  sharedImageIds?: string[];
  checkedFeedback?: AssessmentFeedback;
  checking?: boolean;
  eliminatedKeys?: string[];
  onToggleEliminate?: (id: string, key: string) => void;
  compact?: boolean;
}) {
  const { t } = useTranslation('mobile');
  const masked = question.part <= 2;
  const chosen = question.options.find((option) => option.key === selected);
  const lockedByCheck = Boolean(checkedFeedback);
  const effectiveDisabled = disabled || lockedByCheck || Boolean(checking);

  return <View className={compact ? 'gap-1.5 border-b border-border/70 py-2' : 'gap-3 border-b border-border py-3'}>
    <View className="flex-row flex-wrap items-center gap-1.5">
      <Text
        variant={compact ? 'body' : 'subtitle'}
        numeric
        className={cn(compact ? 'font-bold' : undefined, current ? 'text-primary' : undefined)}
      >
        {question.gapNumber && question.gapNumber !== question.number
          ? t('toeic.gapQuestion', { number: question.number, gap: question.gapNumber }) : t('toeic.question', { number: question.number })}
      </Text>
      {question.part === 5 && <DifficultyLevelBadge level={question.difficultyLevel} />}
      <IconButton accessibilityLabel={t('toeic.flag', { number: question.number })}
        accessibilityState={{ selected: flagged }}
        disabled={disabled} size="sm" className={compact ? 'ml-auto h-8 w-8' : 'ml-auto'}
        variant="ghost" onPress={() => onFlag(question.id)}
        icon={<Icon icon={Flag} size={compact ? 15 : 18} tone={flagged ? 'warning' : 'muted'} />} />
    </View>
    {question.media.filter((asset) => asset.role === 'image' && !sharedImageIds?.includes(asset.assetId)).map(({ assetId }) =>
      <ToeicImageViewer key={assetId} sessionId={sessionId} assetId={assetId} />)}
    {masked ? <Text variant="caption">{t('toeic.listenDirections')}</Text>
      : question.text ? <GrammarStemText text={question.text} filledText={question.part === 5 ? chosen?.text : undefined} /> : null}
    <View className={masked ? 'flex-row gap-2' : compact ? 'gap-1.5' : 'gap-2'}>
      {question.options.map(({ key, text }) => {
        const isSelected = selected === key;
        const isEliminated = Boolean(eliminatedKeys?.includes(key));
        let choiceState: ChoiceRowState = 'default';
        if (checkedFeedback) {
          if (key === checkedFeedback.correctAnswer) choiceState = 'correct';
          else if (key === checkedFeedback.answer && !checkedFeedback.correct) choiceState = 'wrong';
        }
        if (masked) {
          return (
            <Pressable
              key={key}
              accessibilityRole="radio"
              accessibilityState={{ checked: isSelected, disabled: effectiveDisabled }}
              disabled={effectiveDisabled}
              onPress={() => onAnswer(question.id, key)}
              onLongPress={onToggleEliminate ? () => onToggleEliminate(question.id, key) : undefined}
              className={cn(
                'min-h-12 flex-1 items-center justify-center rounded-md border',
                choiceState === 'correct'
                  ? 'border-success bg-success-subtle'
                  : choiceState === 'wrong'
                    ? 'border-destructive bg-destructive-subtle'
                    : isSelected
                      ? 'border-primary bg-primary-subtle'
                      : 'border-border bg-surface',
                isEliminated && choiceState === 'default' && 'opacity-45',
              )}
            >
              <Text
                className={cn(
                  choiceState === 'correct'
                    ? 'font-semibold text-success-subtle-foreground'
                    : choiceState === 'wrong'
                      ? 'font-semibold text-destructive-subtle-foreground'
                      : isSelected
                        ? 'font-semibold text-primary'
                        : undefined,
                  isEliminated && choiceState === 'default' && 'line-through',
                )}
              >
                {key}
              </Text>
            </Pressable>
          );
        }
        return (
          <View key={key} className="flex-row items-center gap-1.5">
            <ChoiceRow
              label={text || key}
              marker={key}
              selected={isSelected}
              state={choiceState}
              density={compact ? 'compact' : 'default'}
              disabled={effectiveDisabled}
              strikethrough={isEliminated}
              className="flex-1"
              onPress={() => onAnswer(question.id, key)}
              onLongPress={onToggleEliminate ? () => onToggleEliminate(question.id, key) : undefined}
            />
            {onToggleEliminate && !lockedByCheck && (!compact || isEliminated) ? (
              <IconButton
                size="sm"
                variant={isEliminated ? 'outline' : 'ghost'}
                disabled={effectiveDisabled}
                accessibilityLabel={t(isEliminated ? 'toeic.restoreOption' : 'toeic.eliminateOption', { key })}
                accessibilityState={{ selected: isEliminated }}
                icon={<Icon icon={EyeOff} size="inline" tone={isEliminated ? 'primary' : 'muted'} />}
                onPress={() => onToggleEliminate(question.id, key)}
              />
            ) : null}
          </View>
        );
      })}
    </View>
    {checking ? (
      <Text variant="caption" className="text-muted-foreground">{t('toeic.checkingAnswer')}</Text>
    ) : null}
    {checkedFeedback ? (
      <View
        className={cn(
          'gap-2 rounded-xl p-3',
          checkedFeedback.correct ? 'bg-success-subtle' : 'bg-destructive-subtle',
        )}
      >
        <View className="flex-row items-center gap-2">
          <Icon
            icon={checkedFeedback.correct ? CheckCircle2 : XCircle}
            size="inline"
            tone={checkedFeedback.correct ? 'success' : 'destructive'}
          />
          <Text
            variant="subtitle"
            className={checkedFeedback.correct ? 'text-success-subtle-foreground' : 'text-destructive-subtle-foreground'}
          >
            {checkedFeedback.correct
              ? t('toeic.instantCheckCorrect')
              : t('toeic.instantCheckWrong', { answer: checkedFeedback.correctAnswer ?? '' })}
          </Text>
        </View>
        {checkedFeedback.explanationVi ? (
          <Text variant="body" className="leading-5 text-foreground" selectable>
            {formatStudyText(checkedFeedback.explanationVi)}
          </Text>
        ) : null}
        {checkedFeedback.translationVi ? (
          <Text variant="caption" className="leading-5 text-muted-foreground" selectable>
            {formatStudyText(checkedFeedback.translationVi)}
          </Text>
        ) : null}
      </View>
    ) : null}
  </View>;
});

export function ToeicQuestionList({ questions, controls, sharedImageIds, compact = false }: {
  questions: AssessmentQuestionView[];
  controls: ToeicQuestionControls;
  sharedImageIds?: string[];
  compact?: boolean;
}) {
  return questions.map((question) => <ToeicQuestion
    key={question.id}
    sessionId={controls.sessionId}
    question={question}
    selected={controls.answers[question.id]}
    flagged={controls.flags.has(question.id)}
    current={controls.currentId === question.id}
    disabled={controls.disabled}
    onAnswer={controls.onAnswer}
    onFlag={controls.onFlag}
    sharedImageIds={sharedImageIds}
    checkedFeedback={controls.checkedFeedbackById?.[question.id]}
    checking={controls.checkingQuestionId === question.id}
    eliminatedKeys={controls.eliminatedByQuestion?.[question.id]}
    onToggleEliminate={controls.onToggleEliminate}
    compact={compact}
  />);
}

export function ToeicScrollableQuestions({ questions, controls, sharedImageIds, active = true, compact = false }: {
  questions: AssessmentQuestionView[]; controls: ToeicQuestionControls; sharedImageIds?: string[]; active?: boolean; compact?: boolean;
}) {
  const scroll = useRef<ScrollView>(null);
  const offsets = useRef(new Map<string, number>());
  const lastTarget = useRef<string | null>(null);
  const hasScrolledOnce = useRef(false);
  const target = controls.currentId;
  const jump = () => {
    const y = offsets.current.get(target);
    if (active && y !== undefined && target !== lastTarget.current) {
      scroll.current?.scrollTo({ y, animated: hasScrolledOnce.current });
      lastTarget.current = target;
      hasScrolledOnce.current = true;
    }
  };
  useEffect(jump, [active, target]);
  return <ScrollView ref={scroll} className="min-h-0 flex-1" showsVerticalScrollIndicator={false} contentContainerClassName="pb-4" keyboardShouldPersistTaps="handled">
    {questions.map((question) => <View key={question.id} onLayout={(event) => {
      offsets.current.set(question.id, event.nativeEvent.layout.y);
      if (question.id === target) jump();
    }}>
      <ToeicQuestionList questions={[question]} controls={controls} sharedImageIds={sharedImageIds} compact={compact} />
    </View>)}
  </ScrollView>;
}
