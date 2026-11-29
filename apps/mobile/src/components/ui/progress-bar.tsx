import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { cn } from '../../lib/utils';
import { motion } from '@/theme';

export type ProgressTone = 'primary' | 'accent' | 'success' | 'warning' | 'destructive';

export type ProgressBarProps = {
  value: number;
  tone?: ProgressTone;
  accessibilityLabel?: string;
  className?: string;
};

const fillClasses: Record<ProgressTone, string> = {
  primary: 'bg-primary',
  accent: 'bg-accent',
  success: 'bg-success',
  warning: 'bg-warning',
  destructive: 'bg-destructive',
};

export function ProgressBar({ value, tone = 'primary', accessibilityLabel, className }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const [width, setWidth] = useState(0);
  const progress = useSharedValue(0);
  useEffect(() => {
    if (width > 0) progress.set(withTiming(clamped / 100, { duration: motion.normal }));
  }, [clamped, progress, width]);
  const fill = useAnimatedStyle(() => ({
    transform: [{ translateX: width * (progress.get() - 1) }],
  }));

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped) }}
      className={cn('h-2 overflow-hidden rounded-pill bg-muted', className)}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      <Animated.View
        className={cn('h-full w-full rounded-pill', fillClasses[tone])}
        style={[width === 0 && { opacity: 0 }, fill]}
      />
    </View>
  );
}
