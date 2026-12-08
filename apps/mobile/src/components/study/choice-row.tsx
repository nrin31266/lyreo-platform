import { Check, X } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

export type ChoiceRowState = 'default' | 'correct' | 'wrong';

type ChoiceRowProps = {
  label: string;
  description?: string;
  marker?: string;
  selected: boolean;
  state?: ChoiceRowState;
  disabled?: boolean;
  onPress: () => void;
};

export function ChoiceRow({
  label,
  description,
  marker,
  selected,
  state = 'default',
  disabled = false,
  onPress,
}: ChoiceRowProps) {
  const borderBgClass =
    state === 'correct'
      ? 'border-success bg-success-subtle'
      : state === 'wrong'
        ? 'border-destructive bg-destructive-subtle'
        : selected
          ? 'border-primary bg-primary-subtle'
          : 'border-border bg-surface';

  const labelColorClass =
    state === 'correct'
      ? 'text-success-subtle-foreground'
      : state === 'wrong'
        ? 'text-destructive-subtle-foreground'
        : selected
          ? 'text-primary-subtle-foreground'
          : undefined;

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={[marker, label, description].filter(Boolean).join('. ')}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'min-h-12 flex-row items-center gap-3 rounded-lg border px-3 py-2.5 active:opacity-75 disabled:opacity-50',
        borderBgClass,
      )}
    >
      {marker ? (
        <Text variant="caption" className="rounded-md bg-muted px-2 py-1 font-bold">{marker}</Text>
      ) : null}
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className={cn('font-semibold', labelColorClass)}>{label}</Text>
        {description ? <Text variant="caption">{description}</Text> : null}
      </View>
      <View className="w-5 items-center justify-center">
        {state === 'correct' ? (
          <Icon icon={Check} tone="success" accessible={false} importantForAccessibility="no" />
        ) : state === 'wrong' ? (
          <Icon icon={X} tone="destructive" accessible={false} importantForAccessibility="no" />
        ) : selected ? (
          <Icon icon={Check} tone="primary" accessible={false} importantForAccessibility="no" />
        ) : null}
      </View>
    </Pressable>
  );
}
