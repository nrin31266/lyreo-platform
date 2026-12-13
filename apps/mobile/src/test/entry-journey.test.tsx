import { mobileI18nResources } from '@lyreo/i18n';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import OnboardingRoute from '../../app/(app)/onboarding';
import RegisterRoute from '../../app/register';
import SignInRoute from '../../app/sign-in';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { useSession } from '@/auth/use-session';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { APP_ROUTES } from '@/navigation/routes';

let mockAuthCopy: Record<string, string> | undefined;
const mockReplace = jest.fn();
const mockRouter = { replace: mockReplace };
const mockRedirect = jest.fn((_props: unknown) => null);
jest.mock('@/auth/use-session', () => ({ useSession: jest.fn() }));
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/features/account/learner-gate', () => ({ useOptionalLearnerGate: jest.fn() }));
jest.mock('expo-image', () => ({ Image: 'ExpoImageFixture' }));
jest.mock('@/providers/AppThemeProvider', () => {
  const { getSemanticTheme } = require('@/theme');
  const theme = { mode: 'dark', colors: getSemanticTheme('dark') };
  return { useAppTheme: () => theme, useOptionalAppTheme: () => theme };
});
jest.mock('expo-router', () => ({
  useFocusEffect: (fn: () => void) => jest.requireActual('react').useEffect(fn, [fn]),
  useRouter: () => mockRouter,
  Redirect: (props: unknown) => mockRedirect(props),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { minutes?: number; score?: number }) =>
      mockAuthCopy && key.startsWith('auth.') ? mockAuthCopy[key.slice(5)]
        : values?.minutes ? key + ':' + values.minutes : values?.score ? key + ':' + values.score : key,
  }),
}));

function page(screen: ReactElement) {
  return <SafeAreaProvider initialMetrics={{
    frame: { x: 0, y: 0, width: 340, height: 640 },
    insets: { top: 24, left: 0, right: 0, bottom: 16 },
  }}>{screen}</SafeAreaProvider>;
}

const markOnboarded = jest.fn();
const request = jest.fn();
const saved = {
  goal: 'TOEIC', currentLevel: 'B2', toeicTargetScore: 750, dailyMinutes: 30,
  starterSuggestion: { topic: 'TOEIC', dailyMinutes: 30, difficulty: 'INTERMEDIATE' },
};
const session = {
  status: 'unauthenticated' as const,
  initializing: false, authenticating: false, error: null, signOut: jest.fn(),
  login: jest.fn(), register: jest.fn(), clearError: jest.fn(), retryInitialization: jest.fn(),
  refreshSession: jest.fn(), getValidAccessToken: jest.fn(), invalidateSession: jest.fn(),
};

beforeEach(() => {
  jest.clearAllMocks();
  request.mockReset();
  mockAuthCopy = undefined;
  jest.mocked(useApiClient).mockReturnValue({ request });
  jest.mocked(useSession).mockReturnValue(session);
  jest.mocked(useOptionalLearnerGate).mockReturnValue({
    status: 'ready', onboarded: false, markOnboarded, reload: jest.fn(),
    me: { id: 'learner', subject: 'learner', email: 'user@example.test', roles: ['LEARNER'] },
    profile: { userId: 'learner', onboarded: false, profile: null },
  });
});

it('submits a username with the keyboard, remasks passwords and locks account switching during login', async () => {
  const view = await render(page(<SignInRoute />));
  const password = view.getByLabelText('auth.passwordLabel');
  await fireEvent.changeText(view.getByLabelText('auth.identifierLabel'), '  learner  ');
  await fireEvent.changeText(password, '  padded  ');
  await fireEvent.press(view.getByLabelText('auth.showPassword'));
  await fireEvent(password, 'submitEditing');
  expect(session.login).toHaveBeenCalledWith('learner', '  padded  ');
  expect(password.props.secureTextEntry).toBe(true);
  jest.mocked(useSession).mockReturnValue({ ...session, authenticating: true });
  await view.rerender(page(<SignInRoute />));
  expect(view.getByRole('button', { name: 'auth.signingIn' }).props.accessibilityState.busy).toBe(true);
  expect(password.props.editable).toBe(false);
  await fireEvent.press(view.getByText('auth.register'));
  expect(mockReplace).not.toHaveBeenCalled();
  await view.unmount();
});

