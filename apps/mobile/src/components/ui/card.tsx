import type { ComponentProps } from 'react';
import { type PressableProps, View } from 'react-native';
import { cn } from '../../lib/utils';
import { AnimatedPressable } from './animated-pressable';

export type CardProps = ComponentProps<typeof View> & {
  variant?: 'default' | 'elevated' | 'subtle';
  padding?: 'none' | 'sm' | 'md' | 'lg';
  onPress?: PressableProps['onPress'];
  haptic?: boolean;
};

const variantClasses: Record<NonNullable<CardProps['variant']>, string> = {
  default: 'border border-border/70 bg-surface',
  elevated: 'bg-surface-elevated',
  subtle: 'bg-muted',
};

const paddingClasses = { none: 'p-0', sm: 'p-3', md: 'p-3.5', lg: 'p-4' };

export function Card({ className, variant = 'default', padding = 'md', onPress, haptic, ...props }: CardProps) {
  const classes = cn('rounded-2xl', paddingClasses[padding], variantClasses[variant], className);
  if (onPress) {
    return (
      <AnimatedPressable
        accessibilityRole="button"
        {...props}
        className={classes}
        haptic={haptic}
        onPress={onPress}
      />
    );
  }
  return <View {...props} className={classes} />;
}
