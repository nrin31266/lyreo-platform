import { PortalHost } from '@rn-primitives/portal';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { Image } from 'expo-image';
import type { ReactElement } from 'react';
import { I18nextProvider } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import SettingsScreen from '../../app/(app)/settings';
import UiKitGallery from '../../app/dev/ui-kit';
import { ErrorState } from '../components/states/error-state';
import { Button } from '../components/ui/button';
import { Dialog } from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import { mascotMoods } from '../components/ui/mascot';
import { useModalOverlayActive } from '../components/ui/modal-overlay';
import { ProgressBar } from '../components/ui/progress-bar';
import { ProgressRing } from '../components/ui/progress-ring';
import { Sheet } from '../components/ui/sheet';
import { Text } from '../components/ui/text';
import { ToastProvider } from '../components/ui/toast';
import { defaultLearnerPreferences } from '../features/preferences/api';
import { mobileI18n } from '../i18n';
import { purgeAudioCache } from '../media/audio-cache';
import { AppThemeProvider } from '../providers/AppThemeProvider';
import { LocaleProvider } from '../providers/LocaleProvider';

jest.mock('react-native-reanimated', () => ({ ...jest.requireActual('react-native-reanimated/mock'), useReducedMotion: () => true }));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-router', () => ({
  Redirect: () => null,
  useRouter: () => ({ push: jest.fn(), canGoBack: jest.fn(() => true), back: jest.fn() }),
}));

const mockSettingsClient = { request: jest.fn() };
jest.mock('@/api/api-provider', () => ({
  useApiClient: () => mockSettingsClient,
}));
jest.mock('@/auth/use-session', () => ({
  useSession: () => ({ signOut: jest.fn() }),
}));
jest.mock('@react-native-community/netinfo', () => ({
  useNetInfo: () => ({ isConnected: true, isInternetReachable: true }),
}));
jest.mock('@/media/audio-cache', () => ({
  purgeAudioCache: jest.fn().mockResolvedValue(undefined),
  getAudioCacheStats: jest.fn().mockResolvedValue({ entryCount: 2, totalBytes: 2048 }),
}));

jest.mock('lucide-react-native', () => {
  const { View } = require('react-native');
  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === '__esModule') return true;
        return function MockLucideIcon(props: Record<string, unknown>) {
          return <View testID={`icon-${String(prop)}`} {...props} />;
        };
      },
    },
  );
});

jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-system-ui', () => ({
  setBackgroundColorAsync: jest.fn().mockResolvedValue(undefined),
}));

const initialMetrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

function renderWithProviders(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { gcTime: 0 } },
  });
  return render(
    <SafeAreaProvider initialMetrics={initialMetrics}>
      <I18nextProvider i18n={mobileI18n}>
        <LocaleProvider>
          <AppThemeProvider>
            <QueryClientProvider client={queryClient}>
              <ToastProvider>
                {ui}
                <PortalHost />
              </ToastProvider>
            </QueryClientProvider>
          </AppThemeProvider>
        </LocaleProvider>
      </I18nextProvider>
    </SafeAreaProvider>,
  );
}

