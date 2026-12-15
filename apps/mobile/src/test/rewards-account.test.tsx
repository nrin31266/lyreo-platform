import { PortalHost } from '@rn-primitives/portal';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import PlanScreen from '../../app/(app)/plan';
import ProfileScreen from '../../app/(app)/profile';
import ProfileAvatarScreen from '../../app/(app)/profile-avatar';
import ProfileEditScreen from '../../app/(app)/profile-edit';
import ProgressScreen from '../../app/(app)/progress';
import { useApiClient } from '@/api/api-provider';
import type { ApiClient } from '@/api/client';
import { withAvatarJpeg } from '@/features/account/avatar-photo';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { NotificationsScreen } from '@/features/notifications/notifications-screen';
import { MissionList } from '@/features/progress/mission-list';
import { APP_ROUTES } from '@/navigation/routes';

const mockSetLocale = jest.fn();
const mockSetPreference = jest.fn();
jest.mock('@/auth/use-session', () => ({ useSession: () => ({ signOut: jest.fn() }) }));
jest.mock('@/providers/LocaleProvider', () => ({ useAppLocale: () => ({ locale: 'vi', setLocale: mockSetLocale }) }));
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/features/account/learner-gate', () => ({ useOptionalLearnerGate: jest.fn() }));
jest.mock('@/features/progress/learner-progress', () => ({ LearnerProgress: () => null }));
jest.mock('@/features/account/avatar-photo', () => ({ AvatarPhotoTooLarge: class extends Error {}, withAvatarJpeg: jest.fn() }));
jest.mock('expo-image', () => ({ Image: 'ExpoImageFixture' }));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(), launchCameraAsync: jest.fn(), launchImageLibraryAsync: jest.fn(),
}));
jest.mock('@/providers/AppThemeProvider', () => ({
  useAppTheme: () => ({ colors: {}, preference: 'system', setPreference: mockSetPreference }),
  useOptionalAppTheme: () => ({ colors: {}, preference: 'system', setPreference: mockSetPreference }),
}));
const mockNavigate = jest.fn();
const mockPush = jest.fn();
const mockDismiss = jest.fn();
const mockSetParams = jest.fn();
let mockPanel: string | undefined;
let mockFocused = true;
jest.mock('expo-router', () => ({
  useIsFocused: () => mockFocused,
  useFocusEffect: (effect: () => void) => require('react').useEffect(effect, [effect]),
  useRouter: () => ({ navigate: mockNavigate, push: mockPush, dismissTo: mockDismiss, setParams: mockSetParams }),
  useNavigation: () => ({ isFocused: () => mockFocused }),
  useLocalSearchParams: () => ({ view: mockPanel }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { title?: string }) => options?.title ? key + ': ' + options.title : key,
    i18n: { resolvedLanguage: 'en' },
  }),
}));

const profile = {
  learnerId: 'learner', displayName: 'Minh', goal: 'TOEIC', currentLevel: 'B1', dailyMinutes: 20,
  focusArea: 'SPEAKING', toeicTargetScore: 750, avatarPreset: 'BEAR', avatarUploadId: null, avatarUrl: null,
};
const saved = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  mockPanel = undefined;
  mockFocused = true;
  jest.mocked(useOptionalLearnerGate).mockReturnValue({
    status: 'ready', onboarded: true, me: { id: 'learner', subject: 'id', email: 'learner@example.test' },
    profile: { userId: 'learner', onboarded: true, profile }, reload: jest.fn(), markOnboarded: saved,
  });
});

function mount(element: ReactElement, request: jest.Mock, staleTime = 0) {
  jest.mocked(useApiClient).mockReturnValue({
    request: request as ApiClient['request'], requestMultipart: request as ApiClient['requestMultipart'],
  });
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime }, mutations: { gcTime: Infinity } },
  });
  return render(element, { wrapper: ({ children }) => (
    <QueryClientProvider client={cache}>
      <SafeAreaProvider initialMetrics={{
        frame: { x: 0, y: 0, width: 360, height: 720 },
        insets: { top: 24, left: 0, right: 0, bottom: 20 },
      }}>
        {children}
        <PortalHost />
      </SafeAreaProvider>
    </QueryClientProvider>
  ) });
}

