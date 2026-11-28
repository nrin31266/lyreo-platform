import type { ComponentProps, ReactNode } from 'react';
import { Pressable } from 'react-native';
import { cn } from '../../lib/utils';

export type IconButtonProps = Omit<ComponentProps<typeof Pressable>, 'children'> & {
  icon: ReactNode;
  accessibilityLabel: string;
  variant?: 'default' | 'surface' | 'outline' | 'ghost';
  size?: 'sm' | 'md';
};

const variantClasses: Record<NonNullable<IconButtonProps['variant']>, string> = {
  default: 'bg-primary',
  surface: 'bg-surface',
  outline: 'border border-border bg-surface',
  ghost: 'bg-transparent',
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
      className={cn(
        'items-center justify-center rounded-full active:opacity-80 disabled:opacity-50',
        size === 'sm' ? 'h-10 w-10 min-h-10 min-w-10' : 'h-11 w-11 min-h-11 min-w-11',
        variantClasses[variant],
        className,
      )}
      {...props}
    >
      {icon}
    </Pressable>
  );
}
