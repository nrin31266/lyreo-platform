import { ChevronRight } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { cn } from '../../lib/utils';
import { Icon } from './icon';
import { Text } from './text';

export type ListItemProps = {
  title: string;
  subtitle?: string;
  left?: ReactNode;
  right?: ReactNode;
  showChevron?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  className?: string;
};

export function ListItem({
  title,
  subtitle,
  left,
  right,
  showChevron = false,
  onPress,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  className,
}: ListItemProps) {
  const content = (
    <View
      className={cn(
        'min-h-12 flex-row items-center gap-3 px-3.5 py-2.5',
        className,
      )}
    >
      {left ?? null}
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="font-medium">{title}</Text>
        {subtitle ? (
          <Text className="text-sm text-muted-foreground">{subtitle}</Text>
        ) : null}
      </View>
      {right ?? null}
      {showChevron ? <Icon icon={ChevronRight} tone="muted" /> : null}
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      className="active:opacity-75 disabled:opacity-50"
    >
      {content}
    </Pressable>
  );
}
