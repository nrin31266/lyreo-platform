import { BottomTabBarHeightContext } from 'expo-router/tabs';
import { type ReactNode, useContext } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cn } from '../../lib/utils';
import { layout, spacing } from '@/theme';
import { screenGutter } from '@/theme/layout';

export type ScreenEdge = 'top' | 'bottom';
type ScreenContentWidth = 'form' | 'reading' | 'standard' | 'catalog' | 'full';
const maxWidths: Record<ScreenContentWidth, number | undefined> = {
  form: layout.formWidth,
  reading: layout.readingWidth,
  standard: layout.standardWidth,
  catalog: layout.catalogWidth,
  full: undefined,
};

export type ScreenProps = {
  children: ReactNode;
  scroll?: boolean;
  edges?: ScreenEdge[];
  className?: string;
  contentClassName?: string;
  padded?: boolean;
  keyboardAware?: boolean;
  contentWidth?: ScreenContentWidth;
};

export function Screen({
  children,
  scroll = true,
  edges = ['top', 'bottom'],
  className,
  contentClassName,
  padded = true,
  keyboardAware = false,
  contentWidth = 'standard',
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tabBarHeight = useContext(BottomTabBarHeightContext) ?? 0;
  const topPadding = edges.includes('top') ? insets.top : 0;
  const bottomPadding = tabBarHeight === 0 && edges.includes('bottom') ? insets.bottom : 0;
  const gutter = padded ? screenGutter(width) : 0;
  const maxWidth = maxWidths[contentWidth];
  const contentPadding = { paddingLeft: gutter + insets.left, paddingRight: gutter + insets.right };

  if (!scroll) {
    return (
      <View className="flex-1 bg-background" style={{
        ...contentPadding,
        paddingTop: topPadding + (padded ? spacing.control : 0),
        paddingBottom: bottomPadding + tabBarHeight,
      }}>
        <View className={cn('w-full min-h-0 flex-1 self-center', className, contentClassName)} style={{ maxWidth }}>
          {children}
        </View>
      </View>
    );
  }

  const Scroll = keyboardAware ? KeyboardAwareScrollView : ScrollView;
  return (
    <View className="flex-1 bg-background" style={{ paddingTop: topPadding, paddingBottom: bottomPadding }}>
      <Scroll
        className={cn('flex-1 bg-background', className)}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          flexGrow: 1,
          ...contentPadding,
          paddingTop: padded ? spacing.control : 0,
          paddingBottom: tabBarHeight + (padded ? spacing.gutter : 0),
        }}
        {...(keyboardAware ? { bottomOffset: 20 } : {})}
        keyboardShouldPersistTaps="handled"
      >
        <View className={cn('w-full gap-4 self-center', contentClassName)} style={{ maxWidth }}>{children}</View>
      </Scroll>
    </View>
  );
}
