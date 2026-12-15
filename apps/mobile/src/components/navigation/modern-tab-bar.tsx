import { BlurView } from 'expo-blur';
import { CommonActions, PlatformPressable, useLinkBuilder } from 'expo-router/react-navigation';
import { BottomTabBarHeightCallbackContext, type BottomTabBarProps } from 'expo-router/tabs';
import { Bell, BookOpenText, GraduationCap, House, Layers, type LucideIcon } from 'lucide-react-native';
import { memo, useCallback, useContext, useMemo, useRef } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { useAppTheme } from '@/providers/AppThemeProvider';
import { iconSize, spacing, typography } from '@/theme';

export const tabItems = [
  { name: 'index', icon: House, label: 'tabs.home' },
  { name: 'learn', icon: BookOpenText, label: 'tabs.learn' },
  { name: 'vocabulary', icon: Layers, label: 'tabs.vocabulary' },
  { name: 'practice', icon: GraduationCap, label: 'tabs.practice' },
  { name: 'notifications', icon: Bell, label: 'notifications.title' },
] as const;

const maxDockWidth = 560;
const dockGutter = spacing.control;
const dockPadding = spacing.xs;
const itemGap = 2;
const iconRenderSize = 19;
const labelLineHeight = typography.fontSize.xs[1];

type TabBarItemProps = {
  icon: LucideIcon;
  label: string;
  selected: boolean;
  unread?: boolean;
  unreadCount?: number;
  accessibilityLabel?: string;
  testID?: string;
  minHeight?: number;
  labelLines?: number;
  href?: string;
  routeKey?: string;
  onPress?: () => void;
  onLongPress?: () => void;
  onPressRoute?: (routeKey: string) => void;
  onLongPressRoute?: (routeKey: string) => void;
};

export const TabBarItem = memo(function TabBarItem({
  icon, label, selected, unread, unreadCount, accessibilityLabel = label, testID, minHeight = 46, labelLines = 1, href,
  routeKey, onPress, onLongPress, onPressRoute, onLongPressRoute,
}: TabBarItemProps) {
  const itemStyle = useMemo(() => ({ minHeight, gap: itemGap }), [minHeight]);
  const handlePress = useCallback(() => {
    if (routeKey && onPressRoute) onPressRoute(routeKey);
    else onPress?.();
  }, [onPress, onPressRoute, routeKey]);
  const handleLongPress = useCallback(() => {
    if (routeKey && onLongPressRoute) onLongPressRoute(routeKey);
    else onLongPress?.();
  }, [onLongPress, onLongPressRoute, routeKey]);
  const props = {
    role: 'tab' as const,
    accessibilityRole: 'tab' as const,
    accessibilityLabel,
    accessibilityState: { selected },
    testID,
    className: cn(
      'min-w-0 flex-1 items-center justify-center rounded-full px-1 py-1 active:opacity-75',
      selected && 'bg-primary-subtle',
    ),
    style: itemStyle,
    onPress: handlePress,
    onLongPress: handleLongPress,
  };
  const badgeText = unreadCount != null && unreadCount > 0
    ? (unreadCount > 99 ? '99+' : String(unreadCount))
    : null;
  const content = (
    <>
      <View className="items-center justify-center">
        <Icon icon={icon} size={iconRenderSize} tone={selected ? 'primary' : 'muted'} />
        {badgeText ? (
          <View
            className="absolute -right-2.5 -top-1.5 h-4 min-w-[16px] items-center justify-center rounded-full bg-destructive px-1"
            importantForAccessibility="no"
          >
            <Text numeric className="text-[10px] font-bold leading-[12px] text-destructive-foreground">
              {badgeText}
            </Text>
          </View>
        ) : unread ? (
          <View className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-destructive" importantForAccessibility="no" />
        ) : null}
      </View>
      <Text
        variant="micro"
        numberOfLines={labelLines}
        style={{ lineHeight: labelLineHeight }}
        className={cn(
          'self-stretch px-0.5 text-center',
          selected ? 'font-semibold text-primary' : 'text-muted-foreground',
        )}
      >
        {label}
      </Text>
    </>
  );

  return href ? (
    <PlatformPressable href={href} {...props}>{content}</PlatformPressable>
  ) : (
    <AnimatedPressable haptic={false} {...props}>{content}</AnimatedPressable>
  );
});

