import * as Haptics from 'expo-haptics';
import { type ComponentProps, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

type AnimatedPressableProps = ComponentProps<typeof Pressable> & { haptic?: boolean };

const TactilePressable = Animated.createAnimatedComponent(Pressable);
const pressSpring = { damping: 18, stiffness: 320 };

export function AnimatedPressable({
  haptic = false,
  disabled,
  onPress,
  onPressIn,
  onPressOut,
  onHoverIn,
  onHoverOut,
  style,
  ...props
}: AnimatedPressableProps) {
  const [pressed, setPressed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const scale = useSharedValue(1);
  const resolvedStyle = typeof style === 'function' ? style({ pressed, hovered }) : style;
  const transform = StyleSheet.flatten(resolvedStyle)?.transform;
  const pressStyle = useAnimatedStyle(() => ({
    transform: Array.isArray(transform)
      ? [...transform, { scale: scale.get() }]
      : [{ scale: scale.get() }],
  }));

  return (
    <TactilePressable
      {...props}
      disabled={disabled}
      style={[resolvedStyle, pressStyle]}
      onHoverIn={(event) => {
        if (typeof style === 'function') setHovered(true);
        onHoverIn?.(event);
      }}
      onHoverOut={(event) => {
        if (typeof style === 'function') setHovered(false);
        onHoverOut?.(event);
      }}
      onPressIn={(event) => {
        if (!disabled) scale.set(withSpring(0.97, pressSpring));
        if (typeof style === 'function') setPressed(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        scale.set(withSpring(1, pressSpring));
        if (typeof style === 'function') setPressed(false);
        onPressOut?.(event);
      }}
      onPress={onPress ? (event) => {
        if (disabled) return;
        if (haptic) void Haptics.selectionAsync().catch(() => undefined);
        onPress(event);
      } : undefined}
    />
  );
}
