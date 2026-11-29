import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react-native';
import { View } from 'react-native';
import { cn } from '@/lib/utils';
import { Icon } from './icon';
import { Text } from './text';

export type AlertTone = 'info' | 'success' | 'warning' | 'error';

type AlertBannerProps = {
  tone?: AlertTone;
  title?: string;
  message: string;
  className?: string;
};

const tones = {
  info: { icon: Info, iconTone: 'info', background: 'bg-info-subtle', text: 'text-info-subtle-foreground' },
  success: { icon: CheckCircle2, iconTone: 'success', background: 'bg-success-subtle', text: 'text-success-subtle-foreground' },
  warning: { icon: AlertTriangle, iconTone: 'warning', background: 'bg-warning-subtle', text: 'text-warning-subtle-foreground' },
  error: { icon: AlertCircle, iconTone: 'destructive', background: 'bg-destructive-subtle', text: 'text-destructive-subtle-foreground' },
} as const;

export function AlertBanner({ tone = 'info', title, message, className }: AlertBannerProps) {
  const tokens = tones[tone];
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion={tone === 'error' ? 'assertive' : 'polite'}
      className={cn('flex-row items-start gap-2 rounded-md px-3 py-2.5', tokens.background, className)}
    >
      <Icon icon={tokens.icon} tone={tokens.iconTone} size={18} />
      <View className="min-w-0 flex-1 gap-0.5">
        {title ? <Text className={cn('font-semibold', tokens.text)}>{title}</Text> : null}
        <Text variant="caption" className={tokens.text}>{message}</Text>
      </View>
    </View>
  );
}
