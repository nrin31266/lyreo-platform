import { BlurTargetView } from 'expo-blur';
import { Tabs } from 'expo-router/tabs';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { type PropsWithChildren, memo, useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getTabBarSizing, ModernTabBar, tabItems } from '@/components/navigation/modern-tab-bar';
import { useAppTheme } from '@/providers/AppThemeProvider';
import { useUnreadNotifications } from '@/features/notifications/use-unread-notifications';

type TabSceneProps = PropsWithChildren<{
  routeKey: string;
  onTargetLayout: (key: string, target: View) => void;
}>;

const TabScene = memo(function TabScene({ children, routeKey, onTargetLayout }: TabSceneProps) {
  const targetRef = useRef<View>(null);
  if (Platform.OS !== 'ios') {
    return <View style={{ flex: 1 }}>{children}</View>;
  }
  return (
    <BlurTargetView
      ref={targetRef}
      style={{ flex: 1 }}
      onLayout={() => {
        if (targetRef.current) onTargetLayout(routeKey, targetRef.current);
      }}
    >
      {children}
    </BlurTargetView>
  );
});

export default function TabsLayout() {
  const { colors } = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('mobile');
  const unreadCount = useUnreadNotifications().data?.unreadCount ?? 0;
  const [targets, setTargets] = useState<Record<string, View>>({});
  const setTarget = useCallback((key: string, target: View) => {
    setTargets(current => current[key] === target ? current : { ...current, [key]: target });
  }, []);
  const { height } = getTabBarSizing(width - insets.left - insets.right, fontScale, insets.bottom);
  const screenOptions = useMemo(() => ({
    headerShown: false,
    lazy: true,
    freezeOnBlur: true,
    sceneStyle: { backgroundColor: colors.background },
    tabBarStyle: { position: 'absolute' as const, height },
  }), [colors.background, height]);
  const renderScene = useCallback(({ children, route }: { children: React.ReactNode; route: { key: string } }) => (
    <TabScene routeKey={route.key} onTargetLayout={setTarget}>{children}</TabScene>
  ), [setTarget]);
  const renderTabBar = useCallback((props: BottomTabBarProps) => (
    <ModernTabBar
      {...props}
      blurTarget={Platform.OS === 'ios' ? (targets[props.state.routes[props.state.index].key] ?? null) : null}
      hasUnread={unreadCount > 0}
      unreadCount={unreadCount}
    />
  ), [targets, unreadCount]);

  return (
    <Tabs
      screenOptions={screenOptions}
      screenLayout={renderScene}
      tabBar={renderTabBar}
    >
      {tabItems.map(({ name, label }) => (
        <Tabs.Screen key={name} name={name} options={{
          title: t(label),
          tabBarLabel: name === 'vocabulary' ? t('tabs.words') : name === 'notifications' ? t('tabs.inbox') : t(label),
          tabBarAccessibilityLabel: name === 'notifications' && unreadCount > 0
            ? t('notifications.unreadLabel', { count: unreadCount })
            : t(label),
        }} />
      ))}
    </Tabs>
  );
}
