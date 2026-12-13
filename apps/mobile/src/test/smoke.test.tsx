import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement, ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import RegisterScreen from '../../app/register';
import SignInScreen from '../../app/sign-in';
import { useApiClient } from '@/api/api-provider';
import { useSession } from '@/auth/use-session';
import { Button } from '@/components/ui/button';
import { learnerAvatarPresets } from '@/components/ui/learner-avatar-presets';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import { HomeScreen } from '@/features/home/home-screen';
import { APP_ROUTES } from '@/navigation/routes';

jest.mock('@/features/study-time/use-today-study-minutes', () => ({ useTodayStudyMinutes: () => null }));
jest.mock('@/auth/use-session', () => ({ useSession: jest.fn() }));
jest.mock('expo-image', () => ({ Image: 'ExpoImageFixture' }));
jest.mock('@/features/account/learner-gate', () => ({ useOptionalLearnerGate: jest.fn() }));
jest.mock('@/features/entitlement/use-entitlements', () => ({ useEntitlements: jest.fn() }));
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/providers/AppThemeProvider', () => {
  const { getSemanticTheme } = require('@/theme');
  const theme = { mode: 'light', colors: getSemanticTheme('light') };
  return { useAppTheme: () => theme, useOptionalAppTheme: () => theme };
});

const mockPush = jest.fn();
const mockNavigate = jest.fn();

jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  Link: ({ children }: { children: ReactNode }) => children,
  useFocusEffect: jest.fn(),
  useRouter: () => ({ push: mockPush, navigate: mockNavigate }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { name?: string; count?: number }) => {
      if (key === 'home.streak') return `${key}: ${options?.count}`;
      return options?.name ? `${key}: ${options.name}` : key;
    },
    i18n: { resolvedLanguage: 'en' },
  }),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 360, height: 720 },
  insets: { top: 24, left: 0, right: 0, bottom: 20 },
};

