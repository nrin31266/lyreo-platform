import type { ReactNode } from 'react';
import { View } from 'react-native';
import { cn } from '@/lib/utils';
import { AnimatedPressable } from './animated-pressable';
import { Text } from './text';

export type UnderlineTabOption<T extends string> = {
  value: T;
  label: string;
  badge?: string | number | null;
  disabled?: boolean;
  icon?: ReactNode;
};

type UnderlineTabsProps<T extends string> = {
  value: T;
  options: ReadonlyArray<UnderlineTabOption<T>>;
  onValueChange: (value: T) => void;
  accessibilityLabel?: string;
  className?: string;
};

export function UnderlineTabs<T extends string>({
  value,
  options,
  onValueChange,
  accessibilityLabel,
  className,
}: UnderlineTabsProps<T>) {
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      className={cn('flex-row border-b border-border', className)}
    >
      {options.map((option) => {
        const selected = option.value === value;
        const showBadge =
          option.badge !== undefined && option.badge !== null && option.badge !== '' && option.badge !== 0;

        return (
          <AnimatedPressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected, disabled: option.disabled }}
            disabled={option.disabled}
            onPress={() => onValueChange(option.value)}
            className={cn(
              'min-h-10 flex-1 flex-row items-center justify-center gap-1.5 border-b-2 px-2 py-2 active:opacity-80 disabled:opacity-50',
              selected ? 'border-primary' : 'border-transparent',
            )}
          >
            {option.icon}
            <Text
              numberOfLines={1}
              className={cn(
                'shrink text-sm',
                selected ? 'font-bold text-foreground' : 'font-medium text-muted-foreground',
              )}
            >
              {option.label}
            </Text>
            {showBadge ? (
              <View
                className={cn(
                  'rounded-full px-1.5 py-0.5',
                  selected ? 'bg-primary-subtle' : 'bg-surface-subtle',
                )}
              >
                <Text
                  variant="micro"
                  numeric
                  className={cn(
                    'font-semibold',
                    selected ? 'text-primary-subtle-foreground' : 'text-muted-foreground',
                  )}
                >
                  {option.badge}
                </Text>
              </View>
            ) : null}
          </AnimatedPressable>
        );
      })}
    </View>
  );
}