it('keeps the learning overview separate from mission queries and links to rewards', async () => {
  const request = jest.fn(async (_path: string) => ({ items: [] }));
  const view = await mount(<ProgressScreen />, request);
  await waitFor(() => {
    const paths = request.mock.calls.map(([path]) => path);
    expect(paths).toEqual(expect.arrayContaining([
      expect.stringContaining('/assessment-sessions?domain=grammar&status=SUBMITTED'),
      expect.stringContaining('/assessment-sessions?domain=toeic&status=SUBMITTED'),
      expect.stringContaining('/vocabulary/sessions?status=SUBMITTED'),
    ]));
  });
  await fireEvent.press(view.getByRole('tab', { name: 'rewards.title' }));
  expect(mockSetParams).toHaveBeenCalledWith({ view: 'rewards' });
  expect(request.mock.calls.some(([path]) => path.startsWith('/api/v1/gamification/'))).toBe(false);
});

it('does not allow a duplicate claim after switching tabs and keeps confirmation when refresh fails', async () => {
  let resolveClaim!: () => void;
  const pending = new Promise<void>(resolve => { resolveClaim = resolve; });
  const mission = {
    missionId: 'm1', periodKey: 'once', recurrence: 'ONE_TIME', title: 'Study a lesson',
    progress: 1, target: 1, completed: true, claimed: false, xpReward: 5, diamondReward: 2, periodEndsAt: null,
  };
  let confirmed = false;
  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/claim')) {
      await pending;
      confirmed = true;
      return { missionId: mission.missionId, periodKey: mission.periodKey };
    }
    if (path.endsWith('/missions')) {
      if (confirmed) throw new Error('offline');
      return [mission];
    }
    return [];
  });
  const view = await mount(<MissionList online />, request);
  const label = 'rewards.claimMission: Study a lesson';
  await fireEvent.press(await view.findByRole('button', { name: label }));
  await fireEvent.press(view.getByRole('tab', { name: 'rewards.periods.WEEKLY' }));
  await fireEvent.press(view.getByRole('tab', { name: /rewards\.periods\.ONE_TIME/ }));
  const retry = await view.findByRole('button', { name: label });
  expect(retry.props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(retry);
  expect(request.mock.calls.filter(([path]) => path.endsWith('/claim'))).toHaveLength(1);
  await act(async () => resolveClaim());
  expect(await view.findByText('rewards.claimed')).toBeTruthy();
  expect(view.queryByRole('button', { name: label })).toBeNull();
});

it('keeps loaded inbox pages on a single read and opens rewards without waiting for background refetch', async () => {
  const unavailable = new Promise<never>(() => {});
  let read = false;
  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/m1/read')) { read = true; return; }
    if (read) return unavailable;
    if (path.endsWith('?size=1')) return { unreadCount: 1 };
    const old = path.includes('page=1');
    return { page: old ? 1 : 0, hasMore: !old, items: [{
      id: old ? 'm2' : 'm1', title: old ? 'Older item' : 'New badge', read: old, category: 'REWARD', body: 'Badge earned',
    }] };
  });
  const view = await mount(<NotificationsScreen />, request);
  await fireEvent.press(await view.findByRole('button', { name: 'notifications.loadMore' }));
  await view.findByText('Older item');
  await fireEvent.press(view.getAllByRole('button', { name: 'notifications.open.REWARD' })[0]);
  await waitFor(() => {
    expect(mockNavigate).toHaveBeenCalledWith({ pathname: APP_ROUTES.progress, params: { view: 'rewards' } });
    expect(view.queryByRole('button', { name: 'notifications.markRead' })).toBeNull();
  });
  expect(view.getByText('Older item')).toBeTruthy();
});

it('does not navigate if the learner changes filters while the read is pending', async () => {
  let confirm!: () => void;
  const outstanding = new Promise<void>(resolve => { confirm = resolve; });
  let read = false;
  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/m1/read')) {
      await outstanding;
      read = true;
      return;
    }
    if (path.endsWith('?size=1')) return { unreadCount: read ? 0 : 1 };
    return { page: 0, hasMore: false, items: read ? [] : [
      { id: 'm1', title: 'Practice', category: 'STUDY_REMINDER', read: false, body: 'Time to study' },
    ] };
  });
  const view = await mount(<NotificationsScreen />, request);
  await fireEvent.press(await view.findByRole('button', { name: 'notifications.open.STUDY_REMINDER' }));
  await fireEvent.press(view.getByRole('tab', { name: 'notifications.unread' }));
  await act(async () => confirm());
  expect(await view.findByText('notifications.noUnread')).toBeTruthy();
  expect(mockNavigate).not.toHaveBeenCalled();
});

