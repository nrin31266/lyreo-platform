import type { ComponentProps, ReactNode } from 'react';
import { Pressable } from 'react-native';
import { cn } from '../../lib/utils';

export type IconButtonProps = Omit<ComponentProps<typeof Pressable>, 'children'> & {
  icon: ReactNode;
  accessibilityLabel: string;
  variant?: 'default' | 'surface' | 'outline' | 'ghost';
  size?: 'xs' | 'sm' | 'md';
};

const variantClasses: Record<NonNullable<IconButtonProps['variant']>, string> = {
  default: 'bg-primary',
  surface: 'bg-muted/85',
  outline: 'border border-border bg-surface',
  ghost: 'bg-transparent',
};

const sizes = {
  xs: { className: 'h-8 w-8 min-h-8 min-w-8', hitSlop: 8 },
  sm: { className: 'h-10 w-10 min-h-10 min-w-10', hitSlop: 4 },
  md: { className: 'h-12 w-12 min-h-12 min-w-12', hitSlop: 0 },
};

export function IconButton({
  icon,
  variant = 'ghost',
  size = 'md',
  className,
  ...props
}: IconButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={sizes[size].hitSlop}
      className={cn(
        'items-center justify-center rounded-full active:opacity-80 disabled:opacity-50',
        sizes[size].className,
        variantClasses[variant],
        className,
      )}
      {...props}
    >
      {icon}
    </Pressable>
  );
}
