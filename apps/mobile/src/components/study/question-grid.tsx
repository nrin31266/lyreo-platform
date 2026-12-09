import { Check, Flag, X } from 'lucide-react-native';
import { memo } from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

export type QuestionGridItem = {
  id: string;
  number: string;
  accessibilityLabel: string;
  accessibilityHint?: string;
  answered?: boolean;
  flagged?: boolean;
  status?: 'correct' | 'wrong';
};

export const QuestionGridCell = memo(function QuestionGridCell({
  question,
  selected,
  onPress,
  className,
}: {
  question: QuestionGridItem;
  selected: boolean;
  onPress: (id: string) => void;
  className?: string;
}) {
  const iconTone = selected
    ? 'primaryForeground'
    : question.status === 'correct'
      ? 'success'
      : question.status === 'wrong'
        ? 'destructive'
        : question.answered
          ? 'primary'
          : 'muted';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={question.accessibilityLabel}
      accessibilityHint={question.accessibilityHint}
      accessibilityState={{ selected }}
      onPress={() => onPress(question.id)}
      className={cn(
        'min-h-12 min-w-12 items-center justify-center rounded-md border px-2 py-1 active:opacity-75',
        selected
          ? 'border-primary bg-primary'
          : question.status === 'correct'
            ? 'border-success bg-success-subtle'
            : question.status === 'wrong'
              ? 'border-destructive bg-destructive-subtle'
              : question.answered
                ? 'border-primary/40 bg-primary-subtle'
                : 'border-border bg-surface',
        className,
      )}
    >
      <Text
        numeric
        className={cn(
          'font-semibold',
          selected
            ? 'text-primary-foreground'
            : question.status === 'correct'
              ? 'text-success-subtle-foreground'
              : question.status === 'wrong'
                ? 'text-destructive-subtle-foreground'
                : question.answered
                  ? 'text-primary-subtle-foreground'
                  : undefined,
        )}
      >
        {question.number}
      </Text>
      <View className="h-3.5 flex-row items-center justify-center gap-1">
        {question.status === 'wrong' ? (
          <Icon icon={X} size="inline" tone={iconTone} accessible={false} importantForAccessibility="no" />
        ) : question.answered || question.status === 'correct' ? (
          <Icon icon={Check} size="inline" tone={iconTone} accessible={false} importantForAccessibility="no" />
        ) : null}
        {question.flagged ? (
          <Icon
            icon={Flag}
            size="inline"
            tone={selected ? 'primaryForeground' : 'warning'}
            accessible={false}
            importantForAccessibility="no"
          />
        ) : null}
      </View>
    </Pressable>
  );
});

type QuestionGridProps = {
  title: string;
  currentId: string;
  questions: ReadonlyArray<QuestionGridItem>;
  onQuestionPress: (id: string) => void;
};

export function QuestionGrid({ title, currentId, questions, onQuestionPress }: QuestionGridProps) {
  return (
    <View className="gap-2">
      <Text variant="subtitle" accessibilityRole="header">{title}</Text>
      <View className="flex-row flex-wrap gap-2">
        {questions.map((question) => (
          <QuestionGridCell
            key={question.id}
            question={question}
            selected={question.id === currentId}
            onPress={onQuestionPress}
          />
        ))}
      </View>
    </View>
  );
}
