import '../global.css';
import { useNetInfo } from '@react-native-community/netinfo';
import { NavigationBar } from 'expo-navigation-bar';
import type { ErrorBoundaryProps } from 'expo-router';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '@/auth/use-session';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Mascot } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { mobileI18n } from '@/i18n';
import { AppProviders } from '@/providers/AppProviders';
import { AppThemeProvider, useAppTheme } from '@/providers/AppThemeProvider';
import { useAppLocale } from '@/providers/LocaleProvider';

void SplashScreen.preventAutoHideAsync();

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const { t } = useTranslation(['mobile', 'common'], { i18n: mobileI18n });

  return (
    <AppThemeProvider>
      <Screen scroll={false} className="items-center justify-center gap-3">
        <Mascot mood="dizzy" size="lg" />
        <Text variant="h1" className="text-center">{t('states.error.title')}</Text>
        <Text className="text-center text-muted-foreground">{t('states.error.recovery')}</Text>
        <Button onPress={() => void retry()}>{t('common:actions.retry')}</Button>
      </Screen>
    </AppThemeProvider>
  );
}

function GlobalOfflineBanner({ topInset }: { topInset: number }) {
  const { t } = useTranslation('mobile');

  return (
    <Animated.View
      className="px-4 pb-1"
      style={{ paddingTop: topInset + 4 }}
      entering={FadeInUp.duration(180)}
      exiting={FadeOutUp.duration(150)}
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
  const { status, initializing } = useSession();
  const isInitialBootstrapping =
    status === 'bootstrapping' || initializing || !theme.hydrated || !locale.hydrated;
  const showOfflineBanner = !isInitialBootstrapping && (isConnected === false || isInternetReachable === false);

  useEffect(() => {
    if (!isInitialBootstrapping) {
      void SplashScreen.hideAsync();
    }
  }, [isInitialBootstrapping]);

  useEffect(() => {
    if (Platform.OS === 'android') {
      NavigationBar.setStyle(theme.mode === 'dark' ? 'dark' : 'light');
    }
  }, [theme.mode]);

  return (
    <>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
      {showOfflineBanner ? <GlobalOfflineBanner topInset={insets.top} /> : null}
      <SafeAreaInsetsContext.Provider value={showOfflineBanner ? { ...insets, top: 0 } : insets}>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.colors.background },
          }}
        >
          <Stack.Screen name="index" />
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
    </>
  );
}

export default function RootLayout() {
  return (
    <AppProviders>
      <ThemedNavigator />
    </AppProviders>
  );
}
