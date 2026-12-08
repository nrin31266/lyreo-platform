import { View } from 'react-native';
import { Badge } from './badge';
import { Button } from './button';
import { Text } from './text';

type SectionHeaderProps = {
  title: string;
  count?: number;
  actionLabel?: string;
  onAction?: () => void;
};

export function SectionHeader({ title, count, actionLabel, onAction }: SectionHeaderProps) {
  return (
    <View className="flex-row items-center justify-between gap-2">
      <View className="min-w-0 flex-1 flex-row items-center gap-2">
        <Text accessibilityRole="header" variant="h3" className="shrink font-semibold text-foreground">{title}</Text>
        {count !== undefined ? <Badge label={String(count)} tone="outline" /> : null}
      </View>
      {actionLabel && onAction ? (
        <Button size="xs" variant="ghost" labelClassName="text-primary" onPress={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </View>
  );
}
