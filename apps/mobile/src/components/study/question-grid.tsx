import { Check, Flag } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

type QuestionGridProps = {
  title: string;
  currentId: string;
  questions: ReadonlyArray<{ id: string; number: string; accessibilityLabel: string; answered?: boolean; flagged?: boolean }>;
  onQuestionPress: (id: string) => void;
};

export function QuestionGrid({ title, currentId, questions, onQuestionPress }: QuestionGridProps) {
  return (
    <View className="gap-2">
      <Text variant="subtitle" accessibilityRole="header">{title}</Text>
      <View className="flex-row flex-wrap gap-2">
        {questions.map((question) => {
          const selected = question.id === currentId;
          const iconTone = selected ? 'primaryForeground' : 'muted';
          return (
            <Pressable
              key={question.id}
              accessibilityRole="button"
              accessibilityLabel={question.accessibilityLabel}
              accessibilityState={{ selected }}
              onPress={() => onQuestionPress(question.id)}
              className={cn(
                'min-h-12 min-w-12 items-center justify-center rounded-md border px-2 py-1 active:opacity-75',
                selected ? 'border-primary bg-primary' : 'border-border bg-surface',
              )}
            >
              <Text numeric className={cn('font-semibold', selected && 'text-primary-foreground')}>{question.number}</Text>
              <View className="h-3.5 flex-row gap-1">
                {question.answered ? <Icon icon={Check} size="inline" tone={iconTone} accessible={false} importantForAccessibility="no" /> : null}
                {question.flagged ? <Icon icon={Flag} size="inline" tone={iconTone} accessible={false} importantForAccessibility="no" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
