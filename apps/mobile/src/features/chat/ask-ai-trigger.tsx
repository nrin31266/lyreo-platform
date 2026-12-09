import { MessageSquare } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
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
  label,
  disabled = false,
  size = 'sm',
  variant = 'outline',
  className,
}: AskAiTriggerProps) {
  const { t } = useTranslation('mobile');
  const resolvedLabel = label ?? t('chat.askAi');

  return (
    <Button
      size={size}
      variant={variant}
      className={className}
      disabled={disabled || !onPress}
      leftIcon={<Icon icon={MessageSquare} size="inline" tone="primary" />}
      onPress={() => onPress?.(context)}
    >
      {resolvedLabel}
    </Button>
  );
}
