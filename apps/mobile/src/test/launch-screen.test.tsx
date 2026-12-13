import { act, fireEvent, render } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';
import type { PropsWithChildren, ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RootLayout, { ErrorBoundary } from '../../app/_layout';
import AppLayout from '../../app/(app)/_layout';
import IndexRoute from '../../app/index';
import type { SessionStatus } from '@/auth/session-manager';
import { mascotBrandSources } from '@/components/ui/mascot';
import { APP_ROUTES } from '@/navigation/routes';
import { getSemanticTheme } from '@/theme';

let mockThemeReady = true;
let mockLanguageReady = true;
let mockReduceMotion = false;
let mockGate = { status: 'loading', onboarded: false };
let mockSession: { status: SessionStatus; initializing: boolean };

jest.mock('../../global.css', () => ({}));
jest.mock('expo-image', () => ({ Image: 'ExpoImageFixture' }));
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn().mockResolvedValue(true),
  hide: jest.fn(),
}));
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('react-native-reanimated/mock'),
  useReducedMotion: () => mockReduceMotion,
}));
jest.mock('expo-router', () => {
  const { Text } = require('react-native');
  return {
    Redirect: ({ href }: { href: string }) => <Text>{href}</Text>,
    useSegments: () => [],
  };
});
jest.mock('expo-router/stack', () => {
  const { Text } = require('react-native');
  return {
    Stack: Object.assign(({ children }: PropsWithChildren) => children, {
      Protected: ({ guard, children }: PropsWithChildren<{ guard: boolean }>) => guard ? children : null,
      Screen: ({ name }: { name: string }) => <Text>{name}</Text>,
    }),
  };
});
jest.mock('@react-native-community/netinfo', () => ({
  useNetInfo: () => ({ isConnected: false, isInternetReachable: false }),
}));
jest.mock('@/auth/use-session', () => ({ useSession: () => mockSession }));
jest.mock('@/features/account/learner-gate', () => ({
  LearnerGateProvider: ({ children }: PropsWithChildren) => children,
  useOptionalLearnerGate: () => mockGate,
}));
jest.mock('@/features/chat/tutor-provider', () => ({
  TutorProvider: ({ children }: PropsWithChildren) => children,
}));
jest.mock('@/providers/AppProviders', () => ({
  AppProviders: ({ children }: PropsWithChildren) => children,
}));
jest.mock('@/providers/AppThemeProvider', () => {
  const { getSemanticTheme } = require('@/theme');
  const theme = { colors: getSemanticTheme('dark'), mode: 'dark' };
  return {
    AppThemeProvider: ({ children }: PropsWithChildren) => children,
    useAppTheme: () => ({ ...theme, hydrated: mockThemeReady }),
    useOptionalAppTheme: () => theme,
  };
});
jest.mock('@/providers/LocaleProvider', () => ({ useAppLocale: () => ({ hydrated: mockLanguageReady }) }));
jest.mock('@/i18n', () => ({ mobileI18n: {} }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

function wrap(screen: ReactElement) {
  return (
    <SafeAreaProvider initialMetrics={{
      frame: { x: 0, y: 0, width: 320, height: 640 },
      insets: { top: 30, right: 0, bottom: 18, left: 0 },
    }}>
      {screen}
    </SafeAreaProvider>
  );
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(SplashScreen.hide).mockClear();
  mockThemeReady = mockLanguageReady = true;
  mockSession = { status: 'bootstrapping', initializing: true };
  mockReduceMotion = false;
});

afterEach(() => { jest.useRealTimers(); });

it('waits for theme, locale and first layout, but not the session network round-trip', async () => {
  mockThemeReady = mockLanguageReady = false;
  const view = await render(wrap(<RootLayout />));
  expect(view.queryByTestId('launch-frame')).toBeNull();
  mockThemeReady = true;
  await view.rerender(wrap(<RootLayout />));
  expect(view.queryByTestId('launch-frame')).toBeNull();
  mockLanguageReady = true;
  await view.rerender(wrap(<RootLayout />));
  expect(SplashScreen.hide).not.toHaveBeenCalled();
  await fireEvent(view.getByTestId('launch-frame'), 'layout');
  await fireEvent(view.getByTestId('launch-frame'), 'layout');
  expect(SplashScreen.hide).toHaveBeenCalledTimes(1);
  expect(view.queryByText('states.offline')).toBeNull();
  expect(view.queryByText('sign-in')).toBeNull();
  expect(view.queryByText('(app)')).toBeNull();
  mockSession = { status: 'authenticated', initializing: false };
  await view.rerender(wrap(<RootLayout />));
  expect(view.getByText('(app)')).toBeTruthy();
  expect(view.getByText('states.offline')).toBeTruthy();
  expect(view.queryByText('sign-in')).toBeNull();
  mockSession.status = 'unauthenticated';
  await view.rerender(wrap(<RootLayout />));
  expect(view.getByText('sign-in')).toBeTruthy();
  expect(view.queryByText('(app)')).toBeNull();
});

it('matches the native mark and keeps fast redirects free of spinner flashes', async () => {
  const { expo } = require('../../app.json');
  const [, splash] = expo.plugins.find((plugin: string[]) => plugin[0] === 'expo-splash-screen');
  expect(splash.image).toBe('./assets/brand/head.png');
  expect(splash.dark.image).toBe(splash.image);
  expect(splash.backgroundColor).toBe(getSemanticTheme('light').background);
  expect(splash.dark.backgroundColor).toBe(getSemanticTheme('dark').background);
  const view = await render(<IndexRoute />);
  const mark = view.getByTestId('launch-mark');
  expect(mark.props.source).toBe(mascotBrandSources.head);
  expect(mark.props.style).toMatchObject({ width: splash.imageWidth, height: splash.imageWidth });
  expect(view.queryByRole('progressbar')).toBeNull();
  expect(view.queryByText(APP_ROUTES.signIn)).toBeNull();
  mockSession = { status: 'unauthenticated', initializing: false };
  await view.rerender(<IndexRoute />);
  expect(view.getByText(APP_ROUTES.signIn)).toBeTruthy();
  expect(view.getByTestId('launch-mark')).toBeTruthy();
  expect(view.queryByRole('progressbar')).toBeNull();
});

it('shows one accessible loading status during a slow restore, even with motion off', async () => {
  const view = await render(<IndexRoute />);
  await act(async () => { jest.advanceTimersByTime(400); });
  const progress = view.getByRole('progressbar', { name: 'account.gateLoading' });
  expect(progress).toBeBusy();
  expect(view.getByTestId('loading-indicator').props.color).toBe(getSemanticTheme('dark').primary);
  mockReduceMotion = true;
  await view.rerender(<IndexRoute />);
  expect(view.queryByTestId('loading-indicator')).toBeNull();
  expect(view.getByText('account.gateLoading')).toBeTruthy();
  mockSession = { status: 'authenticated', initializing: false };
  await view.rerender(<IndexRoute />);
  expect(view.getByText(APP_ROUTES.tabs.home)).toBeTruthy();
});

it('keeps the same surface while checking learner access and redirecting to onboarding', async () => {
  mockSession = { status: 'authenticated', initializing: false };
  mockGate = { status: 'loading', onboarded: false };
  const view = await render(wrap(<AppLayout />));
  expect(view.queryByText('(tabs)')).toBeNull();
  expect(view.getByTestId('launch-mark').props.source).toBe(mascotBrandSources.head);
  mockGate.status = 'ready';
  await view.rerender(wrap(<AppLayout />));
  expect(view.getByText(APP_ROUTES.onboarding)).toBeTruthy();
  expect(view.getByTestId('launch-mark').props.source).toBe(mascotBrandSources.head);
  mockGate.onboarded = true;
  await view.rerender(wrap(<AppLayout />));
  expect(view.getByText('(tabs)')).toBeTruthy();
  expect(view.queryByTestId('launch-mark')).toBeNull();
});

it('reveals the retry screen if the root fails before startup finishes', async () => {
  const retry = jest.fn().mockResolvedValue(undefined);
  const view = await render(wrap(<ErrorBoundary error={new Error('startup')} retry={retry} />));
  await fireEvent(view.getByTestId('launch-frame'), 'layout');
  expect(SplashScreen.hide).toHaveBeenCalledTimes(1);
  await fireEvent.press(view.getByText('common:actions.retry'));
  expect(retry).toHaveBeenCalledTimes(1);
});
