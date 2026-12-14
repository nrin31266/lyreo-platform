import '../global.css';
import { useNetInfo } from '@react-native-community/netinfo';
import { NavigationBar } from 'expo-navigation-bar';
import type { ErrorBoundaryProps } from 'expo-router';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { type PropsWithChildren, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '@/auth/use-session';
import { LaunchScreen } from '@/components/states/launch-screen';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Mascot } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { mobileI18n } from '@/i18n';
import { AppProviders } from '@/providers/AppProviders';
import { AppThemeProvider, useAppTheme } from '@/providers/AppThemeProvider';
import { useAppLocale } from '@/providers/LocaleProvider';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

// Release the native splash once the local surface has a layout. Session
// refresh may wait on the network; it must not freeze the native splash.
function LaunchFrame({ children }: PropsWithChildren) {
  const revealed = useRef(false);
  function reveal() {
    if (revealed.current) return;
    revealed.current = true;
    SplashScreen.hide();
  }

  return (
    <View collapsable={false} className="flex-1 bg-background" onLayout={reveal} testID="launch-frame">
      {children}
    </View>
  );
}

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const { t } = useTranslation(['mobile', 'common'], { i18n: mobileI18n });

  return (
    <AppThemeProvider>
      <LaunchFrame>
        <Screen contentWidth="form" contentClassName="grow items-center justify-center gap-3">
          <Mascot mood="dizzy" size="lg" />
          <Text accessibilityRole="alert" variant="h1" className="text-center">{t('states.error.title')}</Text>
          <Text className="text-center text-muted-foreground">{t('states.error.recovery')}</Text>
          <Button onPress={() => void retry()}>{t('common:actions.retry')}</Button>
        </Screen>
      </LaunchFrame>
    </AppThemeProvider>
  );
}

function GlobalOfflineBanner({ topInset }: { topInset: number }) {
  const { t } = useTranslation('mobile');
  const reducedMotion = useReducedMotion();

  return (
    <Animated.View
      className="px-4 pb-1"
      style={{ paddingTop: topInset + 4 }}
      entering={reducedMotion ? undefined : FadeInUp.duration(180)}
      exiting={reducedMotion ? undefined : FadeOutUp.duration(150)}
    >
      <AlertBanner tone="warning" message={t('states.offline')} />
    </Animated.View>
  );
}

function ThemedNavigator() {
  const theme = useAppTheme();
  const locale = useAppLocale();
  const insets = useSafeAreaInsets();
  const { isConnected, isInternetReachable } = useNetInfo();
  const { status } = useSession();
  const reducedMotion = useReducedMotion();
  const showOfflineBanner = isConnected === false || isInternetReachable === false;

  useEffect(() => {
    if (Platform.OS === 'android' && typeof NavigationBar?.setStyle === 'function') {
      try {
        NavigationBar.setStyle(theme.mode === 'dark' ? 'dark' : 'light');
      } catch {
        // Ignore if native navigation bar module is unavailable in the current binary.
      }
    }
  }, [theme.mode]);

  if (!theme.hydrated || !locale.hydrated) return null;

  const statusBar = <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />;
  // SessionProvider exposes bootstrapping until the secure restore resolves.
  // Mounting a Stack with both groups excluded would discard a cold deep link.
  if (status === 'bootstrapping') {
    return (
      <LaunchFrame>
        {statusBar}
        <LaunchScreen />
      </LaunchFrame>
    );
  }

  return (
    <LaunchFrame>
      {statusBar}
      {showOfflineBanner ? <GlobalOfflineBanner topInset={insets.top} /> : null}
      <SafeAreaInsetsContext.Provider value={showOfflineBanner ? { ...insets, top: 0 } : insets}>
        <Stack
          screenOptions={{
            headerShown: false,
            animation: reducedMotion ? 'none' : 'default',
            contentStyle: { backgroundColor: theme.colors.background },
          }}
        >
          <Stack.Screen name="index" options={{ animation: 'none' }} />
          <Stack.Protected guard={status === 'unauthenticated'}>
            <Stack.Screen name="sign-in" />
            <Stack.Screen name="register" />
          </Stack.Protected>
          <Stack.Protected guard={status === 'authenticated'}>
            <Stack.Screen name="(app)" />
          </Stack.Protected>
          <Stack.Protected guard={__DEV__}>
            <Stack.Screen name="dev/ui-kit" />
            <Stack.Screen name="dev/media-lab" />
          </Stack.Protected>
          <Stack.Screen name="auth/callback" />
          <Stack.Screen name="+not-found" />
        </Stack>
      </SafeAreaInsetsContext.Provider>
    </LaunchFrame>
  );
}

export default function RootLayout() {
  return (
    <AppProviders>
      <ThemedNavigator />
    </AppProviders>
  );
}
