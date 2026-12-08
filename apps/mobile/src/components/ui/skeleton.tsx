import { useEffect } from 'react';
import { View } from 'react-native';
import type * as ReanimatedModule from 'react-native-reanimated';
import { cn } from '../../lib/utils';
import { motion } from '../../theme';

export type SkeletonProps = {
  className?: string;
};

let Reanimated: typeof ReanimatedModule | null = null;
try {
  // Static string require keeps Metro bundling intact while allowing unmocked Jest runs to fall back cleanly.
  Reanimated = require('react-native-reanimated') as typeof ReanimatedModule;
} catch {
  Reanimated = null;
}

function PulseSkeleton({
  className,
  reanimated,
}: SkeletonProps & { reanimated: typeof ReanimatedModule }) {
  const Animated = reanimated.default;
  const reducedMotion = typeof reanimated.useReducedMotion === 'function' ? reanimated.useReducedMotion() : false;
  const opacity = reanimated.useSharedValue(reducedMotion ? 0.7 : 0.45);

  useEffect(() => {
    if (reducedMotion) {
      opacity.value = 0.7;
      return;
    }
    opacity.value = reanimated.withRepeat(
      reanimated.withTiming(0.95, {
        duration: motion.slow * 2.5,
        easing: reanimated.Easing.inOut(reanimated.Easing.ease),
      }),
      -1,
      true,
    );
    return () => {
      if (typeof reanimated.cancelAnimation === 'function') {
        reanimated.cancelAnimation(opacity);
      }
    };
  }, [opacity, reanimated, reducedMotion]);

  const animatedStyle = reanimated.useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={animatedStyle}
      className={cn('h-4 rounded-md bg-muted', className)}
    />
  );
}

export function Skeleton({ className }: SkeletonProps) {
  if (!Reanimated) {
    return <View className={cn('h-4 rounded-md bg-muted opacity-70', className)} />;
  }
  return <PulseSkeleton className={className} reanimated={Reanimated} />;
}
