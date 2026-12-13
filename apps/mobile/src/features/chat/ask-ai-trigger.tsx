import { MessageCircleQuestion } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';
import type { AskAiContext } from './tutor-api';
import { useTutorLauncher } from './tutor-launcher';

export type { AskAiContext, AskAiSourceType } from './tutor-api';

export type AskAiTriggerProps = {
  context: AskAiContext | (() => AskAiContext);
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
  const tutor = useTutorLauncher();
  const launch = onPress ?? tutor;
  if (!launch) return null;
  const resolvedLabel = label ?? t('chat.askAi');

  return (
    <Button
      size={size}
      variant={variant}
      haptic
      className={cn('min-h-12', className)}
      disabled={disabled}
      leftIcon={<Icon icon={MessageCircleQuestion} size="inline" tone={variant === 'default' ? 'primaryForeground' : 'primary'} accessible={false} />}
      onPress={() => launch(typeof context === 'function' ? context() : context)}
    >
      {resolvedLabel}
    </Button>
  );
}
