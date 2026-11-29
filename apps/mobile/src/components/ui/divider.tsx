import { View } from 'react-native';
import { cn } from '../../lib/utils';

export type DividerProps = {
  className?: string;
};

export function Divider({ className }: DividerProps) {
  return <View className={cn('h-px self-stretch bg-border', className)} />;
}
