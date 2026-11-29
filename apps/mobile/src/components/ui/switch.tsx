import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { cn } from '@/lib/utils';

type SwitchProps = {
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel: string;
  disabled?: boolean;
};

export function Switch({ value, onValueChange, accessibilityLabel, disabled = false }: SwitchProps) {
  const x = useSharedValue(value ? 20 : 0);
  useEffect(() => {
    x.set(withSpring(value ? 20 : 0, { damping: 18, stiffness: 320 }));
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
