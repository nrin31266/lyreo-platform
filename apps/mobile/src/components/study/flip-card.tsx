import { type ReactNode, useEffect, useMemo } from 'react';
import { Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { cn } from '@/lib/utils';
import { motion } from '@/theme';

type FlipCardProps = {
  front: ReactNode;
  back: ReactNode;
  flipped: boolean;
  disabled?: boolean;
  className?: string;
  cardKey?: string | number;
  canSwipePrev?: boolean;
  canSwipeNext?: boolean;
  onFlip: () => void;
  onSwipe?: (direction: -1 | 1) => void;
};

const face = 'overflow-hidden rounded-2xl border';
const returnSpring = { stiffness: 320, damping: 24, mass: 0.8 };
const flatFlip = Platform.OS === 'android';

export function FlipCard({
  front,
  back,
  flipped,
  disabled = false,
  className,
  cardKey,
  canSwipePrev = true,
  canSwipeNext = true,
  onFlip,
  onSwipe,
}: FlipCardProps) {
  const reducedMotion = useReducedMotion();
  const { width: screenWidth } = useWindowDimensions();
  const exitDistance = Math.max(screenWidth, 360) * 0.92;
  const instantSwipe = Boolean(reducedMotion || (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID));

  const turn = useSharedValue(flipped ? 180 : 0);
  const drag = useSharedValue(0);
  const exiting = useSharedValue(0);
  const exitOpacity = useSharedValue(1);
  const enter = useSharedValue(instantSwipe ? 1 : 0);

  useEffect(() => {
    drag.set(0);
    exiting.set(0);
    exitOpacity.set(1);
    if (instantSwipe) {
      enter.set(1);
      return;
    }
    enter.set(0);
    enter.set(withTiming(1, { duration: 190, easing: Easing.out(Easing.cubic) }));
  }, [cardKey, drag, enter, exitOpacity, exiting, instantSwipe]);

  useEffect(() => {
    const angle = flipped ? 180 : 0;
    turn.set(
      reducedMotion
        ? angle
        : withTiming(angle, { duration: flatFlip ? motion.normal : motion.slow, easing: Easing.inOut(Easing.cubic) }),
    );
  }, [flipped, reducedMotion, turn]);

  const swipe = useMemo(() => Gesture.Pan()
    .withTestId('study-flashcard-swipe')
    .enabled(!disabled)
    .maxPointers(1)
    .activeOffsetX([-24, 24])
    .failOffsetY([-20, 20])
    .onUpdate((event) => {
      if (exiting.get() === 1) return;
      drag.set(event.translationX);
    })
    .onEnd((event, success) => {
      if (exiting.get() === 1) return;
      if (!success || Math.abs(event.translationX) < (onSwipe ? 44 : 64)) return;
      const direction: -1 | 1 = event.translationX < 0 ? 1 : -1;
      if (!onSwipe) {
        scheduleOnRN(onFlip);
        return;
      }
      if ((direction === -1 && !canSwipePrev) || (direction === 1 && !canSwipeNext)) {
        return;
      }
      if (instantSwipe) {
        exiting.set(0);
        drag.set(0);
        scheduleOnRN(onSwipe, direction);
        return;
      }
      // Keep the exited card off-screen and invisible until React commits the next card instance/key.
      exiting.set(1);
      const targetX = event.translationX < 0 ? -exitDistance : exitDistance;
      exitOpacity.set(withTiming(0, { duration: 140, easing: Easing.out(Easing.cubic) }));
      drag.set(
        withTiming(targetX, { duration: 160, easing: Easing.out(Easing.cubic) }, (finished) => {
          if (finished) {
            scheduleOnRN(onSwipe, direction);
          }
        }),
      );
    })
    .onFinalize(() => {
      if (exiting.get() === 0) {
        drag.set(reducedMotion ? 0 : withSpring(0, returnSpring));
      }
    }),
  [canSwipeNext, canSwipePrev, disabled, drag, exitDistance, exitOpacity, exiting, instantSwipe, onFlip, onSwipe, reducedMotion]);

  const movement = useAnimatedStyle(() => {
    const dragX = drag.get();
    const enterVal = enter.get();
    const rotateDeg = Math.max(-10, Math.min(10, dragX / 24));
    const liftY = (1 - enterVal) * 14;
    const scale = 0.94 + 0.06 * enterVal;
    const dragFade = Math.max(0.25, 1 - Math.abs(dragX) / (exitDistance * 1.15));
    return {
      opacity: Math.min(exitOpacity.get(), enterVal, dragFade),
      transform: [
        { translateX: dragX },
        { translateY: liftY },
        { scale },
        { rotate: `${rotateDeg}deg` },
      ],
    };
  });

  const frontStyle = useAnimatedStyle(() => {
    const angle = turn.get();
    return flatFlip
      ? { opacity: angle < 90 ? 1 : 0, transform: [{ scaleX: Math.max(0.02, Math.cos((angle * Math.PI) / 180)) }] }
      : { transform: [{ perspective: 1000 }, { rotateY: `${angle}deg` }] };
  });

  const backStyle = useAnimatedStyle(() => {
    const angle = turn.get();
    return flatFlip
      ? { opacity: angle >= 90 ? 1 : 0, transform: [{ scaleX: Math.max(0.02, -Math.cos((angle * Math.PI) / 180)) }] }
      : { transform: [{ perspective: 1000 }, { rotateY: `${angle + 180}deg` }] };
  });

  return (
    <GestureDetector gesture={swipe} touchAction="pan-y">
      <Animated.View className={cn('h-52 w-full max-w-lg self-center', className)} style={movement} collapsable={false}>
        <Animated.View
          pointerEvents={flipped ? 'none' : 'auto'}
          accessibilityElementsHidden={flipped}
          importantForAccessibility={flipped ? 'no-hide-descendants' : 'auto'}
          className={`${face} border-border bg-surface`}
          style={[styles.side, { zIndex: flipped ? 0 : 1 }, frontStyle]}
        >
          {front}
        </Animated.View>
        <Animated.View
          pointerEvents={flipped ? 'auto' : 'none'}
          accessibilityElementsHidden={!flipped}
          importantForAccessibility={!flipped ? 'no-hide-descendants' : 'auto'}
          className={`${face} border-primary/35 bg-surface-elevated`}
          style={[styles.side, { zIndex: flipped ? 1 : 0 }, backStyle]}
        >
          {back}
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  side: { ...StyleSheet.absoluteFill, backfaceVisibility: 'hidden' },
});
