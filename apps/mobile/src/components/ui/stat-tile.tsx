import type { ReactNode } from 'react';
import { View } from 'react-native';
import { cn } from '@/lib/utils';
import { Card } from './card';
import { Text } from './text';

type StatTileProps = {
  label: string;
  value: number | string;
  icon?: ReactNode;
  note?: string;
  className?: string;
};

export function StatTile({ label, value, icon, note, className }: StatTileProps) {
  return (
    <Card padding="sm" className={cn('min-w-0 gap-0.5 rounded-lg', className)}>
      <View className="flex-row items-center gap-1.5">
        {icon}
        <Text variant="caption" className="flex-1">{label}</Text>
      </View>
      <Text variant="h2" numeric>{value}</Text>
      {note ? <Text variant="micro">{note}</Text> : null}
    </Card>
  );
}
