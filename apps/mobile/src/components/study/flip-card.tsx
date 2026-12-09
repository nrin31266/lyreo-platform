import { type ReactNode, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { cn } from '@/lib/utils';

type FlipCardProps = {
  front: ReactNode;
  back: ReactNode;
  flipped: boolean;
  disabled?: boolean;
  className?: string;
  cardKey?: string | number;
  onFlip: () => void;
};

const face = 'overflow-hidden rounded-lg border';

export function FlipCard({
  front,
  back,
  flipped,
  className,
  cardKey,
}: FlipCardProps) {
  const reducedMotion = useReducedMotion();
  const instant = Boolean(reducedMotion || (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID));

  const turn = useSharedValue(flipped ? 180 : 0);
  const enter = useSharedValue(instant ? 1 : 0);
  const prevCardKeyRef = useRef(cardKey);

  useEffect(() => {
    if (instant) {
      enter.set(1);
      return;
    }
    enter.set(0);
    enter.set(withTiming(1, { duration: 150, easing: Easing.out(Easing.cubic) }));
  }, [cardKey, enter, instant]);

  useEffect(() => {
    const angle = flipped ? 180 : 0;
    const isCardSwitch = prevCardKeyRef.current !== cardKey;
    prevCardKeyRef.current = cardKey;
    if (isCardSwitch || instant) {
      turn.set(angle);
      return;
    }
    turn.set(withTiming(angle, { duration: 210, easing: Easing.out(Easing.cubic) }));
  }, [cardKey, flipped, instant, turn]);

  const movement = useAnimatedStyle(() => {
    const enterVal = enter.get();
    return {
      opacity: 0.86 + 0.14 * enterVal,
      transform: [
        { translateY: (1 - enterVal) * 8 },
        { scale: 0.97 + 0.03 * enterVal },
      ],
    };
  });

  const frontStyle = useAnimatedStyle(() => {
    const angle = turn.get();
    const visible = angle < 90;
    const liftScale = 1 - 0.035 * Math.sin((angle * Math.PI) / 180);
    return {
      opacity: visible ? 1 : 0,
      zIndex: visible ? 1 : 0,
      transform: [{ perspective: 1200 }, { scale: liftScale }, { rotateY: `${angle}deg` }],
    };
  });

  const backStyle = useAnimatedStyle(() => {
    const angle = turn.get();
    const visible = angle >= 90;
    const liftScale = 1 - 0.035 * Math.sin((angle * Math.PI) / 180);
    return {
      opacity: visible ? 1 : 0,
      zIndex: visible ? 1 : 0,
      transform: [{ perspective: 1200 }, { scale: liftScale }, { rotateY: `${angle - 180}deg` }],
    };
  });

  return (
    <View className={cn('relative h-52 w-full max-w-lg self-center', className)} collapsable={false}>
      <Animated.View style={[StyleSheet.absoluteFill, movement]} collapsable={false}>
        <Animated.View
          pointerEvents={flipped ? 'none' : 'auto'}
          accessibilityElementsHidden={flipped}
          importantForAccessibility={flipped ? 'no-hide-descendants' : 'auto'}
          renderToHardwareTextureAndroid
          className={`${face} border-border bg-surface`}
          style={[styles.side, frontStyle]}
        >
          {front}
        </Animated.View>
        <Animated.View
          pointerEvents={flipped ? 'auto' : 'none'}
          accessibilityElementsHidden={!flipped}
          importantForAccessibility={!flipped ? 'no-hide-descendants' : 'auto'}
          renderToHardwareTextureAndroid
          className={`${face} border-primary/35 bg-surface-elevated`}
          style={[styles.side, backStyle]}
        >
          {back}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  side: { ...StyleSheet.absoluteFill, backfaceVisibility: 'hidden' },
});
