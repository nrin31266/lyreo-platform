import { BottomTabBarHeightContext } from 'expo-router/tabs';
import { type ReactNode, useContext } from 'react';
import { ScrollView, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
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
  keyboardAware?: boolean;
};

export function Screen({
  children,
  scroll = true,
  edges = ['top', 'bottom'],
  className,
  contentClassName,
  padded = true,
  keyboardAware = false,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useContext(BottomTabBarHeightContext) ?? 0;
  const topPadding = edges.includes('top') ? insets.top : 0;
  const bottomPadding = tabBarHeight === 0 && edges.includes('bottom') ? insets.bottom : 0;

  if (!scroll) {
    return (
      <View
        className={cn('flex-1 bg-background', padded && 'px-4', className)}
        style={{
          paddingTop: topPadding + (padded ? 12 : 0),
          paddingBottom: bottomPadding + tabBarHeight + (padded ? 20 : 0),
        }}
      >
        {children}
      </View>
    );
  }

  const Scroll = keyboardAware ? KeyboardAwareScrollView : ScrollView;
  return (
    <View className="flex-1 bg-background" style={{ paddingTop: topPadding, paddingBottom: bottomPadding }}>
      <Scroll
        className={cn('flex-1 bg-background', className)}
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: padded ? 12 : 0,
          paddingBottom: tabBarHeight + (padded ? 20 : 0),
          paddingHorizontal: padded ? 16 : 0,
        }}
        {...(keyboardAware ? { bottomOffset: 20 } : {})}
        keyboardShouldPersistTaps="handled"
      >
        <View className={cn('gap-3', contentClassName)}>{children}</View>
      </Scroll>
    </View>
  );
}
