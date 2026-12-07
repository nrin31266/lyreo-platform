import { Check } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { cn } from '@/lib/utils';
import { Icon } from './icon';
import { Text } from './text';

type CheckboxProps = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
};

export function Checkbox({ checked, onCheckedChange, label, disabled = false }: CheckboxProps) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={() => onCheckedChange(!checked)}
      className="min-h-12 flex-row items-center gap-2.5 active:opacity-80 disabled:opacity-50"
    >
      <View className={cn('h-5 w-5 items-center justify-center rounded border', checked ? 'border-primary bg-primary' : 'border-input bg-surface')}>
        {checked ? <Icon icon={Check} size="inline" tone="primaryForeground" /> : null}
      </View>
      <Text className="flex-1">{label}</Text>
    </Pressable>
  );
}