describe('UI Kit primitives', () => {
  it('renders Button sizes, blocks presses when loading or disabled', async () => {
    const onPress = jest.fn();
    const view = await render(
      <>
        <Button size="xs" shape="pill" fullWidth onPress={onPress}>
          Extra small
        </Button>
        <Button size="sm" onPress={onPress}>
          Small
        </Button>
        <Button size="default" onPress={onPress}>
          Default
        </Button>
        <Button size="lg" onPress={onPress}>
          Large
        </Button>
        <Button loading onPress={onPress}>
          Saving
        </Button>
        <Button disabled onPress={onPress}>
          Disabled
        </Button>
      </>,
    );

    const extraSmallBtn = view.getByRole('button', { name: 'Extra small' });
    const smallBtn = view.getByRole('button', { name: 'Small' });
    const defaultBtn = view.getByRole('button', { name: 'Default' });
    const largeBtn = view.getByRole('button', { name: 'Large' });
    const loadingBtn = view.getByRole('button', { name: 'Saving' });
    const disabledBtn = view.getByRole('button', { name: 'Disabled' });

    expect(extraSmallBtn.props.className).toContain('min-h-8');
    expect(extraSmallBtn.props.className).toContain('rounded-full');
    expect(extraSmallBtn.props.className).toContain('w-full');
    expect(extraSmallBtn.props.hitSlop).toBe(8);
    expect(smallBtn.props.className).toContain('min-h-10');
    expect(defaultBtn.props.className).toContain('min-h-12');
    expect(defaultBtn.props.hitSlop).toBe(0);
    expect(largeBtn.props.className).toContain('min-h-14');
    expect(largeBtn.props.hitSlop).toBe(0);
    expect(loadingBtn.props.accessibilityState).toEqual({ disabled: true, busy: true });

    await fireEvent.press(smallBtn);
    await fireEvent.press(defaultBtn);
    await fireEvent.press(largeBtn);
    await fireEvent.press(loadingBtn);
    await fireEvent.press(disabledBtn);

    expect(onPress).toHaveBeenCalledTimes(3);
  });

  it('displays Input error message instead of helper text', async () => {
    const view = await render(
      <Input label="Goal" helperText="Helpful hint" error="Must be 3+ chars" />,
    );
    expect(view.getByText('Goal')).toBeTruthy();
    expect(view.getByText('Must be 3+ chars')).toBeTruthy();
    expect(view.queryByText('Helpful hint')).toBeNull();
    expect(view.getByLabelText('Goal').props.accessibilityHint).toBe('Must be 3+ chars');
  });

  it('sets stable timer digits and disables Android text font padding', async () => {
    const view = await render(<Text numeric>00:42</Text>);
    expect(StyleSheet.flatten(view.getByText('00:42').props.style)).toMatchObject({
      includeFontPadding: false,
      fontVariant: ['tabular-nums'],
    });
  });

  it('clamps ProgressBar values between 0 and 100', async () => {
    const view = await render(
      <>
        <ProgressBar value={-25} />
        <ProgressBar value={145} />
        <ProgressBar value={Number.NaN} />
        <ProgressBar value={42.6} accessibilityLabel="Listening" tone="warning" />
        <ProgressRing value={53} accessibilityLabel="Target" size={92} tone="accent" />
      </>,
    );

    const bars = view.getAllByRole('progressbar');
    expect(bars[0].props.accessibilityValue).toEqual({ min: 0, max: 100, now: 0 });
    expect(bars[1].props.accessibilityValue).toEqual({ min: 0, max: 100, now: 100 });
    expect(bars[2].props.accessibilityValue).toEqual({ min: 0, max: 100, now: 0 });
    expect(bars[3].props.accessibilityValue).toEqual({ min: 0, max: 100, now: 43 });
    expect(view.getByRole('progressbar', { name: 'Listening' })).toBe(bars[3]);
    expect(view.getByRole('progressbar', { name: 'Target' }).props.accessibilityValue.now).toBe(53);
  });

  it('opens and closes Sheet cleanly via PortalHost', async () => {
    const onClose = jest.fn();
    const view = await render(
      <SafeAreaProvider initialMetrics={initialMetrics}>
        <Sheet open={false} onClose={onClose} title="Lesson details" closeLabel="Dismiss">
          <Text>Sheet body</Text>
        </Sheet>
        <PortalHost />
      </SafeAreaProvider>,
    );

    expect(view.queryByText('Lesson details')).toBeNull();

    await view.rerender(
      <SafeAreaProvider initialMetrics={initialMetrics}>
        <Sheet open onClose={onClose} title="Lesson details" closeLabel="Dismiss">
          <Text>Sheet body</Text>
        </Sheet>
        <PortalHost />
      </SafeAreaProvider>,
    );

    expect(await view.findByText('Lesson details')).toBeTruthy();
    expect(view.getByText('Sheet body')).toBeTruthy();

    const closeButtons = view.getAllByRole('button', { name: 'Dismiss' });
    await fireEvent.press(closeButtons[closeButtons.length - 1]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders ErrorState correlationId and triggers onRetry', async () => {
    const onRetry = jest.fn();
    const view = await renderWithProviders(
      <ErrorState correlationId="req-abc-123" onRetry={onRetry} />,
    );

    expect(view.getByText('req-abc-123')).toBeTruthy();
    await fireEvent.press(view.getByRole('button'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders UiKitGallery and toggles interactive controls', async () => {
    const view = await renderWithProviders(<UiKitGallery />);
    const openCategory = async (name: 'study' | 'navigation' | 'foundation' | 'controls' | 'feedback' | 'mascot') => {
      await fireEvent.press(view.getByRole('button', { name: mobileI18n.t(`ui.galleryCategory.${name}`) }));
    };

    const question = view.getByRole('button', { name: mobileI18n.t('ui.studyPatterns.flagged', { number: '3' }) });
    await fireEvent.press(question);
    expect(question.props.accessibilityState.selected).toBe(true);
    expect(view.getByRole('progressbar').props.accessibilityValue.now).toBe(75);
    expect(view.getByText(mobileI18n.t('lexicon.pos.noun'))).toBeTruthy();
    expect(view.getByText(mobileI18n.t('lexicon.pos.phrasalVerb'))).toBeTruthy();
    expect(view.getByText(mobileI18n.t('onboarding.difficulties.ADVANCED'))).toBeTruthy();
    const sampleMeaning = mobileI18n.t('ui.studyPatterns.flashcardMeaning');
    expect(view.queryByText(sampleMeaning)).toBeNull();
    await fireEvent.press(view.getByRole('button', { name: mobileI18n.t('vocabularyFlashcards.flip') }));
    expect(view.getByText(sampleMeaning)).toBeTruthy();
    const option = view.getByRole('radio', { name: 'B. make' });
    await fireEvent.press(option);
    expect(option.props.accessibilityState.checked).toBe(true);
    const word = view.getByRole('button', { name: 'would' });
    await fireEvent.press(word);
    expect(word.props.accessibilityState.selected).toBe(true);
    await fireEvent.press(word);
    expect(word.props.accessibilityState.selected).toBe(false);
    const cue = view.getByRole('button', { name: /00:14/ });
    await fireEvent.press(cue);
    expect(cue.props.accessibilityState.selected).toBe(true);

    await openCategory('navigation');
    expect(view.getByText('TOEIC · B1')).toBeTruthy();
    const freePlan = mobileI18n.t('tabs.planFree');
    await fireEvent.press(view.getByRole('tab', { name: freePlan }));
    expect(view.getByRole('tab', { name: freePlan, selected: true })).toBeTruthy();
    await fireEvent.press(view.getByRole('tab', { name: mobileI18n.t('notifications.unreadLabel', { count: 2 }) }));
    await fireEvent.press(view.getByRole('switch', { name: mobileI18n.t('ui.unreadPreview') }));
    expect(view.getByRole('tab', { name: mobileI18n.t('notifications.title'), selected: true })).toBeTruthy();
    expect(view.getByText('7')).toBeTruthy();
    await fireEvent.press(view.getByRole('switch', { name: mobileI18n.t('ui.activeStreakPreview') }));
    expect(view.getByText('0')).toBeTruthy();

    await openCategory('foundation');
    await waitFor(() => {
      expect(view.getAllByText(/Đặng Hữu Lễ đạt 895\/990 điểm TOEIC/).length).toBeGreaterThanOrEqual(2);
    });
    expect(view.queryByRole('radio', { name: 'B. make' })).toBeNull();

    await openCategory('mascot');
    expect(mascotMoods).toHaveLength(26);
    for (const mood of mascotMoods) {
      expect(view.getByText(mood)).toBeTruthy();
    }
    await openCategory('controls');
    const switchName = mobileI18n.t('ui.switchLabel');
    await fireEvent.press(view.getByRole('switch', { name: switchName }));
    expect(view.getByRole('switch', { name: switchName }).props.accessibilityState.checked).toBe(false);

    const checkboxName = mobileI18n.t('ui.checkboxLabel');
    await fireEvent.press(view.getByRole('checkbox', { name: checkboxName }));
    expect(view.getByRole('checkbox', { name: checkboxName }).props.accessibilityState.checked).toBe(true);

    const searchField = view.getByPlaceholderText(mobileI18n.t('ui.searchPlaceholder'));
    await fireEvent.changeText(searchField, 'listening');
    await fireEvent.press(view.getByRole('button', { name: mobileI18n.t('ui.clearSearch') }));
    expect(view.getByPlaceholderText(mobileI18n.t('ui.searchPlaceholder')).props.value).toBe('');

    await fireEvent.press(view.getByRole('button', { name: mobileI18n.t('ui.sheetAction') }));
    expect(await view.findByText(mobileI18n.t('ui.sheetTitle'))).toBeTruthy();
    await fireEvent.press(view.getAllByRole('button', { name: mobileI18n.t('common:actions.close') })[0]);

    await openCategory('feedback');
    await fireEvent.press(view.getByRole('button', { name: mobileI18n.t('ui.toastAction') }));
    expect(await view.findByText(mobileI18n.t('ui.toastBody'))).toBeTruthy();
  });

  it('opens the centered dialog through the shared portal', async () => {
    const view = await renderWithProviders(<UiKitGallery />);
    await fireEvent.press(view.getByRole('button', { name: mobileI18n.t('ui.galleryCategory.feedback') }));
    await fireEvent.press(view.getByRole('button', { name: mobileI18n.t('ui.dialogAction') }));
    expect(await view.findByText(mobileI18n.t('ui.dialogBody'))).toBeTruthy();
    const closeButtons = view.getAllByRole('button', { name: mobileI18n.t('common:actions.close') });
    await fireEvent.press(closeButtons[0]);
    expect(view.queryByText(mobileI18n.t('ui.dialogBody'))).toBeNull();
  });

  it('hides background controls from accessibility while an overlay is active', async () => {
    function ModalHarness({ open }: { open: boolean }) {
      const modalActive = useModalOverlayActive();
      return (
        <>
          <View importantForAccessibility={modalActive ? 'no-hide-descendants' : 'auto'}>
            <Button>Background action</Button>
          </View>
          <Dialog open={open} onClose={jest.fn()} title="Confirmation">
            <Text>Are you ready?</Text>
          </Dialog>
        </>
      );
    }

    const view = await renderWithProviders(<ModalHarness open />);
    expect(view.getByRole('header', { name: 'Confirmation' })).toBeTruthy();
    expect(view.queryByRole('button', { name: 'Background action' })).toBeNull();
    await view.unmount();

    const reopened = await renderWithProviders(<ModalHarness open={false} />);
    expect(reopened.getByRole('button', { name: 'Background action' })).toBeTruthy();
  });
});

it('keeps local tools available while learner preferences fail to load', async () => {
  mockSettingsClient.request
    .mockReset()
    .mockRejectedValueOnce(new Error('Could not load preferences'))
    .mockResolvedValueOnce({ ...defaultLearnerPreferences, defaultPlaybackSpeed: 1.25 });
  const view = await renderWithProviders(<SettingsScreen />);

  expect(await view.findByText(mobileI18n.t('settings.loadFailed'))).toBeTruthy();
  expect(view.queryByText(mobileI18n.t('settings.defaultPlaybackSpeed'))).toBeNull();
  expect(view.getByRole('button', { name: mobileI18n.t('settings.clearCache'), disabled: false })).toBeTruthy();
  expect(view.getByRole('button', {
    name: `${mobileI18n.t('settings.resetDisplay')} ${mobileI18n.t('settings.resetDisplayHint')}`,
    disabled: true,
  })).toBeTruthy();
  expect(view.getByText(mobileI18n.t('settings.appVersion'))).toBeTruthy();

  await fireEvent.press(view.getByRole('button', { name: mobileI18n.t('common:actions.retry') }));
  expect(await view.findByText('1.25×')).toBeTruthy();
});

it('auto-saves both audio defaults and resets only the lesson display preferences', async () => {
  let saved = {
    ...defaultLearnerPreferences,
    translation: 'ALWAYS',
    sentenceIpa: 'OFF',
    vocabularyNotes: 'TAP_TO_SHOW',
    grammarNotes: 'OFF',
    thoughtGroups: false,
    karaokeHighlighting: false,
    properNounHints: false,
  };
  mockSettingsClient.request.mockReset().mockImplementation(async (_path, options) => {
    if (options?.method === 'PUT') saved = JSON.parse(options.body);
    return saved;
  });
  const view = await renderWithProviders(<SettingsScreen />);

  await fireEvent.press(await view.findByText(mobileI18n.t('settings.preferredAccent')));
  await fireEvent.press(await view.findByRole('radio', { name: mobileI18n.t('settings.accents.UK') }));
  await waitFor(() => expect(saved.preferredAccent).toBe('UK'));
  expect(saved.translation).toBe('ALWAYS');

  await fireEvent.press(view.getByText(mobileI18n.t('settings.defaultPlaybackSpeed')));
  await fireEvent.press(await view.findByRole('radio', { name: '1.5×' }));
  await waitFor(() => expect(saved.defaultPlaybackSpeed).toBe(1.5));
  expect(saved.thoughtGroups).toBe(false);

  await fireEvent.press(view.getByText(mobileI18n.t('settings.resetDisplay')));
  await fireEvent.press(await view.findByRole('button', { name: mobileI18n.t('settings.resetDisplayConfirm') }));
  expect(await view.findByText(mobileI18n.t('settings.resetDisplaySuccess'))).toBeTruthy();
  expect(saved).toEqual({ ...defaultLearnerPreferences, preferredAccent: 'UK', defaultPlaybackSpeed: 1.5 });
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  expect(AsyncStorage.removeItem).toHaveBeenCalledWith('lyreo:lesson-mode-settings:v1');
});

it('clears both caches only after confirmation and reports an incomplete purge', async () => {
  mockSettingsClient.request.mockReset().mockResolvedValue(defaultLearnerPreferences);
  const clearImageCache = jest.spyOn(Image, 'clearDiskCache').mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  try {
    const view = await renderWithProviders(<SettingsScreen />);
    await fireEvent.press(view.getByText(mobileI18n.t('settings.clearCache')));
    await fireEvent.press(await view.findByRole('button', { name: mobileI18n.t('common:actions.cancel') }));
    expect(purgeAudioCache).not.toHaveBeenCalled();
    expect(clearImageCache).not.toHaveBeenCalled();

    await fireEvent.press(view.getByText(mobileI18n.t('settings.clearCache')));
    await fireEvent.press(await view.findByRole('button', { name: mobileI18n.t('settings.clearCacheConfirm') }));
    expect(await view.findByText(mobileI18n.t('settings.clearCacheFailed'))).toBeTruthy();

    await fireEvent.press(view.getByText(mobileI18n.t('settings.clearCache')));
    await fireEvent.press(await view.findByRole('button', { name: mobileI18n.t('settings.clearCacheConfirm') }));
    expect(await view.findByText(mobileI18n.t('settings.clearCacheSuccess'))).toBeTruthy();
    expect(purgeAudioCache).toHaveBeenCalledTimes(2);
    expect(clearImageCache).toHaveBeenCalledTimes(2);
  } finally {
    clearImageCache.mockRestore();
  }
});
