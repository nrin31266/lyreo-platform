import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cn } from '../../lib/utils';

export type ScreenEdge = 'top' | 'bottom';

export type ScreenProps = {
  children: ReactNode;
  scroll?: boolean;
  edges?: ScreenEdge[];
  className?: string;
  contentClassName?: string;
  padded?: boolean;
};

export function Screen({
  children,
  scroll = true,
  edges = ['top', 'bottom'],
  className,
  contentClassName,
  padded = true,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const topPadding = edges.includes('top') ? insets.top : 0;
  const bottomPadding = edges.includes('bottom') ? insets.bottom : 0;

  if (!scroll) {
    return (
      <View
        className={cn('flex-1 bg-background', padded ? 'px-5' : '', className)}
        style={{
          paddingTop: topPadding + (padded ? 12 : 0),
          paddingBottom: bottomPadding + (padded ? 12 : 0),
        }}
      >
        {children}
      </View>
    );
  }

  return (
    <ScrollView
      className={cn('flex-1 bg-background', className)}
      contentContainerStyle={{
        paddingTop: topPadding + (padded ? 16 : 0),
        paddingBottom: bottomPadding + (padded ? 24 : 0),
        paddingHorizontal: padded ? 20 : 0,
        gap: 16,
      }}
      keyboardShouldPersistTaps="handled"
    >
      <View className={cn('gap-4', contentClassName)}>{children}</View>
    </ScrollView>
  );
}
