import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, type Pressable, View } from 'react-native';
import { cn } from '../../lib/utils';
import { AnimatedPressable } from './animated-pressable';
import { Text } from './text';
import { useSafeThemeColors } from './use-safe-theme';

const buttonVariants = cva(
  'flex-row items-center justify-center gap-2 active:opacity-85 disabled:opacity-50',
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
        xs: 'min-h-8 px-2.5 py-1',
        sm: 'min-h-9 px-3 py-1.5',
        default: 'min-h-[42px] px-4 py-2',
        lg: 'min-h-[46px] px-5 py-2.5',
      },
      shape: {
        rounded: 'rounded-xl',
        pill: 'rounded-full',
      },
    },
    defaultVariants: { variant: 'default', size: 'default', shape: 'rounded' },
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
      xs: 'text-xs leading-[17px]',
      sm: 'text-xs leading-[17px]',
      default: 'text-sm leading-[21px]',
      lg: 'text-[15px] leading-[22px]',
    },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});

const sizeHitSlop = { xs: 8, sm: 6, default: 3, lg: 1 };
const spinnerColors = {
  default: 'primaryForeground',
  secondary: 'secondaryForeground',
  outline: 'foreground',
  ghost: 'foreground',
  destructive: 'destructiveForeground',
} as const;

export type ButtonProps = Omit<ComponentProps<typeof Pressable>, 'children'> &
  VariantProps<typeof buttonVariants> & {
    children?: ReactNode;
    labelClassName?: string;
    loading?: boolean;
    haptic?: boolean;
    leftIcon?: ReactNode;
    rightIcon?: ReactNode;
    fullWidth?: boolean;
  };

export function Button({
  className,
  labelClassName,
  variant = 'default',
  size = 'default',
  shape = 'rounded',
  fullWidth = false,
  loading = false,
  disabled,
  haptic = variant === 'default',
  leftIcon,
  rightIcon,
  onPress,
  children,
  accessibilityRole = 'button',
  accessibilityState,
  ...props
}: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);
  const colors = useSafeThemeColors();

  return (
    <AnimatedPressable
      {...props}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ ...accessibilityState, disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      className={cn(buttonVariants({ variant, size, shape }), fullWidth && 'w-full', className)}
      hitSlop={props.hitSlop ?? sizeHitSlop[size ?? 'default']}
      haptic={haptic}
      onPress={onPress}
    >
      {loading ? (
        <ActivityIndicator size="small" color={colors[spinnerColors[variant ?? 'default']]} />
      ) : leftIcon}
      {typeof children === 'string' || typeof children === 'number' ? (
        <Text className={cn(labelVariants({ variant, size }), labelClassName)}>
          {children}
        </Text>
      ) : (
        <View className="flex-row items-center gap-1.5">{children}</View>
      )}
      {!loading ? rightIcon ?? null : null}
    </AnimatedPressable>
  );
}
