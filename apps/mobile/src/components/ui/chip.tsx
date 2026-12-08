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

/**
 * Modern borderless-tint pill filter chip: soft muted surface when idle, vibrant Ocean Blue pill when selected.
 */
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
      haptic={!disabled}
      onPress={onPress}
      hitSlop={6}
      className={cn(
        'min-h-9 flex-row items-center gap-1.5 rounded-full px-3.5 py-1.5 disabled:opacity-50',
        selected ? 'bg-primary' : 'bg-muted',
        className,
      )}
    >
      {icon ?? null}
      <Text
        numberOfLines={1}
        className={cn(
          'shrink text-xs',
          selected ? 'font-semibold text-primary-foreground' : 'font-medium text-foreground/80',
        )}
      >
        {label}
      </Text>
    </AnimatedPressable>
  );
}
