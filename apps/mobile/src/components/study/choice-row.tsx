import { Check, X } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

export type ChoiceRowState = 'default' | 'correct' | 'wrong';
export type ChoiceRowDensity = 'default' | 'compact';

type ChoiceRowProps = {
  label: string;
  description?: string;
  marker?: string;
  selected: boolean;
  state?: ChoiceRowState;
  density?: ChoiceRowDensity;
  disabled?: boolean;
  strikethrough?: boolean;
  className?: string;
  onPress: () => void;
  onLongPress?: () => void;
};

export function ChoiceRow({
  label,
  description,
  marker,
  selected,
  state = 'default',
  density = 'default',
  disabled = false,
  strikethrough = false,
  className,
  onPress,
  onLongPress,
}: ChoiceRowProps) {
  const compact = density === 'compact';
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
      onLongPress={onLongPress}
      className={cn(
        compact
          ? 'min-h-10 flex-row items-center gap-2 rounded-lg border px-2.5 py-1.5'
          : 'min-h-12 flex-row items-center gap-3 rounded-md border px-3.5 py-3',
        state === 'default' && 'disabled:opacity-50',
        strikethrough && state === 'default' && 'opacity-45',
        borderBgClass,
        className,
      )}
    >
      {marker ? (
        <View
          className={cn(
            compact
              ? 'h-6 w-6 shrink-0 items-center justify-center rounded-full'
              : 'h-7 w-7 shrink-0 items-center justify-center rounded-full',
            markerBgClass,
          )}
        >
          <Text
            variant="caption"
            className={cn(compact ? 'text-[11px] font-bold' : 'font-bold', markerTextClass)}
          >
            {marker}
          </Text>
        </View>
      ) : null}
      <View className="min-w-0 flex-1 gap-0.5">
        <Text
          className={cn(
            compact ? 'text-sm font-semibold leading-5' : 'font-semibold',
            strikethrough && state === 'default' && 'line-through',
            labelColorClass,
          )}
        >
          {label}
        </Text>
        {description ? <Text variant="caption" className={strikethrough && state === 'default' ? 'line-through' : undefined}>{description}</Text> : null}
      </View>
      <View className={compact ? 'w-4 items-center justify-center' : 'w-5 items-center justify-center'}>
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
