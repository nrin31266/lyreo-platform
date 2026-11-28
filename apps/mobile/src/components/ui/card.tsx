import type { ComponentProps } from 'react';
import { View } from 'react-native';
import { cn } from '../../lib/utils';

export type CardProps = ComponentProps<typeof View> & {
  variant?: 'default' | 'elevated' | 'subtle';
};

const variantClasses: Record<NonNullable<CardProps['variant']>, string> = {
  default: 'border border-border bg-surface shadow-sm',
  elevated: 'border border-border bg-surface-elevated shadow-md',
  subtle: 'border border-border/60 bg-muted',
};

export function Card({ className, variant = 'default', ...props }: CardProps) {
  return (
    <View
      className={cn('rounded-lg p-5', variantClasses[variant], className)}
      {...props}
    />
  );
}