it('links the learner profile to editing, photo, plan, progress and general settings', async () => {
  const request = jest.fn(async () => ({ tier: 'FREE', entitlements: [] }));
  const view = await mount(<ProfileScreen />, request);
  expect(await view.findByText('tabs.planFree')).toBeTruthy();
  expect(view.queryByText('profile.changeAvatar')).toBeNull();
  await fireEvent.press(view.getByRole('button', { name: 'profile.changeAvatar' }));
  expect(mockPush).toHaveBeenLastCalledWith(APP_ROUTES.profileAvatar);
  for (const [label, href] of [
    ['profile.edit', APP_ROUTES.profileEdit],
    ['plan.title', APP_ROUTES.plan], ['tabs.progressLink', APP_ROUTES.progress], ['settings.title', APP_ROUTES.settings],
  ]) {
    await fireEvent.press(view.getByText(label));
    expect(mockPush).toHaveBeenLastCalledWith(href);
  }
  await fireEvent.press(view.getByText('settings.theme'));
  await fireEvent.press(await view.findByRole('radio', { name: 'common:theme.dark' }));
  expect(mockSetPreference).toHaveBeenCalledWith('dark');
  await fireEvent.press(view.getByText('settings.language'));
  await fireEvent.press(await view.findByRole('radio', { name: 'profile.languageEn' }));
  expect(mockSetLocale).toHaveBeenCalledWith('en');
});

it('shows fallback gate.me.displayName when profile.displayName is null without emitting displayName in unrelated patches', async () => {
  jest.mocked(useOptionalLearnerGate).mockReturnValue({
    status: 'ready',
    onboarded: true,
    me: { id: 'learner', subject: 'id', email: 'learner@example.test', displayName: 'Dat2' },
    profile: { userId: 'learner', onboarded: true, profile: { ...profile, displayName: null } },
    reload: jest.fn(),
    markOnboarded: saved,
  });
  const request = jest.fn(async () => ({ ...profile, displayName: null, toeicTargetScore: 900 }));
  const view = await mount(<ProfileEditScreen />, request);
  expect(view.getByDisplayValue('Dat2')).toBeTruthy();
  expect(view.getByRole('button', { name: 'common:actions.save' }).props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(view.getByText('900'));
  await fireEvent.press(view.getByRole('button', { name: 'common:actions.save' }));
  await waitFor(() => expect(request).toHaveBeenCalledWith('/api/v1/learner/profile', {
    method: 'PATCH',
    body: '{"toeicTargetScore":900}',
  }));
});

it('rejects an invalid target and clears just the TOEIC score without overwriting other settings or navigating after blur', async () => {
  const request = jest.fn(async () => ({ ...profile, toeicTargetScore: null }));
  const view = await mount(<ProfileEditScreen />, request);
  const save = () => view.getByRole('button', { name: 'common:actions.save' });
  expect(save().props.accessibilityState.disabled).toBe(true);
  const target = view.getByLabelText('onboarding.toeicTargetTitle');
  await fireEvent.changeText(target, '752');
  await fireEvent.press(save());
  expect(view.getByText('onboarding.toeicInvalid')).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
  await fireEvent.changeText(target, '');
  mockFocused = false;
  await fireEvent.press(save());
  await waitFor(() => expect(saved).toHaveBeenCalledWith({ ...profile, toeicTargetScore: null }));
  expect(request).toHaveBeenCalledWith('/api/v1/learner/profile', { method: 'PATCH', body: '{"toeicTargetScore":null}' });
  expect(mockDismiss).not.toHaveBeenCalled();
});

it('offers settings when camera access is blocked and still permits a preset change', async () => {
  jest.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValue({
    granted: false, canAskAgain: false, expires: 'never', status: 'denied',
  } as ImagePicker.CameraPermissionResponse);
  const request = jest.fn(async () => ({ ...profile, avatarPreset: 'PANDA' }));
  const view = await mount(<ProfileAvatarScreen />, request);
  await fireEvent.press(view.getByRole('button', { name: 'profile.takePhoto' }));
  expect(await view.findByText('profile.openSettings')).toBeTruthy();
  expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
  expect(view.getAllByRole('radio')).toHaveLength(27);
  await fireEvent.press(view.getAllByRole('radio')[1]);
  await fireEvent.press(view.getByRole('button', { name: 'common:actions.save' }));
  await waitFor(() => expect(mockDismiss).toHaveBeenCalledWith(APP_ROUTES.profile));
  expect(request).toHaveBeenCalledWith('/api/v1/learner/profile', { method: 'PATCH', body: '{"avatarPreset":"PANDA"}' });
});

it('does not start a photo upload after the learner leaves during JPEG processing', async () => {
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
    canceled: false, assets: [{ uri: 'file:///photo.jpg', width: 600, height: 600 }],
  });
  jest.mocked(withAvatarJpeg).mockImplementationOnce(async (_uri, upload) => {
    mockFocused = false;
    return upload({} as Parameters<typeof upload>[0]);
  });
  const request = jest.fn();
  const view = await mount(<ProfileAvatarScreen />, request);
  await fireEvent.press(view.getByRole('button', { name: 'profile.choosePhoto' }));
  await fireEvent.press(view.getByRole('button', { name: 'common:actions.save' }));
  expect(await view.findByText('profile.saveFailed')).toBeTruthy();
  expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(expect.objectContaining({
    allowsEditing: false, exif: false, base64: false,
  }));
  expect(withAvatarJpeg).toHaveBeenCalledWith('file:///photo.jpg', expect.any(Function));
  expect(request).not.toHaveBeenCalled();
  expect(mockDismiss).not.toHaveBeenCalled();
});

