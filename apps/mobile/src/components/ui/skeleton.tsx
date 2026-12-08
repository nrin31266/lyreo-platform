import { View } from 'react-native';
import { cn } from '../../lib/utils';

export type SkeletonProps = {
  className?: string;
};

/**
 * Lightweight static skeleton surface so mounting lists during transitions triggers zero animation worklets.
 */
export function Skeleton({ className }: SkeletonProps) {
  return <View className={cn('h-4 rounded-md bg-muted/75', className)} />;
}
