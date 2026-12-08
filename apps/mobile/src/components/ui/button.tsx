import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Platform, type Pressable, View } from 'react-native';
import { cn } from '../../lib/utils';
import { AnimatedPressable } from './animated-pressable';
import { Text } from './text';
import { useSafeThemeColors } from './use-safe-theme';

const buttonVariants = cva(
  'flex-row items-center justify-center gap-2 disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-primary',
        soft: 'bg-primary-subtle',
        secondary: 'bg-muted',
        outline: 'border border-border bg-surface',
        ghost: 'bg-transparent',
        destructive: 'bg-destructive',
      },
      size: {
        xs: 'min-h-8 px-3 py-1',
        sm: 'min-h-10 px-3.5 py-1.5',
        default: 'min-h-12 px-4 py-2.5',
        lg: 'min-h-14 px-5 py-3',
      },
      shape: {
        rounded: 'rounded-2xl',
        pill: 'rounded-full',
      },
    },
    compoundVariants: [
      { size: 'xs', shape: 'rounded', className: 'rounded-xl' },
      { size: 'sm', shape: 'rounded', className: 'rounded-xl' },
    ],
    defaultVariants: { variant: 'default', size: 'default', shape: 'rounded' },
  },
);

const labelVariants = cva('shrink text-center font-semibold', {
  variants: {
    variant: {
      default: 'text-primary-foreground',
      soft: 'text-primary-subtle-foreground',
      secondary: 'text-foreground',
      outline: 'text-foreground',
      ghost: 'text-foreground',
      destructive: 'text-destructive-foreground',
    },
    size: {
      xs: 'text-xs',
      sm: 'text-xs',
      default: 'text-sm',
      lg: 'text-base',
    },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});

const sizeHitSlop = { xs: 8, sm: 4, default: 0, lg: 0 };
const spinnerColors = {
  default: 'primaryForeground',
  soft: 'primary',
  secondary: 'foreground',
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
  haptic = variant === 'default' || variant === 'soft',
  leftIcon,
  rightIcon,
  onPress,
  style,
  children,
  accessibilityRole = 'button',
  accessibilityState,
  ...props
}: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);
  const colors = useSafeThemeColors();
  const resolvedVariant = variant ?? 'default';
  const elevatedShadow =
    resolvedVariant === 'default' && !isDisabled
      ? Platform.select({
          ios: {
            shadowColor: colors.primary,
            shadowOpacity: 0.22,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 3 },
          },
          android: { elevation: 2 },
        })
      : undefined;

  const resolvedStyle: ButtonProps['style'] = elevatedShadow
    ? typeof style === 'function'
      ? (state) => [elevatedShadow, style(state)]
      : [elevatedShadow, style]
    : style;

  return (
    <AnimatedPressable
      {...props}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ ...accessibilityState, disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      className={cn(buttonVariants({ variant, size, shape }), fullWidth && 'w-full', className)}
      style={resolvedStyle}
      hitSlop={props.hitSlop ?? sizeHitSlop[size ?? 'default']}
      haptic={haptic}
      onPress={onPress}
    >
      {loading ? (
        <ActivityIndicator size="small" color={colors[spinnerColors[resolvedVariant]]} />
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
