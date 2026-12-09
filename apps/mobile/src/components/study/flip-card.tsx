import { type ReactNode, useEffect, useMemo } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { cn } from '@/lib/utils';
import { motion } from '@/theme';

type FlipCardProps = {
  front: ReactNode;
  back: ReactNode;
  flipped: boolean;
  disabled?: boolean;
  className?: string;
  onFlip: () => void;
  onSwipe?: (direction: -1 | 1) => void;
};

const face = 'overflow-hidden rounded-xl border';
const returnSpring = { stiffness: 320, damping: 24, mass: 0.8 };
const flatFlip = Platform.OS === 'android';

export function FlipCard({ front, back, flipped, disabled = false, className, onFlip, onSwipe }: FlipCardProps) {
  const reducedMotion = useReducedMotion();
  const turn = useSharedValue(flipped ? 180 : 0);
  const drag = useSharedValue(0);

  useEffect(() => {
    const angle = flipped ? 180 : 0;
    turn.set(reducedMotion ? angle : withTiming(angle, { duration: flatFlip ? motion.normal : motion.slow, easing: Easing.inOut(Easing.cubic) }));
  }, [flipped, reducedMotion, turn]);

  const swipe = useMemo(() => Gesture.Pan()
    .withTestId('study-flashcard-swipe')
    .enabled(!disabled)
    .maxPointers(1)
    .activeOffsetX([-24, 24])
    .failOffsetY([-20, 20])
    .onUpdate(event => drag.set(Math.max(-88, Math.min(88, event.translationX * 0.65))))
    .onEnd((event, success) => {
      if (!success || Math.abs(event.translationX) < (onSwipe ? 44 : 64)) return;
      if (onSwipe) scheduleOnRN(onSwipe, event.translationX < 0 ? 1 : -1);
      else scheduleOnRN(onFlip);
    })
    .onFinalize(() => drag.set(reducedMotion ? 0 : withSpring(0, returnSpring))),
  [disabled, drag, onFlip, onSwipe, reducedMotion]);

  const movement = useAnimatedStyle(() => ({
    transform: [{ translateX: drag.get() }],
  }));
  const frontStyle = useAnimatedStyle(() => {
    const angle = turn.get();
    return flatFlip ? { opacity: angle < 90 ? 1 : 0, transform: [{ scaleX: Math.max(0.02, Math.cos(angle * Math.PI / 180)) }] } :
      { transform: [{ perspective: 1000 }, { rotateY: `${angle}deg` }] };
  });
  const backStyle = useAnimatedStyle(() => {
    const angle = turn.get();
    return flatFlip ? { opacity: angle >= 90 ? 1 : 0, transform: [{ scaleX: Math.max(0.02, -Math.cos(angle * Math.PI / 180)) }] } :
      { transform: [{ perspective: 1000 }, { rotateY: `${angle + 180}deg` }] };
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
          className={`${face} border-primary/20 bg-primary-subtle`}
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
