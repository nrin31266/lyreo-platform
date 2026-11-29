import { BlurView } from 'expo-blur';
import { CommonActions, PlatformPressable, useLinkBuilder } from 'expo-router/react-navigation';
import { BottomTabBarHeightCallbackContext, type BottomTabBarProps } from 'expo-router/tabs';
import { BookOpenText } from 'phosphor-react-native/src/icons/BookOpenText';
import { Cards } from 'phosphor-react-native/src/icons/Cards';
import { GraduationCap } from 'phosphor-react-native/src/icons/GraduationCap';
import { House } from 'phosphor-react-native/src/icons/House';
import { UserCircle } from 'phosphor-react-native/src/icons/UserCircle';
import { useContext, useMemo } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { ReduceMotion, ZoomIn } from 'react-native-reanimated';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { useAppTheme } from '@/providers/AppThemeProvider';

const icons = new Map([
  ['index', House],
  ['learn', BookOpenText],
  ['vocabulary', Cards],
  ['practice', GraduationCap],
  ['profile', UserCircle],
]);

const pillEntrance = ZoomIn.springify().damping(18).stiffness(320)
  .withInitialValues({ transform: [{ scale: 0.8 }] }).reduceMotion(ReduceMotion.System);

const topPadding = 6;
const iconAndGapHeight = 34;
const labelLineHeight = 17;
const maxTabFontScale = 1.35;

export function getTabBarSizing(width: number, fontScale: number, bottomInset: number) {
  const effectiveFontScale = Math.min(Math.max(fontScale, 1), maxTabFontScale);
  const labelLines = width / effectiveFontScale < 320 ? 2 : 1;
  const rowHeight = Math.ceil(iconAndGapHeight + labelLines * labelLineHeight * effectiveFontScale);
  const bottomPadding = Math.max(bottomInset, 6);
  return {
    labelLines,
    rowHeight,
    bottomPadding,
    height: rowHeight + topPadding + bottomPadding + StyleSheet.hairlineWidth,
  };
}

type ModernTabBarProps = BottomTabBarProps & {
  blurTarget: View | null;
};

export function ModernTabBar({ state, descriptors, navigation, insets, blurTarget }: ModernTabBarProps) {
  const { mode, colors } = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const setTabBarHeight = useContext(BottomTabBarHeightCallbackContext);
  const { buildHref } = useLinkBuilder();
  const horizontalInset = Math.max(insets.left, insets.right);
  const { labelLines, rowHeight, bottomPadding } = getTabBarSizing(width - horizontalInset * 2, fontScale, insets.bottom);
  const blurTargetRef = useMemo(() => ({ current: blurTarget }), [blurTarget]);
  const activeKey = state.routes[state.index].key;
  // Android resolves the target's native tag when BlurView mounts.
  const showBlur = Platform.OS !== 'android' || blurTarget !== null;

  return (
    <View
      className="absolute inset-x-0 bottom-0 overflow-hidden border-t border-foreground/10"
      style={{
        zIndex: 1,
        borderTopWidth: StyleSheet.hairlineWidth,
        paddingTop: topPadding,
        paddingBottom: bottomPadding,
        paddingHorizontal: horizontalInset + 4,
      }}
      onLayout={(event) => setTabBarHeight?.(event.nativeEvent.layout.height)}
    >
      {showBlur ? (
        <BlurView
          key={Platform.OS === 'android' ? activeKey : 'blur'}
          blurTarget={blurTargetRef}
          blurMethod="dimezisBlurViewSdk31Plus"
          tint={mode === 'dark' ? 'dark' : 'light'}
          intensity={75}
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View
        className={cn('absolute inset-0', showBlur ? 'bg-surface/85' : 'bg-surface')}
        pointerEvents="none"
      />
      <View role="tablist" className="flex-row" style={{ minHeight: rowHeight }}>
        {state.routes.map((route) => {
          const selected = route.key === activeKey;
          const { options } = descriptors[route.key];
          const Icon = icons.get(route.name);
          const label = typeof options.tabBarLabel === 'string'
            ? options.tabBarLabel
            : options.title ?? route.name;
          const itemProps = {
            role: 'tab' as const,
            accessibilityRole: 'tab' as const,
            accessibilityLabel: options.tabBarAccessibilityLabel ?? label,
            accessibilityState: { selected },
            testID: options.tabBarButtonTestID,
            style: styles.tab,
            onPress: () => {
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!selected && !event.defaultPrevented) {
                navigation.dispatch({ ...CommonActions.navigate(route), target: state.key });
              }
            },
            onLongPress: () => navigation.emit({ type: 'tabLongPress', target: route.key }),
          };
          const content = (
            <>
              <View className="h-8 w-14 max-w-full items-center justify-center" importantForAccessibility="no">
                {selected ? (
                  <Animated.View
                    entering={pillEntrance}
                    className="absolute inset-0 rounded-full bg-primary/15"
                  />
                ) : null}
                {Icon ? <Icon size={22} weight={selected ? 'fill' : 'regular'} color={selected ? colors.primary : colors.mutedForeground} /> : null}
              </View>
              <Text
                variant="micro"
                numberOfLines={labelLines}
                maxFontSizeMultiplier={maxTabFontScale}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                style={{ lineHeight: labelLineHeight }}
                className={cn('self-stretch px-0.5 text-center', selected && 'font-semibold text-primary')}
              >
                {label}
              </Text>
            </>
          );

          return Platform.OS === 'web' ? (
            <PlatformPressable key={route.key} href={buildHref(route.name, route.params)} {...itemProps}>
              {content}
            </PlatformPressable>
          ) : (
            <AnimatedPressable key={route.key} haptic={!selected} {...itemProps}>
              {content}
            </AnimatedPressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tab: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    alignItems: 'center',
    gap: 2,
  },
});
