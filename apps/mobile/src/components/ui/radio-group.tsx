import { Pressable, View } from 'react-native';
import { cn } from '@/lib/utils';
import { Text } from './text';

type RadioGroupProps<T extends string> = {
  value: T;
  options: ReadonlyArray<{ value: T; label: string; disabled?: boolean }>;
  onValueChange: (value: T) => void;
  accessibilityLabel?: string;
};

export function RadioGroup<T extends string>({ value, options, onValueChange, accessibilityLabel }: RadioGroupProps<T>) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel}>
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked, disabled: option.disabled }}
            disabled={option.disabled}
            onPress={() => onValueChange(option.value)}
            className="min-h-11 flex-row items-center gap-2.5 active:opacity-80 disabled:opacity-50"
          >
            <View className={cn('h-5 w-5 items-center justify-center rounded-full border', checked ? 'border-primary' : 'border-input')}>
              {checked ? <View className="h-2.5 w-2.5 rounded-full bg-primary" /> : null}
            </View>
            <Text className="flex-1">{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
