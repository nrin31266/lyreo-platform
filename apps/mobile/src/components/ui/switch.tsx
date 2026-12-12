import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { cn } from '@/lib/utils';

type SwitchProps = {
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel: string;
  disabled?: boolean;
};

const SWITCH_EASING = Easing.out(Easing.cubic);

export function Switch({ value, onValueChange, accessibilityLabel, disabled = false }: SwitchProps) {
  const x = useSharedValue(value ? 20 : 0);
  useEffect(() => {
    x.set(withTiming(value ? 20 : 0, { duration: 160, easing: SWITCH_EASING }));
  }, [value, x]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      className="min-h-12 min-w-12 items-center justify-center active:opacity-80 disabled:opacity-50"
    >
      <View className={cn('h-6 w-11 justify-center rounded-full border px-0.5', value ? 'border-primary bg-primary' : 'border-input bg-muted')}>
        <Animated.View
          className={cn('h-[18px] w-[18px] rounded-full', value ? 'bg-primary-foreground' : 'bg-muted-foreground')}
          style={thumb}
        />
      </View>
    </Pressable>
  );
}
