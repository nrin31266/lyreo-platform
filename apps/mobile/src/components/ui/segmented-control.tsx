import { type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { cn } from '@/lib/utils';
import { AnimatedPressable } from './animated-pressable';
import { Text } from './text';
import { useSafeThemeColors } from './use-safe-theme';

type SegmentedControlProps<T extends string> = {
  value: T;
  options: ReadonlyArray<{ value: T; label: string; disabled?: boolean; icon?: ReactNode }>;
  onValueChange: (value: T) => void;
  accessibilityLabel?: string;
};

/**
 * Compact segmented control with an elevated surface thumb anchored directly to the selected option.
 */
export function SegmentedControl<T extends string>({
  value, options, onValueChange, accessibilityLabel,
}: SegmentedControlProps<T>) {
  const colors = useSafeThemeColors();

  const thumbShadow = Platform.select({
    ios: {
      shadowColor: colors.foreground,
      shadowOpacity: 0.08,
      shadowRadius: 4,
      shadowOffset: { width: 0, height: 1 },
    },
    android: { elevation: 1 },
  });

  return (
    <View accessibilityRole="tablist" accessibilityLabel={accessibilityLabel} className="rounded-md bg-muted p-1">
      <View className="flex-row">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <AnimatedPressable
              key={option.value}
              accessibilityRole="tab"
              accessibilityState={{ selected, disabled: option.disabled }}
              disabled={option.disabled}
              onPress={() => onValueChange(option.value)}
              hitSlop={4}
              className={cn(
                'min-h-10 min-w-0 flex-1 flex-row items-center justify-center gap-x-1.5 rounded-sm px-2 py-1.5 disabled:opacity-50',
                selected && 'bg-surface',
              )}
              style={selected ? thumbShadow : undefined}
            >
              {option.icon}
              <Text
                numberOfLines={1}
                className={cn(
                  'shrink text-center text-xs',
                  selected ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground',
                )}
              >
                {option.label}
              </Text>
            </AnimatedPressable>
          );
        })}
      </View>
    </View>
  );
}
