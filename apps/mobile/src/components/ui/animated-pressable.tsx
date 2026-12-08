import * as Haptics from 'expo-haptics';
import { type ComponentProps } from 'react';
import { Pressable } from 'react-native';
import { cn } from '@/lib/utils';

export type AnimatedPressableProps = ComponentProps<typeof Pressable> & { haptic?: boolean };

/**
 * Lightweight pressable with NativeWind active feedback and optional selection haptic.
 * Keeps `style` intact so NativeWind v4 flex/layout classes resolve predictably on Android and iOS.
 */
export function AnimatedPressable({
  haptic = false,
  disabled,
  onPress,
  className,
  style,
  ...props
}: AnimatedPressableProps) {
  return (
    <Pressable
      {...props}
      disabled={disabled}
      style={style}
      className={cn(!disabled && 'active:opacity-75', className)}
      onPress={onPress ? (event) => {
        if (disabled) return;
        if (haptic) void Haptics.selectionAsync().catch(() => undefined);
        onPress(event);
      } : undefined}
    />
  );
}
