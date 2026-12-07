import '@/media/audio-cache';
import '@/features/vocabulary/flashcard-pending-store';
import '@/features/vocabulary/practice-session-store';
import { PortalHost } from '@rn-primitives/portal';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import type { PropsWithChildren } from 'react';
import { I18nextProvider } from 'react-i18next';
import { View } from 'react-native';
import { ApiProvider } from '@/api/api-provider';
import { SessionProvider } from '@/auth/session-provider';
import { useModalOverlayActive } from '@/components/ui/modal-overlay';
import { ToastProvider } from '@/components/ui/toast';
import { mobileI18n } from '../i18n';
import { AppThemeProvider } from './AppThemeProvider';
import { LocaleProvider } from './LocaleProvider';

export function AppProviders({ children }: PropsWithChildren) {
  const modalActive = useModalOverlayActive();

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
          <I18nextProvider i18n={mobileI18n}>
            <LocaleProvider>
              <AppThemeProvider>
                <ToastProvider>
                  <SessionProvider>
                    <ApiProvider>
                      <View
                        className="flex-1"
                        accessibilityElementsHidden={modalActive}
                        importantForAccessibility={modalActive ? 'no-hide-descendants' : 'auto'}
                      >
                        {children}
                      </View>
                      <PortalHost />
                    </ApiProvider>
                  </SessionProvider>
                </ToastProvider>
              </AppThemeProvider>
            </LocaleProvider>
          </I18nextProvider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
