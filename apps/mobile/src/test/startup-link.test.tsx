import { act, render } from '@testing-library/react-native';
import { ExpoRoot, Slot, useLocalSearchParams } from 'expo-router';
import { getMockContext } from 'expo-router/testing-library';
import { createContext, type PropsWithChildren } from 'react';
import { Text } from 'react-native';
import RootLayout from '../../app/_layout';
import IndexRoute from '../../app/index';
import type { SessionStatus } from '@/auth/session-manager';

const mockSessionContext = createContext<{ status: SessionStatus; initializing: boolean }>({
  status: 'bootstrapping', initializing: true,
});

jest.mock('../../global.css', () => ({}));
jest.mock('react-native-reanimated/mock', () => ({
  ...jest.requireActual('react-native-reanimated/mock'),
  useReducedMotion: () => true,
}));
// The ESM-only standard navigator adapter is not used by Expo's native Stack.
jest.mock('standard-navigation', () => ({}), { virtual: true });
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn().mockResolvedValue(true),
  hide: jest.fn(),
}));
jest.mock('expo-image', () => ({ Image: 'ExpoImageFixture' }));
jest.mock('@react-native-community/netinfo', () => ({
  useNetInfo: () => ({ isConnected: true, isInternetReachable: true }),
}));
jest.mock('@/auth/use-session', () => ({
  useSession: () => require('react').useContext(mockSessionContext),
}));
jest.mock('@/providers/AppProviders', () => ({
  AppProviders: ({ children }: PropsWithChildren) => children,
}));
jest.mock('@/providers/AppThemeProvider', () => {
  const { getSemanticTheme } = require('@/theme');
  const theme = { colors: getSemanticTheme('light'), mode: 'light', hydrated: true };
  return { useAppTheme: () => theme, useOptionalAppTheme: () => theme };
});
jest.mock('@/providers/LocaleProvider', () => ({ useAppLocale: () => ({ hydrated: true }) }));

const Empty = () => null;
function Dictionary() {
  const { q } = useLocalSearchParams<{ q: string }>();
  return <Text>{q}</Text>;
}

const context = getMockContext({
  _layout: RootLayout,
  index: IndexRoute,
  'sign-in': () => <Text>login</Text>,
  register: Empty,
  'auth/callback': Empty,
  'dev/ui-kit': Empty,
  'dev/media-lab': Empty,
  '+not-found': Empty,
  '(app)/_layout': () => <Slot />,
  '(app)/index': () => <Text>home</Text>,
  '(app)/lexicon': Dictionary,
});

function app(status: SessionStatus, initializing: boolean) {
  return (
    <mockSessionContext.Provider value={{ status, initializing }}>
      <ExpoRoot context={context} location="/lexicon?q=travel" />
    </mockSessionContext.Provider>
  );
}

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

it('preserves the cold-launch link without rendering learner content before authentication', async () => {
  const view = await render(app('bootstrapping', true));
  expect(view.queryByText('travel')).toBeNull();
  expect(view.getByTestId('launch-mark')).toBeTruthy();
  await view.rerender(app('authenticated', false));
  await act(async () => jest.advanceTimersByTime(25));
  expect(view.getByText('travel')).toBeTruthy();
  await view.rerender(app('authenticated', true));
  await view.rerender(app('authenticated', false));
  expect(view.getByText('travel')).toBeTruthy();
  await view.rerender(app('unauthenticated', false));
  await act(async () => jest.advanceTimersByTime(25));
  expect(view.queryByText('travel')).toBeNull();
  expect(view.getByText('login')).toBeTruthy();
  await view.unmount();
});

it('never renders a protected cold link after a failed restore', async () => {
  const view = await render(app('bootstrapping', true));
  await view.rerender(app('unauthenticated', false));
  await act(async () => jest.advanceTimersByTime(25));
  expect(view.queryByText('travel')).toBeNull();
  expect(view.getByText('login')).toBeTruthy();
  await view.unmount();
});