export function getTabBarSizing(width: number, fontScale: number, bottomInset: number) {
  const effectiveFontScale = Math.max(fontScale, 1);
  const dockWidth = Math.min(maxDockWidth, width - dockGutter * 2);
  const dockFrame = (dockPadding + StyleSheet.hairlineWidth) * 2;
  const labelLines = (dockWidth - dockFrame) / effectiveFontScale < 310 ? 2 : 1;
  const rowHeight = Math.max(46, Math.ceil(
    iconRenderSize + itemGap + spacing.xs * 2 + labelLines * labelLineHeight * effectiveFontScale,
  ));
  const bottomPadding = bottomInset + spacing.sm;
  return {
    labelLines,
    rowHeight,
    bottomPadding,
    height: rowHeight + dockFrame + bottomPadding,
  };
}

type ModernTabBarProps = BottomTabBarProps & {
  blurTarget: View | null;
  hasUnread?: boolean;
  unreadCount?: number;
};

export const ModernTabBar = memo(function ModernTabBar({ state, descriptors, navigation, insets, blurTarget, hasUnread, unreadCount }: ModernTabBarProps) {
  const { mode, colors } = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const setTabBarHeight = useContext(BottomTabBarHeightCallbackContext);
  const { buildHref } = useLinkBuilder();
  const { rowHeight, bottomPadding, labelLines } = getTabBarSizing(width - insets.left - insets.right, fontScale, insets.bottom);
  const blurTargetRef = useMemo(() => ({ current: blurTarget }), [blurTarget]);
  const activeKey = state.routes[state.index].key;
  const showBlur = Platform.OS === 'ios' && blurTarget !== null;
  const tint = mode === 'dark' ? 'systemThinMaterialDark' : 'systemThinMaterialLight';
  const navStateRef = useRef({ state, navigation, activeKey });
  navStateRef.current = { state, navigation, activeKey };
  const handlePressRoute = useCallback((routeKey: string) => {
    const { state: currentState, navigation: currentNavigation, activeKey: currentActiveKey } = navStateRef.current;
    const route = currentState.routes.find((r) => r.key === routeKey);
    if (!route) return;
    const event = currentNavigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (route.key !== currentActiveKey && !event.defaultPrevented) {
      currentNavigation.dispatch({ ...CommonActions.navigate(route), target: currentState.key });
    }
  }, []);
  const handleLongPressRoute = useCallback((routeKey: string) => {
    navStateRef.current.navigation.emit({ type: 'tabLongPress', target: routeKey });
  }, []);

  return (
    <View
      className={cn('absolute inset-x-0 bottom-0', Platform.OS === 'android' && 'bg-background')}
      pointerEvents="box-none"
      style={{
        zIndex: 1,
        paddingBottom: bottomPadding,
        paddingLeft: insets.left + dockGutter,
        paddingRight: insets.right + dockGutter,
      }}
      onLayout={(event) => setTabBarHeight?.(event.nativeEvent.layout.height)}
    >
      <View
        role="tablist"
        className="w-full flex-row self-center overflow-hidden rounded-full border-border/70 bg-surface-elevated/85"
        style={{
          maxWidth: maxDockWidth,
          borderWidth: StyleSheet.hairlineWidth,
          padding: dockPadding,
          ...Platform.select({
            ios: {
              shadowColor: colors.foreground,
              shadowOpacity: 0.08,
              shadowRadius: 12,
              shadowOffset: { width: 0, height: 4 },
            },
            android: {
              elevation: 4,
            },
            web: {
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              boxShadow: `0 6px 20px -6px ${colors.overlay}`,
            } as object,
          }),
        }}
      >
        {showBlur ? (
          <BlurView
            key="blur"
            blurTarget={blurTargetRef}
            tint={tint}
            intensity={55}
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        {showBlur ? (
          <View className="absolute inset-0 rounded-full bg-surface-elevated/70" pointerEvents="none" />
        ) : null}
        {state.routes.map((route) => {
          const item = tabItems.find(({ name }) => name === route.name);
          if (!item) return null;
          const selected = route.key === activeKey;
          const { options } = descriptors[route.key];
          const label = typeof options.tabBarLabel === 'string'
            ? options.tabBarLabel
            : options.title ?? route.name;
          return (
            <TabBarItem
              key={route.key}
              routeKey={route.key}
              icon={item.icon}
              label={label}
              selected={selected}
              unread={item.name === 'notifications' && hasUnread}
              unreadCount={item.name === 'notifications' ? unreadCount : undefined}
              accessibilityLabel={options.tabBarAccessibilityLabel}
              testID={options.tabBarButtonTestID}
              minHeight={rowHeight}
              labelLines={labelLines}
              href={Platform.OS === 'web' ? buildHref(route.name, route.params) : undefined}
              onPressRoute={handlePressRoute}
              onLongPressRoute={handleLongPressRoute}
            />
          );
        })}
      </View>
    </View>
  );
});