it('shows the exhausted plan capacity without inventing usage for an unmetered grant', async () => {
  const request = jest.fn(async () => ({ tier: 'FREE', entitlements: [
    { featureKey: 'vocabulary.saved-cards', granted: true, limit: 10, used: 10, remaining: 0, lockReason: 'QUOTA_EXCEEDED' },
    { featureKey: 'grammar.advanced', granted: true },
  ] }));
  const view = await mount(<PlanScreen />, request);
  expect(await view.findByText('plan.locks.QUOTA_EXCEEDED')).toBeTruthy();
  expect(view.getAllByRole('progressbar')).toHaveLength(1);
  expect(view.getByRole('progressbar').props.accessibilityValue.now).toBe(100);
  expect(view.getByText('plan.available')).toBeTruthy();
});

it('shows daily personal YouTube creation usage, remaining limit and reset time in the plan quotas section', async () => {
  const request = jest.fn(async () => ({
    tier: 'FREE',
    entitlements: [
      {
        featureKey: 'lesson.youtube.create',
        granted: true,
        limitType: 'PERIOD_USAGE',
        limit: 2,
        used: 1,
        remaining: 1,
        resetAt: '2026-12-15T17:00:00Z',
        lockReason: null,
      },
    ],
  }));
  const view = await mount(<PlanScreen />, request);
  expect(await view.findByText('plan.features.lesson_youtube_create')).toBeTruthy();
  expect(view.getByText('plan.quotas')).toBeTruthy();
  expect(view.getByText('1 / 2')).toBeTruthy();
  expect(view.getByRole('progressbar').props.accessibilityValue.now).toBe(50);
  expect(view.getByText('plan.resetsUtc')).toBeTruthy();
});

it('preserves the draft across a profile refresh and only patches the chosen goal', async () => {
  const request = jest.fn(async () => ({ ...profile, toeicTargetScore: 900 }));
  const view = await mount(<ProfileEditScreen />, request);
  await fireEvent.press(view.getByText('profile.clearScore'));
  expect(view.getByText('profile.scoreWillClear')).toBeTruthy();
  await fireEvent.press(view.getByText('900'));
  expect(view.queryByText('profile.scoreWillClear')).toBeNull();
  const gate = jest.mocked(useOptionalLearnerGate)();
  if (gate?.status !== 'ready') throw new Error('expected a loaded profile');
  jest.mocked(useOptionalLearnerGate).mockReturnValue({
    ...gate, profile: { ...gate.profile, profile: { ...profile, dailyMinutes: 40 } },
  });
  await view.rerender(<ProfileEditScreen />);
  await fireEvent.press(view.getByRole('button', { name: 'common:actions.save' }));
  await waitFor(() => expect(mockDismiss).toHaveBeenCalledWith(APP_ROUTES.profile));
  expect(request).toHaveBeenCalledWith('/api/v1/learner/profile', { method: 'PATCH', body: '{"toeicTargetScore":900}' });
});

