import { BlurTargetView } from 'expo-blur';
import { Tabs } from 'expo-router/tabs';
import { type PropsWithChildren, useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCoreResource } from '@/api/use-core-resource';
import { getTabBarSizing, ModernTabBar, tabItems } from '@/components/navigation/modern-tab-bar';
import { useAppTheme } from '@/providers/AppThemeProvider';

type TabSceneProps = PropsWithChildren<{
  routeKey: string;
  onTargetLayout: (key: string, target: View) => void;
}>;

function TabScene({ children, routeKey, onTargetLayout }: TabSceneProps) {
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
}

export default function TabsLayout() {
  const { colors } = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('mobile');
  const { resource } = useCoreResource<{ unreadCount: number }>('/api/v1/notifications?size=1');
  const unreadCount = resource.status === 'ready' ? resource.data.unreadCount : 0;
  const [targets, setTargets] = useState<Record<string, View>>({});
  const setTarget = useCallback((key: string, target: View) => {
    setTargets(current => current[key] === target ? current : { ...current, [key]: target });
  }, []);
  const { height } = getTabBarSizing(width - insets.left - insets.right, fontScale, insets.bottom);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        lazy: false,
        sceneStyle: { backgroundColor: colors.background },
        tabBarStyle: { position: 'absolute', height },
      }}
      screenLayout={({ children, route }) => (
        <TabScene routeKey={route.key} onTargetLayout={setTarget}>{children}</TabScene>
      )}
      tabBar={props => (
        <ModernTabBar
          {...props}
          blurTarget={targets[props.state.routes[props.state.index].key] ?? null}
          hasUnread={unreadCount > 0}
        />
      )}
    >
      {tabItems.map(({ name, label }) => (
        <Tabs.Screen key={name} name={name} options={{
          title: t(label),
          tabBarAccessibilityLabel: name === 'notifications' && unreadCount > 0
            ? t('notifications.unreadLabel', { count: unreadCount })
            : undefined,
        }} />
      ))}
    </Tabs>
  );
}
