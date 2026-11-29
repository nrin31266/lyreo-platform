import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render, waitFor } from '@testing-library/react-native';
import { AppThemeProvider, useAppTheme } from '@/providers/AppThemeProvider';

const mockSetColorScheme = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('nativewind', () => {
  const actual = jest.requireActual('nativewind');
  return {
    ...actual,
    useColorScheme: () => ({
      colorScheme: 'light',
      setColorScheme: mockSetColorScheme,
    }),
  };
});

jest.mock('react-native', () => {
  const actual = jest.requireActual('react-native');
  return Object.setPrototypeOf(
    {
      useColorScheme: () => 'dark',
    },
    actual,
  );
});

it('forwards raw theme preference to NativeWind setColorScheme including system reset', async () => {
  (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
  mockSetColorScheme.mockClear();

  let latestTheme!: ReturnType<typeof useAppTheme>;
  function Probe() {
    latestTheme = useAppTheme();
    return null;
  }

  const view = await render(
    <AppThemeProvider>
      <Probe />
    </AppThemeProvider>,
  );

  await waitFor(() => expect(latestTheme.hydrated).toBe(true));
  expect(latestTheme.preference).toBe('system');
  expect(latestTheme.mode).toBe('dark');
  expect(mockSetColorScheme).toHaveBeenCalledWith('system');
  expect(mockSetColorScheme).not.toHaveBeenCalledWith('dark');

  await act(async () => {
    await latestTheme.setPreference('light');
  });
  expect(mockSetColorScheme).toHaveBeenLastCalledWith('light');
  expect(latestTheme.mode).toBe('light');

  await act(async () => {
    await latestTheme.setPreference('system');
  });
  expect(mockSetColorScheme).toHaveBeenLastCalledWith('system');
  expect(latestTheme.mode).toBe('dark');

  await view.unmount();
});
