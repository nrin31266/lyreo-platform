import '../global.css';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useSession } from '@/auth/use-session';
import { AppProviders } from '@/providers/AppProviders';
import { useAppTheme } from '@/providers/AppThemeProvider';
import { useAppLocale } from '@/providers/LocaleProvider';

void SplashScreen.preventAutoHideAsync();

function ThemedNavigator() {
  const theme = useAppTheme();
  const locale = useAppLocale();
  const { status, initializing, exchanging } = useSession();
  const localeHydrated = 'hydrated' in locale ? Boolean((locale as { hydrated?: boolean }).hydrated) : true;
  const isInitialBootstrapping =
    (status === 'bootstrapping' && !exchanging) || initializing || !theme.hydrated || !localeHydrated;

  useEffect(() => {
    if (!isInitialBootstrapping) {
      void SplashScreen.hideAsync();
    }
  }, [isInitialBootstrapping]);

  return (
    <>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.background },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Protected guard={status === 'unauthenticated'}>
          <Stack.Screen name="sign-in" />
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
