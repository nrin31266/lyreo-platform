import { PortalHost } from '@rn-primitives/portal';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { I18nextProvider } from 'react-i18next';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import UiKitGallery from '../../app/dev/ui-kit';
import { ErrorState } from '../components/states/error-state';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { ProgressBar } from '../components/ui/progress-bar';
import { Sheet } from '../components/ui/sheet';
import { Text } from '../components/ui/text';
import { mobileI18n } from '../i18n';
import { AppThemeProvider } from '../providers/AppThemeProvider';
import { LocaleProvider } from '../providers/LocaleProvider';

jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-router', () => ({
  Redirect: () => null,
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
  return render(
    <SafeAreaProvider initialMetrics={initialMetrics}>
      <I18nextProvider i18n={mobileI18n}>
        <LocaleProvider>
          <AppThemeProvider>
            {ui}
            <PortalHost />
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

    const smallBtn = view.getByRole('button', { name: 'Small' });
    const defaultBtn = view.getByRole('button', { name: 'Default' });
    const largeBtn = view.getByRole('button', { name: 'Large' });
    const loadingBtn = view.getByRole('button', { name: 'Saving' });
    const disabledBtn = view.getByRole('button', { name: 'Disabled' });

    expect(smallBtn.props.className).toContain('min-h-9');
    expect(defaultBtn.props.className).toContain('min-h-12');
    expect(largeBtn.props.className).toContain('min-h-[54px]');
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
  });

  it('clamps ProgressBar values between 0 and 100', async () => {
    const view = await render(
      <>
        <ProgressBar value={-25} />
        <ProgressBar value={145} />
        <ProgressBar value={Number.NaN} />
        <ProgressBar value={42.6} />
      </>,
    );

    const bars = view.getAllByRole('progressbar');
    expect(bars[0].props.accessibilityValue).toEqual({ min: 0, max: 100, now: 0 });
    expect(bars[1].props.accessibilityValue).toEqual({ min: 0, max: 100, now: 100 });
    expect(bars[2].props.accessibilityValue).toEqual({ min: 0, max: 100, now: 0 });
    expect(bars[3].props.accessibilityValue).toEqual({ min: 0, max: 100, now: 43 });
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

    await waitFor(() => {
      expect(view.getAllByText(/Đặng Hữu Lễ đạt 895\/990 điểm TOEIC/).length).toBeGreaterThanOrEqual(2);
    });

    await fireEvent.press(view.getByRole('button', { name: mobileI18n.t('ui.sheetAction') }));
    expect(await view.findByText(mobileI18n.t('ui.sheetTitle'))).toBeTruthy();
  });
});
