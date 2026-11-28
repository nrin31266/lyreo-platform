import { Sparkles } from 'lucide-react-native';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';

export type AskAiSourceType =
  | 'lesson_sentence'
  | 'lexicon_entry'
  | 'grammar_question'
  | 'toeic_question'
  | 'vocabulary_entry'
  | 'general';

export type AskAiContext = {
  sourceType: AskAiSourceType;
  sourceId?: string;
  title?: string;
  excerpt?: string;
  promptHint?: string;
  learnerLevel?: string;
  metadata?: Record<string, string | number | boolean | undefined>;
};

export type AskAiTriggerProps = {
  context: AskAiContext;
  onPress?: (context: AskAiContext) => void;
  label?: string;
  disabled?: boolean;
  size?: ButtonProps['size'];
  variant?: ButtonProps['variant'];
  className?: string;
};

export function AskAiTrigger({
  context,
  onPress,
  label = 'Ask AI',
  disabled = false,
  size = 'sm',
  variant = 'outline',
  className,
}: AskAiTriggerProps) {
  return (
    <Button
      size={size}
      variant={variant}
      className={className}
      disabled={disabled || !onPress}
      leftIcon={<Icon icon={Sparkles} size={16} tone="primary" />}
      onPress={() => onPress?.(context)}
    >
      {label}
    </Button>
  );
}
