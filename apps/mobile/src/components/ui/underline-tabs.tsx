import { type ReactNode, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { cn } from '@/lib/utils';
import { motion } from '@/theme';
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
 * Navigation tabs with an animated sliding pill-cap indicator and crisp hairline baseline.
 */
export function UnderlineTabs<T extends string>({
  value,
  options,
  onValueChange,
  accessibilityLabel,
  className,
}: UnderlineTabsProps<T>) {
  const [width, setWidth] = useState(0);
  const count = Math.max(1, options.length);
  const tabWidth = width / count;
  const pillWidth = Math.max(24, tabWidth * 0.52);
  const pillOffset = (tabWidth - pillWidth) / 2;
  const activeIndex = options.findIndex((option) => option.value === value);
  const position = useSharedValue(Math.max(0, activeIndex));

  useEffect(() => {
    position.set(withTiming(Math.max(0, activeIndex), { duration: motion.fast }));
  }, [activeIndex, position]);

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tabWidth * position.get() + pillOffset }],
  }));

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      className={cn('relative flex-row border-border', className)}
      style={{ borderBottomWidth: StyleSheet.hairlineWidth }}
    >
      {tabWidth > 0 && activeIndex >= 0 ? (
        <Animated.View
          pointerEvents="none"
          className="absolute bottom-0 left-0 bg-primary"
          style={[
            {
              width: pillWidth,
              height: 3,
              borderTopLeftRadius: 3,
              borderTopRightRadius: 3,
            },
            indicatorStyle,
          ]}
        />
      ) : null}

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
            {width === 0 && selected ? (
              <View
                pointerEvents="none"
                className="absolute bottom-0 h-[3px] w-1/2 rounded-t-[3px] bg-primary"
              />
            ) : null}
          </AnimatedPressable>
        );
      })}
    </View>
  );
}