it('keeps invalid registration local and clears stale errors when switching to sign-in', async () => {
  jest.mocked(useSession).mockReturnValue({ ...session, error: 'emailAlreadyRegistered' });
  const view = await render(page(<RegisterRoute />));
  await fireEvent.changeText(view.getByLabelText('auth.emailLabel'), 'not-email');
  await fireEvent.changeText(view.getByLabelText('auth.passwordLabel'), '        ');
  await fireEvent.press(view.getByRole('button', { name: 'auth.register' }));
  expect(view.getByText('auth.invalidEmail')).toBeTruthy();
  expect(view.getByText('auth.requiredDisplayName')).toBeTruthy();
  expect(view.getByText('auth.requiredPassword')).toBeTruthy();
  expect(session.register).not.toHaveBeenCalled();
  session.clearError.mockClear();
  await fireEvent.press(view.getByRole('button', { name: 'auth.signIn' }));
  expect(session.clearError).toHaveBeenCalledTimes(1);
  expect(mockReplace).toHaveBeenCalledWith(APP_ROUTES.signIn);
  await view.unmount();
});

it.each(['vi', 'en'] as const)('guides %s registration recovery only for an uncertain result', async locale => {
  const copy = mobileI18nResources[locale].mobile.auth;
  mockAuthCopy = copy;
  const view = await render(page(<RegisterRoute />));
  await fireEvent.changeText(view.getByLabelText(copy.displayNameLabel), 'Minh Anh');
  await fireEvent.changeText(view.getByLabelText(copy.emailLabel), 'learner@example.test');
  await fireEvent.changeText(view.getByLabelText(copy.passwordLabel), 'Example passphrase');
  await fireEvent.press(view.getByRole('button', { name: copy.register }));
  expect(session.register).toHaveBeenCalledTimes(1);

  // The session provider maps a temporary 503 when issuing tokens to identityUnavailable.
  jest.mocked(useSession).mockReturnValue({ ...session, error: 'identityUnavailable' });
  await view.rerender(page(<RegisterRoute />));
  expect(view.getByText(locale === 'vi' ? /thử đăng nhập.*trước khi đăng ký lại/ : /signing in.*before registering again/)).toBeTruthy();
  expect(view.queryByText(copy.emailAlreadyRegistered)).toBeNull();
  jest.mocked(useSession).mockReturnValue({ ...session, error: 'weakPassword' });
  await view.rerender(page(<RegisterRoute />));
  expect(view.getByText(copy.weakPassword)).toBeTruthy();
  expect(view.queryByText(copy.registrationUnconfirmed)).toBeNull();
  await view.unmount();
});

async function choosePath() {
  const view = await render(page(<OnboardingRoute />));
  await fireEvent.press(view.getByText('onboarding.next'));
  expect(view.getByText('onboarding.step1Title')).toBeTruthy();
  await fireEvent.press(view.getByText('onboarding.goals.TOEIC'));
  await fireEvent.changeText(view.getByLabelText('onboarding.toeicTargetTitle'), '602');
  expect(view.getByText('onboarding.toeicInvalid')).toBeTruthy();
  await fireEvent.press(view.getByLabelText('onboarding.increaseScore'));
  expect(view.getByLabelText('onboarding.toeicTargetTitle').props.value).toBe('605');
  await fireEvent.press(view.getByText('750'));
  await fireEvent.press(view.getByText('onboarding.next'));
  await fireEvent.press(view.getByText('onboarding.next'));
  expect(view.getByText('onboarding.step2Title')).toBeTruthy();
  await fireEvent.press(view.getByText('onboarding.levels.B2'));
  await fireEvent.press(view.getByText('onboarding.next'));
  return view;
}

it('saves one exact plan, disables edits while saving and leaves the result for Home', async () => {
  let finish!: (data: typeof saved) => void;
  request.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const view = await choosePath();
  const input = view.getByLabelText('onboarding.dailyMinutesCustom');
  await fireEvent.changeText(input, '999');
  await fireEvent.press(view.getByText('onboarding.finish'));
  expect(request).not.toHaveBeenCalled();
  expect(view.getByText('onboarding.dailyMinutesInvalid')).toBeTruthy();
  await fireEvent.press(view.getByText('onboarding.minuteOption:30'));
  await fireEvent.press(view.getByText('onboarding.finish'));
  await fireEvent.press(view.getByText('onboarding.saving'));
  await fireEvent.press(view.getByText('onboarding.back'));
  expect(input.props.editable).toBe(false);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith('/api/v1/learner/onboarding', expect.objectContaining({ method: 'PUT' }));
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({
    goal: 'TOEIC', currentLevel: 'B2', dailyMinutes: 30, toeicTargetScore: 750,
  });
  await act(async () => finish(saved));
  expect(markOnboarded).toHaveBeenCalledWith(saved);
  expect(view.getByText('onboarding.targetSummary:750')).toBeTruthy();
  expect(view.queryByText('onboarding.savedPlanDiffers')).toBeNull();
  await fireEvent.press(view.getByText('onboarding.startLearning'));
  expect(mockReplace).toHaveBeenCalledWith(APP_ROUTES.tabs.home);
  await view.unmount();
});

