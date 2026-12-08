import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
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

/**
 * Navigation tabs with an active pill-cap indicator anchored directly to the selected tab.
 */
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
      className={cn('relative flex-row border-border', className)}
      style={{ borderBottomWidth: StyleSheet.hairlineWidth }}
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
            className="min-h-11 flex-1 flex-row items-center justify-center gap-1.5 px-2 py-2 disabled:opacity-50"
          >
            {option.icon}
            <Text
              numberOfLines={1}
              className={cn(
                'shrink text-sm',
                selected ? 'font-bold text-primary' : 'font-medium text-muted-foreground',
              )}
            >
              {option.label}
            </Text>
            {showBadge ? (
              <View
                className={cn(
                  'rounded-full px-1.5 py-0.5',
                  selected ? 'bg-primary' : 'bg-primary-subtle',
                )}
              >
                <Text
                  variant="micro"
                  numeric
                  className={cn(
                    'font-semibold',
                    selected ? 'text-primary-foreground' : 'text-primary-subtle-foreground',
                  )}
                >
                  {option.badge}
                </Text>
              </View>
            ) : null}
            {selected ? (
              <View
                pointerEvents="none"
                className="absolute bottom-0 h-[3px] w-[52%] rounded-t-[3px] bg-primary"
              />
            ) : null}
          </AnimatedPressable>
        );
      })}
    </View>
  );
}
