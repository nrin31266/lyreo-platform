import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { AnimatedPressable } from './animated-pressable';
import { Text } from './text';

export type ChipProps = {
  label: string;
  selected?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  icon?: ReactNode;
  className?: string;
};

export function Chip({
  label,
  selected = false,
  disabled = false,
  onPress,
  icon,
  className,
}: ChipProps) {
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      className={cn(
        'min-h-9 flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 active:opacity-80 disabled:opacity-50',
        selected
          ? 'border-primary bg-primary'
          : 'border-border/80 bg-surface',
        className,
      )}
    >
      {icon ?? null}
      <Text
        className={cn(
          'shrink text-xs font-medium',
          selected ? 'text-primary-foreground' : 'text-foreground',
        )}
      >
        {label}
      </Text>
    </AnimatedPressable>
  );
}
