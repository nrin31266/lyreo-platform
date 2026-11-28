import type { ReactNode } from 'react';
import { Pressable } from 'react-native';
import { cn } from '../../lib/utils';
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
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'min-h-10 flex-row items-center gap-1.5 rounded-pill border px-3.5 py-2 active:opacity-80 disabled:opacity-50',
        selected
          ? 'border-primary bg-primary'
          : 'border-border bg-surface',
        className,
      )}
    >
      {icon ?? null}
      <Text
        className={cn(
          'text-sm font-medium',
          selected ? 'text-primary-foreground' : 'text-foreground',
        )}
      >
        {label}
      </Text>
    </Pressable>
  );
}
