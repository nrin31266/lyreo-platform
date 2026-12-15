import { Loader2, type LucideIcon } from 'lucide-react-native';
import { useEffect } from 'react';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Icon } from '@/components/ui/icon';

/** Continuous smoothly rotating icon that honors reduced-motion preferences. */
export function SpinningLoader({
  icon = Loader2,
  size = 16,
  tone = 'primary',
}: {
  icon?: LucideIcon;
  size?: number;
  tone?: 'primary' | 'primaryForeground' | 'foreground' | 'muted' | 'info' | 'destructive' | 'success';
}) {
  const reduced = useReducedMotion();
  const rotation = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      rotation.set(0);
      return;
    }
    rotation.set(0);
    rotation.set(withRepeat(withTiming(360, { duration: 950, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(rotation);
  }, [reduced, rotation]);

  const style = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.get()}deg` }],
  }));

  return (
    <Animated.View style={style} pointerEvents="none">
      <Icon icon={icon} size={size} tone={tone} accessible={false} />
    </Animated.View>
  );
}

/** Subtle breathing live dot for active SSE status indicators. */
export function PulsingDot({ colorClass = 'bg-info' }: { colorClass?: string }) {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (reduced) {
      opacity.set(1);
      return;
    }
    opacity.set(
      withRepeat(
        withSequence(
          withTiming(0.35, { duration: 750, easing: Easing.inOut(Easing.ease) }),
          withTiming(1, { duration: 750, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(opacity);
  }, [opacity, reduced]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
  }));

  return (
    <Animated.View
      style={style}
      className={`h-2 w-2 rounded-full ${colorClass}`}
      pointerEvents="none"
    />
  );
}
