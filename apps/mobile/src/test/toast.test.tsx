import { PortalHost } from '@rn-primitives/portal';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Button } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { runRegisteredPurgeHandlers } from '../api/purge-registry';
import { ToastProvider, useToast } from '../components/ui/toast';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/providers/AppThemeProvider', () => ({ useOptionalAppTheme: () => null }));

function Trigger({ onAction }: { onAction: () => void }) {
  const { showToast } = useToast();
  return (
    <>
      <Button title="Save" onPress={() => showToast({ message: 'Saved', tone: 'success', actionLabel: 'Change', onAction })} />
      <Button title="Retry" onPress={() => showToast({ title: 'Offline', message: 'Check your network', tone: 'error' })} />
    </>
  );
}

function setup(onAction = jest.fn()) {
  return render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 320, height: 640 }, insets: { top: 24, right: 0, bottom: 0, left: 0 } }}>
      <ToastProvider>
        <Trigger onAction={onAction} />
        <PortalHost />
      </ToastProvider>
    </SafeAreaProvider>,
  );
}

afterEach(() => { jest.useRealTimers(); });

it('announces status separately from its action and removes it on activation', async () => {
  const action = jest.fn();
  const view = await setup(action);
  await fireEvent.press(view.getByText('Save'));
  expect(view.getByRole('alert')).toHaveProp('accessibilityLiveRegion', 'polite');
  await fireEvent.press(view.getByRole('button', { name: 'Change' }));
  expect(action).toHaveBeenCalledTimes(1);
  expect(view.queryByText('Saved')).toBeNull();
  await view.unmount();
});

it('starts a new timeout when a failure replaces an actionable toast', async () => {
  jest.useFakeTimers();
  const view = await setup();
  await fireEvent.press(view.getByText('Save'));
  await act(async () => { jest.advanceTimersByTime(3000); });
  await fireEvent.press(view.getByText('Retry'));
  await act(async () => { jest.advanceTimersByTime(1500); });
  expect(view.queryByRole('button', { name: 'Change' })).toBeNull();
  expect(view.getByRole('alert')).toHaveProp('accessibilityLiveRegion', 'assertive');
  expect(view.getByText('Offline')).toBeTruthy();
  expect(view.getByText('Check your network')).toBeTruthy();
  await act(async () => { jest.advanceTimersByTime(3000); });
  expect(view.queryByRole('alert')).toBeNull();
  await view.unmount();
});

it('allows time for an action and supports explicit dismissal without firing it', async () => {
  jest.useFakeTimers();
  const action = jest.fn();
  const view = await setup(action);
  await fireEvent.press(view.getByText('Save'));
  await act(async () => { jest.advanceTimersByTime(5000); });
  expect(view.getByRole('button', { name: 'Change' })).toBeTruthy();
  await fireEvent.press(view.getByRole('button', { name: 'actions.close' }));
  expect(view.queryByRole('alert')).toBeNull();
  expect(action).not.toHaveBeenCalled();
  await view.unmount();
});

it('clears an actionable toast on session purge without dismissing the next learner’s toast', async () => {
  jest.useFakeTimers();
  const action = jest.fn();
  const view = await setup(action);
  try {
    await fireEvent.press(view.getByText('Save'));
    await act(async () => { jest.advanceTimersByTime(5000); });
    await act(async () => { await runRegisteredPurgeHandlers(); });
    expect(view.queryByRole('alert')).toBeNull();
    expect(view.queryByRole('button', { name: 'Change' })).toBeNull();
    expect(action).not.toHaveBeenCalled();
    await fireEvent.press(view.getByText('Retry'));
    await act(async () => { jest.advanceTimersByTime(2000); });
    expect(view.getByText('Check your network')).toBeTruthy();
  } finally {
    await view.unmount();
  }
});
