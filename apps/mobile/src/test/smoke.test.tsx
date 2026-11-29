import { fireEvent, render } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RegisterScreen from '../../app/register';
import SignInScreen from '../../app/sign-in';
import { useCoreResource } from '@/api/use-core-resource';
import { useSession } from '@/auth/use-session';
import { Button } from '@/components/ui/button';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { HomeScreen } from '@/features/home/home-screen';

jest.mock('@/auth/use-session', () => ({ useSession: jest.fn() }));
jest.mock('@/features/account/learner-gate', () => ({ useOptionalLearnerGate: jest.fn() }));
jest.mock('@/features/progress/learner-progress', () => ({ LearnerProgress: () => null }));
jest.mock('@/api/use-core-resource', () => ({ useCoreResource: jest.fn() }));
jest.mock('@/providers/AppThemeProvider', () => {
  const { getSemanticTheme } = require('@/theme');
  const theme = { mode: 'light', colors: getSemanticTheme('light') };
  return { useAppTheme: () => theme, useOptionalAppTheme: () => theme };
});

jest.mock('expo-router', () => ({
  Link: ({ children }: { children: ReactNode }) => children,
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { name?: string }) => options?.name ? `${key}: ${options.name}` : key,
    i18n: { resolvedLanguage: 'en' },
  }),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 360, height: 720 },
  insets: { top: 24, left: 0, right: 0, bottom: 20 },
};

function renderScreen(screen: ReactElement) {
  return render(<SafeAreaProvider initialMetrics={metrics}>{screen}</SafeAreaProvider>);
}

function mockSession(error: ReturnType<typeof useSession>['error'] = null) {
  const session = {
    status: 'unauthenticated' as const,
    initializing: false,
    authenticating: false,
    error,
    login: jest.fn(),
    register: jest.fn(),
    signOut: jest.fn(),
    getValidAccessToken: jest.fn(),
    refreshSession: jest.fn(),
    invalidateSession: jest.fn(),
    retryInitialization: jest.fn(),
    clearError: jest.fn(),
  };
  jest.mocked(useSession).mockReturnValue(session);
  return session;
}

it('keeps the themed button accessible and respects disabled state', async () => {
  const onPress = jest.fn();
  const view = await render(<Button onPress={onPress}>Tiếp tục học</Button>);
  await fireEvent.press(view.getByRole('button', { name: 'Tiếp tục học' }));
  expect(onPress).toHaveBeenCalledTimes(1);

  await view.rerender(<Button disabled onPress={onPress}>Tiếp tục học</Button>);
  await fireEvent.press(view.getByRole('button', { name: 'Tiếp tục học' }));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('shows lock feedback and submits a native identifier and password', async () => {
  const session = mockSession('accountLocked');
  const view = await renderScreen(<SignInScreen />);
  expect(view.getByText('auth.accountLocked')).toBeTruthy();
  expect(view.queryByText('auth.note')).toBeNull();

  const submit = view.getByRole('button', { name: 'auth.signIn' });
  await fireEvent.press(submit);
  expect(view.getByText('auth.requiredEmail')).toBeTruthy();
  expect(session.login).not.toHaveBeenCalled();

  await fireEvent.changeText(view.getByLabelText('auth.emailLabel'), ' learner ');
  await fireEvent.changeText(view.getByLabelText('auth.passwordLabel'), 'Password123!');
  await fireEvent.press(view.getByRole('button', { name: 'auth.showPassword' }));
  expect(view.getByLabelText('auth.passwordLabel').props.secureTextEntry).toBe(false);
  await fireEvent.press(submit);
  expect(session.login).toHaveBeenCalledWith('learner', 'Password123!');
});

it('creates an account from name, email and password without a username field', async () => {
  const session = mockSession();
  const view = await renderScreen(<RegisterScreen />);
  expect(view.getAllByRole('header')).toHaveLength(1);

  await fireEvent.changeText(view.getByLabelText('auth.displayNameLabel'), ' Minh Anh ');
  await fireEvent.changeText(view.getByLabelText('auth.emailLabel'), 'minh-anh@example.test');
  await fireEvent.changeText(view.getByLabelText('auth.passwordLabel'), 'Password123!');
  await fireEvent.press(view.getByRole('button', { name: 'auth.register' }));
  expect(session.register).toHaveBeenCalledWith('minh-anh@example.test', 'Password123!', 'Minh Anh');
});

it.each([
  ['Minh Anh', 'Minh Anh'],
  [null, 'Registration Name'],
])('greets the learner with profile name %s and keeps account diagnostics off Home', async (profileName, expectedName) => {
  jest.mocked(useOptionalLearnerGate).mockReturnValue({
    status: 'ready',
    me: { id: 'learner', subject: 'learner', email: 'learner@example.test', displayName: 'Registration Name' },
    profile: {
      userId: 'learner',
      onboarded: true,
      profile: {
        learnerId: 'learner', displayName: profileName, currentLevel: 'B1', goal: 'WORK',
        dailyMinutes: 25, focusArea: null, toeicTargetScore: null,
        avatarPreset: null, avatarUploadId: null, avatarUrl: null,
      },
    },
    onboarded: true,
    reload: jest.fn(),
    markOnboarded: jest.fn(),
  });
  jest.mocked(useCoreResource).mockImplementation((path) => ({
    resource: { status: 'ready', data: path.startsWith('/api/v1/notifications')
      ? { unreadCount: 2 }
      : { currentStreak: 3, xp: 40, diamondBalance: 5 } },
    reload: jest.fn(),
  }) as ReturnType<typeof useCoreResource>);

  const view = await renderScreen(<HomeScreen />);
  expect(view.getByText(`home.greeting: ${expectedName}`)).toBeTruthy();
  expect(view.getByText('home.dailyGoal')).toBeTruthy();
  expect(view.getByRole('button', { name: 'home.metricStreak, home.metricDiamonds, home.metricXp' })).toBeTruthy();
  expect(view.getByRole('button', { name: 'notifications.unreadLabel' })).toBeTruthy();
  expect(view.queryByText('home.streak')).toBeNull();
  expect(view.queryByText('home.xp')).toBeNull();
  expect(view.queryByText('learner@example.test')).toBeNull();
  expect(view.queryByText('home.devTools')).toBeNull();
});
