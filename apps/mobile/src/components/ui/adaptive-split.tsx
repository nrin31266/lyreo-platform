import { useState, type ReactNode } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { layout } from '@/theme';
import { cn } from '@/lib/utils';

export function AdaptiveSplit({ primary, secondary }: { primary: ReactNode; secondary: ReactNode }) {
  const [width, setWidth] = useState(0);
  const { fontScale } = useWindowDimensions();
  const split = width >= layout.splitWidth && fontScale < layout.largeTextScale;

  return (
    <View className={split ? 'flex-row items-start gap-6' : 'gap-4'} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <View className={cn('min-w-0 gap-4', split && 'flex-[3]')}>{primary}</View>
      <View className={cn('min-w-0 gap-4', split && 'flex-[2]')}>{secondary}</View>
    </View>
  );
}
