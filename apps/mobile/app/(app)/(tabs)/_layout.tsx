import { BlurTargetView } from 'expo-blur';
import { Tabs } from 'expo-router/tabs';
import { type PropsWithChildren, useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getTabBarSizing, ModernTabBar } from '@/components/navigation/modern-tab-bar';
import { useAppTheme } from '@/providers/AppThemeProvider';

type TabSceneProps = PropsWithChildren<{
  routeKey: string;
  onTargetLayout: (key: string, target: View) => void;
}>;

function TabScene({ children, routeKey, onTargetLayout }: TabSceneProps) {
  const targetRef = useRef<View>(null);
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
  const [targets, setTargets] = useState<Record<string, View>>({});
  const setTarget = useCallback((key: string, target: View) => {
    setTargets(current => current[key] === target ? current : { ...current, [key]: target });
  }, []);
  const { height } = getTabBarSizing(width - 2 * Math.max(insets.left, insets.right), fontScale, insets.bottom);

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
        <ModernTabBar {...props} blurTarget={targets[props.state.routes[props.state.index].key] ?? null} />
      )}
    >
      <Tabs.Screen name="index" options={{ title: t('tabs.home') }} />
      <Tabs.Screen name="learn" options={{ title: t('tabs.learn') }} />
      <Tabs.Screen name="vocabulary" options={{ title: t('tabs.vocabulary') }} />
      <Tabs.Screen name="practice" options={{ title: t('tabs.practice') }} />
      <Tabs.Screen name="profile" options={{ title: t('tabs.profile') }} />
    </Tabs>
  );
}
