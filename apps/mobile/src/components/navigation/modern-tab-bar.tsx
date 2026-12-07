import { BlurView } from 'expo-blur';
import { CommonActions, PlatformPressable, useLinkBuilder } from 'expo-router/react-navigation';
import { BottomTabBarHeightCallbackContext, type BottomTabBarProps } from 'expo-router/tabs';
import { Bell, BookOpenText, GraduationCap, House, Layers, type LucideIcon } from 'lucide-react-native';
import { useContext, useMemo } from 'react';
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
const dockGutter = spacing.md;
const dockPadding = spacing.xs;
const itemGap = 2;
const labelLineHeight = typography.fontSize.xs[1];

type TabBarItemProps = {
  icon: LucideIcon;
  label: string;
  selected: boolean;
  unread?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  minHeight?: number;
  href?: string;
  onPress: () => void;
  onLongPress?: () => void;
};

export function TabBarItem({
  icon, label, selected, unread, accessibilityLabel = label, testID, minHeight = 48, href,
  onPress, onLongPress,
}: TabBarItemProps) {
  const props = {
    role: 'tab' as const,
    accessibilityRole: 'tab' as const,
    accessibilityLabel,
    accessibilityState: { selected },
    testID,
    className: cn('rounded-xl', selected && 'bg-primary-subtle'),
    style: [styles.tab, { minHeight }],
    onPress,
    onLongPress,
  };
  const content = (
    <>
      <View>
        <Icon icon={icon} size={iconSize.control} tone={selected ? 'primary' : 'muted'} />
        {unread ? (
          <View className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-primary" importantForAccessibility="no" />
        ) : null}
      </View>
      <Text
        variant="micro"
        style={{ lineHeight: labelLineHeight }}
        className={cn('self-stretch px-0.5 text-center', selected && 'font-semibold text-primary-subtle-foreground')}
      >
        {label}
      </Text>
    </>
  );

  return href ? (
    <PlatformPressable href={href} {...props}>{content}</PlatformPressable>
  ) : (
    <AnimatedPressable haptic={!selected} {...props}>{content}</AnimatedPressable>
  );
}

export function getTabBarSizing(width: number, fontScale: number, bottomInset: number) {
  const effectiveFontScale = Math.max(fontScale, 1);
  const dockWidth = Math.min(maxDockWidth, width - dockGutter * 2);
  const dockFrame = (dockPadding + StyleSheet.hairlineWidth) * 2;
  const labelLines = (dockWidth - dockFrame) / effectiveFontScale < 310 ? 2 : 1;
  const rowHeight = Math.max(48, Math.ceil(
    iconSize.control + itemGap + spacing.xs * 2 + labelLines * labelLineHeight * effectiveFontScale,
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
};

export function ModernTabBar({ state, descriptors, navigation, insets, blurTarget, hasUnread }: ModernTabBarProps) {
  const { mode } = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const setTabBarHeight = useContext(BottomTabBarHeightCallbackContext);
  const { buildHref } = useLinkBuilder();
  const { rowHeight, bottomPadding } = getTabBarSizing(width - insets.left - insets.right, fontScale, insets.bottom);
  const blurTargetRef = useMemo(() => ({ current: blurTarget }), [blurTarget]);
  const activeKey = state.routes[state.index].key;
  // Android resolves the target's native tag when BlurView mounts.
  const showBlur = Platform.OS === 'ios'
    || (Platform.OS === 'android' && Number(Platform.Version) >= 31 && blurTarget !== null);
  const tint = Platform.OS === 'ios'
    ? (mode === 'dark' ? 'systemThinMaterialDark' : 'systemThinMaterialLight')
    : mode;

  return (
    <View
      className="absolute inset-x-0 bottom-0"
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
        className="w-full flex-row self-center overflow-hidden rounded-2xl border-border"
        style={{ maxWidth: maxDockWidth, borderWidth: StyleSheet.hairlineWidth, padding: dockPadding }}
      >
        {showBlur ? (
          <BlurView
            key={Platform.OS === 'android' ? activeKey : 'blur'}
            blurTarget={blurTargetRef}
            blurMethod="dimezisBlurViewSdk31Plus"
            tint={tint}
            intensity={45}
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <View
          className={cn('absolute inset-0 rounded-2xl', showBlur ? 'bg-surface/80' : 'bg-surface')}
          pointerEvents="none"
        />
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
              icon={item.icon}
              label={label}
              selected={selected}
              unread={item.name === 'notifications' && hasUnread}
              accessibilityLabel={options.tabBarAccessibilityLabel}
              testID={options.tabBarButtonTestID}
              minHeight={rowHeight}
              href={Platform.OS === 'web' ? buildHref(route.name, route.params) : undefined}
              onPress={() => {
                const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!selected && !event.defaultPrevented) {
                  navigation.dispatch({ ...CommonActions.navigate(route), target: state.key });
                }
              }}
              onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
            />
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
    alignItems: 'center',
    paddingVertical: spacing.xs,
    gap: itemGap,
  },
});
