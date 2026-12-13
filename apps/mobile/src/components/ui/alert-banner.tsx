import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { cn } from '@/lib/utils';
import { Icon } from './icon';
import { Text } from './text';

export type AlertTone = 'info' | 'success' | 'warning' | 'error';

type AlertBannerProps = {
  tone?: AlertTone;
  title?: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
};

export const alertTones = {
  info: { icon: Info, iconTone: 'info', background: 'bg-info-subtle', text: 'text-info-subtle-foreground' },
  success: { icon: CheckCircle2, iconTone: 'success', background: 'bg-success-subtle', text: 'text-success-subtle-foreground' },
  warning: { icon: AlertTriangle, iconTone: 'warning', background: 'bg-warning-subtle', text: 'text-warning-subtle-foreground' },
  error: { icon: AlertCircle, iconTone: 'destructive', background: 'bg-destructive-subtle', text: 'text-destructive-subtle-foreground' },
} as const;

export function AlertBanner({ tone = 'info', title, message, actionLabel, onAction, className }: AlertBannerProps) {
  const tokens = alertTones[tone];
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion={tone === 'error' ? 'assertive' : 'polite'}
      className={cn('flex-row items-center gap-2 rounded-md px-3 py-2.5', tokens.background, className)}
    >
      <Icon icon={tokens.icon} tone={tokens.iconTone} />
      <View className="min-w-0 flex-1 gap-0.5">
        {title ? <Text className={cn('font-semibold', tokens.text)}>{title}</Text> : null}
        <Text variant="caption" className={tokens.text}>{message}</Text>
      </View>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={onAction}
          className="min-h-10 justify-center rounded-md border border-border bg-surface-elevated px-2.5 py-1 active:opacity-75"
        >
          <Text variant="caption" className="font-semibold text-primary">{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
