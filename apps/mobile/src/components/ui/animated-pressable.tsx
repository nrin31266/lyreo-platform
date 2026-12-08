import * as Haptics from 'expo-haptics';
import { type ComponentProps } from 'react';
import { Pressable } from 'react-native';

export type AnimatedPressableProps = ComponentProps<typeof Pressable> & { haptic?: boolean };

/**
 * Lightweight pressable with native press feedback and optional selection haptic, avoiding per-row Reanimated worklets.
 */
export function AnimatedPressable({
  haptic = false,
  disabled,
  onPress,
  style,
  ...props
}: AnimatedPressableProps) {
  return (
    <Pressable
      {...props}
      disabled={disabled}
      style={(state) => {
        const resolved = typeof style === 'function' ? style(state) : style;
        if (!state.pressed || disabled) return resolved;
        return [resolved, { opacity: 0.78, transform: [{ scale: 0.985 }] }];
      }}
      onPress={onPress ? (event) => {
        if (disabled) return;
        if (haptic) void Haptics.selectionAsync().catch(() => undefined);
        onPress(event);
      } : undefined}
    />
  );
}