it('does not assume a tier, display invalid UTC dates or invent a usage bar', async () => {
  const request = jest.fn(async () => ({ tier: 'UNKNOWN', validUntil: 'invalid', entitlements: [
    { featureKey: 'chat.tutor', granted: false, lockReason: 'FEATURE_UNAVAILABLE', limit: 0, used: 0, resetAt: 'invalid' },
    { featureKey: 'grammar.advanced', granted: true, limit: 10, used: null },
  ] }));
  const view = await mount(<PlanScreen />, request);
  expect(await view.findByText('plan.available')).toBeTruthy();
  for (const text of ['tabs.planFree', 'lessons.plus', 'plan.validUntil', 'plan.resetsUtc']) {
    expect(view.queryByText(text)).toBeNull();
  }
  expect(view.queryByRole('progressbar')).toBeNull();
});

describe('offline account actions', () => {
  afterEach(async () => {
    await act(async () => { onlineManager.setOnline(true); });
  });

  it('replaces a paused skeleton with an offline message and lets the learner retry a failed reconnect', async () => {
    const request = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ tier: 'FREE', entitlements: [] });
    onlineManager.setOnline(false);
    const view = await mount(<PlanScreen />, request);
    expect(view.getByText('plan.offline')).toBeTruthy();
    expect(view.queryByText('tabs.planFree')).toBeNull();
    expect(request).not.toHaveBeenCalled();
    await act(async () => { onlineManager.setOnline(true); });
    await fireEvent.press(await view.findByText('common:actions.retry'));
    expect(await view.findByText('tabs.planFree')).toBeTruthy();
    expect(view.queryByText('plan.offline')).toBeNull();
  });

  it('labels even a fresh plan as cached offline, then refreshes the displayed tier on reconnect', async () => {
    const request = jest.fn().mockResolvedValueOnce({ tier: 'PLUS', entitlements: [] })
      .mockResolvedValue({ tier: 'FREE', entitlements: [] });
    const view = await mount(<PlanScreen />, request, 30_000);
    expect(await view.findByText('lessons.plus')).toBeTruthy();
    await act(async () => { onlineManager.setOnline(false); });
    expect(view.getByText('plan.stale')).toBeTruthy();
    expect(view.getByText('lessons.plus')).toBeTruthy();
    await act(async () => { onlineManager.setOnline(true); });
    expect(await view.findByText('tabs.planFree')).toBeTruthy();
    expect(view.queryByText('plan.stale')).toBeNull();
  });

  it.each(['profile', 'preset', 'photo'])('keeps the %s draft and only saves on an explicit online press', async kind => {
    const request = jest.fn().mockResolvedValue(profile);
    onlineManager.setOnline(false);
    const view = await mount(kind === 'profile' ? <ProfileEditScreen /> : <ProfileAvatarScreen />, request);
    if (kind === 'profile') await fireEvent.press(view.getByText('900'));
    else if (kind === 'preset') await fireEvent.press(view.getAllByRole('radio')[1]);
    else {
      jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValueOnce({
        canceled: false, assets: [{ uri: 'file:///draft.jpg', width: 640, height: 480 }],
      });
      jest.mocked(withAvatarJpeg).mockImplementationOnce(async (_uri, upload) => upload({} as Parameters<typeof upload>[0]));
      await fireEvent.press(view.getByText('profile.choosePhoto'));
    }
    const save = () => view.getByRole('button', { name: 'common:actions.save' });
    expect(view.getByText('profile.offline')).toBeTruthy();
    expect(save().props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(save());
    await act(async () => { onlineManager.setOnline(true); });
    expect(view.queryByText('profile.offline')).toBeNull();
    expect(save().props.accessibilityState.disabled).toBe(false);
    expect(request).not.toHaveBeenCalled();
    expect(withAvatarJpeg).not.toHaveBeenCalled();
    await fireEvent.press(save());
    await waitFor(() => expect(mockDismiss).toHaveBeenCalledWith(APP_ROUTES.profile));
    expect(request).toHaveBeenCalledTimes(1);
    if (kind === 'photo') {
      expect(withAvatarJpeg).toHaveBeenCalledWith('file:///draft.jpg', expect.any(Function));
      expect(request).toHaveBeenCalledWith('/api/v1/learner/profile/avatar', expect.any(Function), { method: 'PUT' });
    } else {
      expect(request).toHaveBeenCalledWith('/api/v1/learner/profile', {
        method: 'PATCH', body: kind === 'profile' ? '{"toeicTargetScore":900}' : '{"avatarPreset":"PANDA"}',
      });
    }
  });
});
