import type { ReactNode } from 'react';
import { View } from 'react-native';
import { cn } from '../../lib/utils';
import { Text } from './text';

export type BadgeTone =
  | 'default'
  | 'primary'
  | 'accent'
  | 'success'
  | 'warning'
  | 'destructive'
  | 'info'
  | 'outline';

export type BadgeProps = {
  label: string;
  tone?: BadgeTone;
  icon?: ReactNode;
  className?: string;
};

const containerClasses: Record<BadgeTone, string> = {
  default: 'bg-secondary',
  primary: 'bg-primary-subtle',
  accent: 'bg-accent-subtle',
  success: 'bg-success-subtle',
  warning: 'bg-warning-subtle',
  destructive: 'bg-destructive-subtle',
  info: 'bg-info-subtle',
  outline: 'border border-border bg-surface',
};

const textClasses: Record<BadgeTone, string> = {
  default: 'text-secondary-foreground',
  primary: 'text-primary-subtle-foreground',
  accent: 'text-accent-subtle-foreground',
  success: 'text-success-subtle-foreground',
  warning: 'text-warning-subtle-foreground',
  destructive: 'text-destructive-subtle-foreground',
  info: 'text-info-subtle-foreground',
  outline: 'text-foreground',
};

export function Badge({ label, tone = 'default', icon, className }: BadgeProps) {
  return (
    <View
      className={cn(
        'flex-row items-center gap-1 self-start rounded-pill px-2.5 py-1',
        containerClasses[tone],
        className,
      )}
    >
      {icon ?? null}
      <Text className={cn('text-xs font-semibold', textClasses[tone])}>{label}</Text>
    </View>
  );
}
