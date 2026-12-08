import { type ReactNode, useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { cn } from '@/lib/utils';
import { motion } from '@/theme';
import { AnimatedPressable } from './animated-pressable';
import { Text } from './text';

type SegmentedControlProps<T extends string> = {
  value: T;
  options: ReadonlyArray<{ value: T; label: string; disabled?: boolean; icon?: ReactNode }>;
  onValueChange: (value: T) => void;
  accessibilityLabel?: string;
};

const indicatorClasses = 'rounded-lg border border-border/50 bg-surface-elevated';

export function SegmentedControl<T extends string>({
  value, options, onValueChange, accessibilityLabel,
}: SegmentedControlProps<T>) {
  const [width, setWidth] = useState(0);
  const segmentWidth = width / Math.max(1, options.length);
  const index = options.findIndex((option) => option.value === value);
  const position = useSharedValue(Math.max(0, index));
  useEffect(() => {
    position.set(withTiming(Math.max(0, index), { duration: motion.fast }));
  }, [index, position]);
  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: segmentWidth * position.get() }],
  }));

  return (
    <View accessibilityRole="tablist" accessibilityLabel={accessibilityLabel} className="rounded-lg bg-muted p-1">
      <View
        className="flex-row"
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        {segmentWidth > 0 && index >= 0 ? (
          <Animated.View
            pointerEvents="none"
            className={cn('absolute bottom-0 left-0 top-0', indicatorClasses)}
            style={[{ width: segmentWidth }, indicatorStyle]}
          />
        ) : null}
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <AnimatedPressable
              key={option.value}
              accessibilityRole="tab"
              accessibilityState={{ selected, disabled: option.disabled }}
              disabled={option.disabled}
              onPress={() => onValueChange(option.value)}
              className={cn(
                'min-h-12 min-w-0 flex-1 flex-row items-center justify-center gap-x-1 rounded-md px-1.5 py-1 active:opacity-80 disabled:opacity-50',
                width === 0 && selected && indicatorClasses,
              )}
            >
              {option.icon}
              <Text className={cn('shrink text-center text-xs font-semibold', selected ? 'text-foreground' : 'text-muted-foreground')}>
                {option.label}
              </Text>
            </AnimatedPressable>
          );
        })}
      </View>
    </View>
  );
}
