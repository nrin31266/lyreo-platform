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

  const markerBgClass =
    state === 'correct'
      ? 'bg-success'
      : state === 'wrong'
        ? 'bg-destructive'
        : selected
          ? 'bg-primary'
          : 'bg-muted';

  const markerTextClass =
    state === 'correct'
      ? 'text-success-foreground'
      : state === 'wrong'
        ? 'text-destructive-foreground'
        : selected
          ? 'text-primary-foreground'
          : 'text-foreground';

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={[marker, label, description].filter(Boolean).join('. ')}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'min-h-12 flex-row items-center gap-3 rounded-2xl border px-3.5 py-3 active:opacity-80 disabled:opacity-50',
        borderBgClass,
      )}
    >
      {marker ? (
        <View className={cn('h-7 w-7 shrink-0 items-center justify-center rounded-full', markerBgClass)}>
          <Text variant="caption" className={cn('font-bold', markerTextClass)}>{marker}</Text>
        </View>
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
