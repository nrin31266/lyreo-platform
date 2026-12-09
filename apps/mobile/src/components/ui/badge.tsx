import type { ReactNode } from 'react';
import { View } from 'react-native';
import { cn } from '../../lib/utils';
import { Text } from './text';

export type BadgeTone =
  | 'default'
  | 'neutral'
  | 'primary'
  | 'accent'
  | 'plus'
  | 'success'
  | 'warning'
  | 'destructive'
  | 'info'
  | 'outline';

export type BadgeSize = 'sm' | 'md';

export type BadgeProps = {
  label?: string | null;
  tone?: BadgeTone;
  size?: BadgeSize;
  icon?: ReactNode;
  accessibilityLabel?: string;
  className?: string;
  labelClassName?: string;
};

const containerClasses: Record<BadgeTone, string> = {
  default: 'border-border/60 bg-muted/80',
  neutral: 'border-border/60 bg-muted/80',
  primary: 'border-primary/25 bg-primary-subtle',
  accent: 'border-accent/25 bg-accent-subtle',
  plus: 'border-warning/35 bg-warning-subtle',
  success: 'border-success/25 bg-success-subtle',
  warning: 'border-warning/30 bg-warning-subtle',
  destructive: 'border-destructive/25 bg-destructive-subtle',
  info: 'border-info/25 bg-info-subtle',
  outline: 'border-border bg-surface',
};

const textClasses: Record<BadgeTone, string> = {
  default: 'text-muted-foreground',
  neutral: 'text-muted-foreground',
  primary: 'text-primary',
  accent: 'text-accent-subtle-foreground',
  plus: 'text-warning-subtle-foreground',
  success: 'text-success-subtle-foreground',
  warning: 'text-warning-subtle-foreground',
  destructive: 'text-destructive-subtle-foreground',
  info: 'text-info-subtle-foreground',
  outline: 'text-muted-foreground',
};

const sizeClasses: Record<BadgeSize, { container: string; text: string }> = {
  sm: { container: 'min-h-[22px] gap-1 px-2 py-0.5', text: 'text-[11px] leading-[14px]' },
  md: { container: 'min-h-[26px] gap-1.5 px-2.5 py-0.5', text: 'text-xs leading-4' },
};

export function Badge({
  label,
  tone = 'default',
  size = 'sm',
  icon,
  accessibilityLabel,
  className,
  labelClassName,
}: BadgeProps) {
  const hasLabel = Boolean(label && label.length > 0);
  const s = sizeClasses[size];
  return (
    <View
      accessible={Boolean(accessibilityLabel || hasLabel)}
      accessibilityLabel={accessibilityLabel}
      className={cn(
        'max-w-full flex-row items-center self-start rounded-full border',
        s.container,
        !hasLabel ? 'px-1.5' : undefined,
        containerClasses[tone],
        className,
      )}
    >
      {icon ?? null}
      {hasLabel ? (
        <Text
          variant="micro"
          numberOfLines={1}
          className={cn('shrink font-semibold', s.text, textClasses[tone], labelClassName)}
        >
          {label}
        </Text>
      ) : null}
    </View>
  );
}
