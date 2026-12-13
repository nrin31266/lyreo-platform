import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, renderRouter } from 'expo-router/testing-library';
import { useState } from 'react';
import { Text, TextInput } from 'react-native';
import { useApiClient } from '@/api/api-provider';
import TabsLayout from '../../app/(app)/(tabs)/_layout';

// The Expo barrel also imports an unrelated ESM-only experimental navigator.
jest.mock('expo-router', () => require('expo-router/build/useFocusEffect'));
jest.mock('expo-blur', () => ({ BlurView: () => null, BlurTargetView: require('react-native').View }));
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/providers/AppThemeProvider', () => ({
  useAppTheme: () => ({ colors: require('@/theme').getSemanticTheme('light') }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, options?: { count: number }) => options ? key + ':' + options.count : key }),
}));

it('restores the chosen tab, shows unread count before visiting Inbox, and retains input across tab changes', async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const request = jest.fn().mockResolvedValue({ unreadCount: 3 });
  jest.mocked(useApiClient).mockReturnValue({ request });
  const home = jest.fn(() => <Text>Home content</Text>);
  const inbox = jest.fn(() => <Text>Inbox content</Text>);
  function Vocabulary() {
    const [term, setTerm] = useState('');
    return <TextInput placeholder="Search terms" value={term} onChangeText={setTerm} />;
  }
  const view = await renderRouter({
    _layout: () => <QueryClientProvider client={cache}><TabsLayout /></QueryClientProvider>,
    index: home,
    learn: () => null,
    vocabulary: Vocabulary,
    practice: () => null,
    notifications: inbox,
  }, { initialUrl: '/vocabulary' });
  try {
    const input = await view.findByPlaceholderText('Search terms');
    const notifications = await view.findByRole('tab', { name: 'notifications.unreadLabel:3' });
    expect(home).not.toHaveBeenCalled();
    expect(inbox).not.toHaveBeenCalled();
    await fireEvent.changeText(input, 'fare');
    await fireEvent.press(notifications);
    expect(await view.findByText('Inbox content')).toBeTruthy();
    await fireEvent.press(view.getAllByRole('tab')[2]);
    expect(await view.findByDisplayValue('fare')).toBeTruthy();
    expect(home).not.toHaveBeenCalled();
  } finally {
    await view.unmount();
    cache.clear();
    jest.useRealTimers();
  }
});