it('returns to the rejected field, keeps other answers and drops a hidden TOEIC target after switching goals', async () => {
  request.mockRejectedValueOnce(new ApiError({ kind: 'validation', detail: 'backend detail',
    fieldErrors: [{ field: 'toeicTargetScore', message: 'internal validation detail' }] }))
    .mockRejectedValueOnce(new ApiError({ kind: 'network' }))
    .mockResolvedValueOnce({ ...saved, goal: 'WORK', starterSuggestion: null, toeicTargetScore: null });
  const view = await choosePath();
  await fireEvent.changeText(view.getByLabelText('onboarding.dailyMinutesCustom'), '19');
  await fireEvent.press(view.getByText('onboarding.finish'));
  expect(await view.findByText('onboarding.toeicInvalid')).toBeTruthy();
  expect(view.queryByText(/backend detail|internal validation detail/)).toBeNull();
  await fireEvent.press(view.getByText('onboarding.goals.WORK'));
  await fireEvent.press(view.getByText('onboarding.next'));
  await fireEvent.press(view.getByText('onboarding.next'));
  expect(view.getByLabelText('onboarding.dailyMinutesCustom').props.value).toBe('19');
  await fireEvent.press(view.getByText('onboarding.finish'));
  expect(await view.findByText('api.networkError')).toBeTruthy();
  await fireEvent.press(view.getByText('onboarding.finish'));
  await waitFor(() => expect(markOnboarded).toHaveBeenCalledTimes(1));
  // The first request may have been saved before a timeout; Core returns the persisted 30, not the draft 19.
  expect(view.getByText('onboarding.savedPlanDiffers')).toBeTruthy();
  expect(view.getByText('onboarding.dailyMinutesUnit:30')).toBeTruthy();
  expect(JSON.parse(request.mock.calls[2][1].body)).toEqual({
    goal: 'WORK', currentLevel: 'B2', dailyMinutes: 19, toeicTargetScore: null,
  });
  await view.unmount();
});

it('ignores a late result after leaving a session', async () => {
  let finish!: (data: typeof saved) => void;
  request.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const view = await choosePath();
  await fireEvent.press(view.getByText('onboarding.finish'));
  const signal = request.mock.calls[0][1].signal as AbortSignal;
  await view.unmount();
  expect(signal.aborted).toBe(true);
  await act(async () => finish(saved));
  expect(markOnboarded).not.toHaveBeenCalled();
});

it('does not let a deep link reopen onboarding for an existing learner', async () => {
  jest.mocked(useOptionalLearnerGate).mockReturnValue({
    status: 'ready', onboarded: true, markOnboarded, reload: jest.fn(),
    me: { id: 'learner', subject: 'learner', email: 'user@example.test', roles: ['LEARNER'] },
    profile: { userId: 'learner', onboarded: true, profile: null },
  });
  const view = await render(page(<OnboardingRoute />));
  expect(mockRedirect).toHaveBeenCalledWith({ href: APP_ROUTES.tabs.home });
  expect(view.queryByText('onboarding.step1Title')).toBeNull();
  expect(request).not.toHaveBeenCalled();
  await view.unmount();
});

it('preserves the learner’s choices when navigating back to revise a goal', async () => {
  const view = await choosePath();
  await fireEvent.changeText(view.getByLabelText('onboarding.dailyMinutesCustom'), '21');
  await fireEvent.press(view.getByText('onboarding.back'));
  expect(view.getByRole('radio', { checked: true }).props.accessibilityLabel).toContain('onboarding.levels.B2');
  await fireEvent.press(view.getByText('onboarding.back'));
  expect(view.getByLabelText('onboarding.toeicTargetTitle').props.value).toBe('750');
  await fireEvent.press(view.getByText('onboarding.next'));
  await fireEvent.press(view.getByText('onboarding.next'));
  expect(view.getByLabelText('onboarding.dailyMinutesCustom').props.value).toBe('21');
  expect(request).not.toHaveBeenCalled();
  await view.unmount();
});
