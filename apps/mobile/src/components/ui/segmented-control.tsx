import { type ReactNode, useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { cn } from '@/lib/utils';
import { motion } from '@/theme';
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
 * Compact segmented control with an animated elevated surface thumb inside a sunken muted track.
 */
export function SegmentedControl<T extends string>({
  value, options, onValueChange, accessibilityLabel,
}: SegmentedControlProps<T>) {
  const colors = useSafeThemeColors();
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
    <View accessibilityRole="tablist" accessibilityLabel={accessibilityLabel} className="rounded-2xl bg-muted p-1">
      <View
        className="flex-row"
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      >
        {segmentWidth > 0 && index >= 0 ? (
          <Animated.View
            pointerEvents="none"
            className="absolute bottom-0 left-0 top-0 rounded-xl bg-surface"
            style={[{ width: segmentWidth }, thumbShadow, indicatorStyle]}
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
              hitSlop={4}
              className={cn(
                'min-h-10 min-w-0 flex-1 flex-row items-center justify-center gap-x-1.5 rounded-xl px-2 py-1.5 disabled:opacity-50',
                width === 0 && selected && 'bg-surface',
              )}
              style={width === 0 && selected ? thumbShadow : undefined}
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