function renderScreen(screen: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  return render(<QueryClientProvider client={client}>
    <SafeAreaProvider initialMetrics={metrics}>{screen}</SafeAreaProvider>
  </QueryClientProvider>);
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
  expect(view.getByText('auth.requiredIdentifier')).toBeTruthy();
  expect(session.login).not.toHaveBeenCalled();

  await fireEvent.changeText(view.getByLabelText('auth.identifierLabel'), ' learner ');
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
  { profileName: 'Minh Anh', expectedName: 'Minh Anh', avatarPreset: 'RED_PANDA', isPlus: true, goal: 'WORK', hasHistory: true, hasNext: true },
  { profileName: null, expectedName: 'Registration Name', avatarPreset: null, isPlus: false, goal: 'WORK', hasHistory: false, hasNext: false },
  { profileName: null, expectedName: 'Registration Name', avatarPreset: null, isPlus: false, goal: 'WORK', hasHistory: true, hasNext: false },
  { profileName: null, expectedName: 'Registration Name', avatarPreset: null, isPlus: false, goal: 'UNDECIDED', hasHistory: false, hasNext: false },
])('shows Home entry points for $goal, history=$hasHistory, next=$hasNext', async ({
  profileName, expectedName, avatarPreset, isPlus, goal, hasHistory, hasNext,
}) => {
  jest.mocked(useEntitlements).mockReturnValue({ isPlus } as ReturnType<typeof useEntitlements>);
  jest.mocked(useOptionalLearnerGate).mockReturnValue({
    status: 'ready',
    me: { id: 'learner', subject: 'learner', email: 'learner@example.test', displayName: 'Registration Name' },
    profile: {
      userId: 'learner',
      onboarded: true,
      profile: {
        learnerId: 'learner', displayName: profileName, currentLevel: 'B1', goal,
        starterSuggestion: { topic: goal === 'WORK' ? 'WORK' : 'CONVERSATION', difficulty: 'INTERMEDIATE', dailyMinutes: 25 },
        dailyMinutes: 25, focusArea: null, toeicTargetScore: null,
        avatarPreset, avatarUploadId: null, avatarUrl: null,
      },
    },
    onboarded: true,
    reload: jest.fn(),
    markOnboarded: jest.fn(),
  });
  jest.mocked(useApiClient).mockReturnValue({
    request: jest.fn(async (path: string) => {
      if (path.endsWith('/gamification/missions')) return [];
      if (path.endsWith('/gamification/summary')) return {
        currentStreak: 3, level: 7, diamondBalance: 5, xpIntoCurrentLevel: 149, xpToNextLevel: 65,
        maxLevel: 99, maxLevelReached: false, xp: 1021,
      };
      if (path.endsWith('/curriculum/continue')) return hasNext ? {
        hasNext: true, pathId: 'path-1', pathName: 'Learning path', sectionTitle: 'First section',
        itemId: 'item-1', contentType: 'LESSON', contentTitle: 'Travel listening',
        coverUrl: null, completedRequiredItems: 0, totalRequiredItems: 2,
      } : { hasNext: false };
      if (path.endsWith('/curriculum/paths/path-1')) return {
        id: 'path-1', locked: false, enrollmentStatus: 'ACTIVE',
        sections: [{ id: 'section-1', title: 'First section', items: [{
          id: 'item-1', contentType: 'LESSON', contentReferenceId: 'lesson-1',
          progressStatus: 'UNLOCKED', required: true, config: {},
        }] }],
      };
      if (path.endsWith('/analytics/overview')) return { hasHistory };
      if (path.includes('/vocabulary/due')) return { total: hasNext ? 2 : 0 };
      if (path.includes('/notifications')) return { unreadCount: 0 };
      if (path.startsWith('/api/v1/vocabulary/packs')) return [];
      throw new Error(`Unexpected request ${path}`);
    }),
  } as unknown as ReturnType<typeof useApiClient>);

  const view = await renderScreen(<HomeScreen />);
  expect(view.getByText('Lyreo')).toBeTruthy();
  expect(view.getByText(`home.greeting: ${expectedName}`)).toBeTruthy();
  expect(view.getByText('home.dailyGoal')).toBeTruthy();
  expect(await view.findByText('7')).toBeTruthy();
  expect(view.getByText('home.levelLabel')).toBeTruthy();
  const progress = view.getByRole('button', {
    name: 'home.metricLevel, home.levelEarned, home.levelRemaining, home.metricStreak, home.metricDiamonds',
  });
  await fireEvent.press(progress);
  expect(mockPush).toHaveBeenLastCalledWith({ pathname: APP_ROUTES.progress, params: { view: 'rewards' } });
  expect(view.queryByText('tabs.learnProgressCta')).toBeNull();
  await fireEvent.press(view.getByRole('button', { name: 'home.weekTitle' }));
  await fireEvent.press(view.getByRole('button', { name: 'tabs.learnProgressCta' }));
  expect(mockPush).toHaveBeenLastCalledWith(APP_ROUTES.progress);
  expect(view.queryByRole('button', { name: 'notifications.unreadLabel' })).toBeNull();
  await fireEvent.press(view.getByRole('button', { name: 'home.notifications, home.noUnread' }));
  expect(mockNavigate).toHaveBeenLastCalledWith(APP_ROUTES.tabs.notifications);
  await fireEvent.press(view.getByText('vocabularyHub.notebookTab'));
  expect(mockNavigate).toHaveBeenLastCalledWith({ pathname: APP_ROUTES.tabs.vocabulary, params: { view: 'notebook' } });
  const avatarButton = view.getByRole('button', {
    name: isPlus ? 'tabs.profileTitle, entitlement.badges.plus' : 'tabs.profileTitle',
  });
  if (avatarPreset) {
    const [portrait] = avatarButton.queryAll(node => node.type === 'ExpoImageFixture');
    expect(portrait.props.source).toEqual(learnerAvatarPresets.get(avatarPreset));
  } else {
    expect(view.getByText('RN')).toBeTruthy();
  }
  await fireEvent.press(avatarButton);
  expect(mockNavigate).toHaveBeenLastCalledWith(APP_ROUTES.profile);
  expect(view.getAllByText(/^home\.streak:/)).toHaveLength(1);
  expect(view.getByText('home.streak: 3')).toBeTruthy();
  expect(view.queryByText('home.xp')).toBeNull();
  expect(view.queryByText('learner@example.test')).toBeNull();
  expect(view.queryByText('home.devTools')).toBeNull();
  await fireEvent.press(view.getByRole('button', { name: 'home.shortcutLessons' }));
  expect(mockNavigate).toHaveBeenLastCalledWith(APP_ROUTES.tabs.learn);
  if (hasNext) {
    expect(view.getByText('Travel listening')).toBeTruthy();
    await fireEvent.press(view.getByRole('button', { name: 'home.allPaths' }));
    expect(mockPush).toHaveBeenLastCalledWith(APP_ROUTES.curriculum);
    await fireEvent.press(view.getByRole('button', { name: 'home.viewPath' }));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/(app)/curriculum/[pathId]', params: { pathId: 'path-1' },
    });
    await fireEvent.press(view.getByRole('button', { name: 'home.continueTitle' }));
    await waitFor(() => expect(mockPush).toHaveBeenLastCalledWith(expect.objectContaining({
      pathname: '/(app)/lessons/[lessonId]',
      params: expect.objectContaining({ lessonId: 'lesson-1' }),
    })));
  } else {
    expect(view.getByRole('link', { name: 'home.explorePaths' })).toBeTruthy();
    expect(view.getByText(hasHistory || goal === 'UNDECIDED' ? 'curriculum.title' : 'home.starterTitle')).toBeTruthy();
    expect(view.queryByText('home.continueTitle')).toBeNull();
    expect(view.queryByText('home.allPaths')).toBeNull();
  }
});
