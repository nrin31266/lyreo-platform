import { View } from 'react-native';
import { cn } from '../../lib/utils';

export type SkeletonProps = {
  className?: string;
};

export function Skeleton({ className }: SkeletonProps) {
  return <View className={cn('h-4 rounded-md bg-muted opacity-70', className)} />;
}
