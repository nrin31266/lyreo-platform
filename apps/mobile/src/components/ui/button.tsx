import { cva, type VariantProps } from 'class-variance-authority';
import * as Haptics from 'expo-haptics';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { cn } from '../../lib/utils';
import { Text } from './text';

const buttonVariants = cva(
  'flex-row items-center justify-center gap-2 rounded-full px-4 active:opacity-85 disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-primary',
        secondary: 'bg-secondary',
        outline: 'border border-border bg-surface',
        ghost: 'bg-transparent',
        destructive: 'bg-destructive',
      },
      size: {
        sm: 'min-h-9 px-3 py-1.5',
        default: 'min-h-12 px-5 py-3',
        lg: 'min-h-[54px] px-6 py-4',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

const labelVariants = cva('text-center font-semibold', {
  variants: {
    variant: {
      default: 'text-primary-foreground',
      secondary: 'text-secondary-foreground',
      outline: 'text-foreground',
      ghost: 'text-foreground',
      destructive: 'text-destructive-foreground',
    },
    size: {
      sm: 'text-xs',
      default: 'text-sm',
      lg: 'text-base',
    },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});

export type ButtonProps = Omit<ComponentProps<typeof Pressable>, 'children'> &
  VariantProps<typeof buttonVariants> & {
    children?: ReactNode;
    labelClassName?: string;
    loading?: boolean;
    haptic?: boolean;
    leftIcon?: ReactNode;
    rightIcon?: ReactNode;
  };

export function Button({
  className,
  labelClassName,
  variant = 'default',
  size = 'default',
  loading = false,
  disabled,
  haptic = false,
  leftIcon,
  rightIcon,
  onPress,
  children,
  ...props
}: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      className={cn(buttonVariants({ variant, size }), className)}
      onPress={(event) => {
        if (isDisabled) return;
        if (haptic) {
          void Haptics.selectionAsync().catch(() => undefined);
        }
        onPress?.(event);
      }}
      {...props}
    >
      {loading ? <ActivityIndicator size="small" /> : leftIcon ?? null}
      {typeof children === 'string' || typeof children === 'number' ? (
        <Text className={cn(labelVariants({ variant, size }), labelClassName)}>
          {children}
        </Text>
      ) : (
        <View className="flex-row items-center gap-1.5">{children}</View>
      )}
      {!loading ? rightIcon ?? null : null}
    </Pressable>
  );
}
