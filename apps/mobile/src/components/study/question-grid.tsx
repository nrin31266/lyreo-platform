import { Check, Flag, X } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

type QuestionGridProps = {
  title: string;
  currentId: string;
  questions: ReadonlyArray<{
    id: string;
    number: string;
    accessibilityLabel: string;
    answered?: boolean;
    flagged?: boolean;
    status?: 'correct' | 'wrong';
  }>;
  onQuestionPress: (id: string) => void;
};

export function QuestionGrid({ title, currentId, questions, onQuestionPress }: QuestionGridProps) {
  return (
    <View className="gap-2">
      <Text variant="subtitle" accessibilityRole="header">{title}</Text>
      <View className="flex-row flex-wrap gap-2">
        {questions.map((question) => {
          const selected = question.id === currentId;
          const iconTone = selected
            ? 'primaryForeground'
            : question.status === 'correct'
              ? 'success'
              : question.status === 'wrong'
                ? 'destructive'
                : 'muted';
          return (
            <Pressable
              key={question.id}
              accessibilityRole="button"
              accessibilityLabel={question.accessibilityLabel}
              accessibilityState={{ selected }}
              onPress={() => onQuestionPress(question.id)}
              className={cn(
                'min-h-12 min-w-12 items-center justify-center rounded-xl border px-2 py-1 active:opacity-75',
                selected
                  ? 'border-primary bg-primary'
                  : question.status === 'correct'
                    ? 'border-success bg-success-subtle'
                    : question.status === 'wrong'
                      ? 'border-destructive bg-destructive-subtle'
                      : 'border-border bg-surface',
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
                        : undefined,
                )}
              >
                {question.number}
              </Text>
              <View className="h-3.5 flex-row gap-1">
                {question.status === 'wrong' ? (
                  <Icon icon={X} size="inline" tone={iconTone} accessible={false} importantForAccessibility="no" />
                ) : question.answered || question.status === 'correct' ? (
                  <Icon icon={Check} size="inline" tone={iconTone} accessible={false} importantForAccessibility="no" />
                ) : null}
                {question.flagged ? <Icon icon={Flag} size="inline" tone={iconTone} accessible={false} importantForAccessibility="no" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
