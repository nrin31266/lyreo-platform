import { fireEvent, render } from '@testing-library/react-native';
import { LinkingContext } from 'expo-router/react-navigation';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { getTabBarSizing, ModernTabBar } from '@/components/navigation/modern-tab-bar';

jest.mock('expo-blur', () => ({
  BlurView: () => null,
}));

jest.mock('@/providers/AppThemeProvider', () => {
  const { getSemanticTheme } = require('@/theme');
  const theme = { mode: 'light', colors: getSemanticTheme('light') };
  return { useAppTheme: () => theme };
});

it('keeps the active tab selected and honors prevented presses and long-press events', async () => {
  const routes = [
    { key: 'index-key', name: 'index' },
    { key: 'learn-key', name: 'learn' },
    { key: 'vocabulary-key', name: 'vocabulary' },
    { key: 'practice-key', name: 'practice' },
    { key: 'notifications-key', name: 'notifications' },
  ];
  const emit = jest.fn().mockReturnValue({ defaultPrevented: false });
  const dispatch = jest.fn();
  const view = await render(
    <LinkingContext.Provider value={{}}>
      <ModernTabBar
        blurTarget={null}
        hasUnread
        unreadCount={2}
        state={{
          stale: false,
          type: 'tab',
          key: 'tab-navigator',
          index: 0,
          routeNames: routes.map(route => route.name),
          routes,
          history: [{ type: 'route', key: 'index-key' }],
          preloadedRouteKeys: [],
        }}
        descriptors={Object.fromEntries(routes.map((route, index) => [
          route.key,
          { options: {
            title: ['Home', 'Learn', 'Vocabulary', 'Practice', 'Notifications'][index],
            tabBarAccessibilityLabel: route.name === 'notifications' ? 'Notifications, 2 unread' : undefined,
          } },
        ])) as BottomTabBarProps['descriptors']}
        navigation={{ emit, dispatch } as unknown as BottomTabBarProps['navigation']}
        insets={{ top: 24, bottom: 24, right: 0, left: 0 }}
      />
    </LinkingContext.Provider>,
  );

  expect(view.getAllByRole('tab')).toHaveLength(5);
  const home = view.getByRole('tab', { name: 'Home', selected: true });
  const learn = view.getByRole('tab', { name: 'Learn', selected: false });
  await fireEvent.press(home);
  expect(emit).toHaveBeenLastCalledWith({ type: 'tabPress', target: 'index-key', canPreventDefault: true });
  expect(dispatch).not.toHaveBeenCalled();

  emit.mockReturnValueOnce({ defaultPrevented: true });
  await fireEvent.press(learn);
  expect(dispatch).not.toHaveBeenCalled();

  await fireEvent.press(learn);
  expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({
    target: 'tab-navigator',
    payload: expect.objectContaining({ name: 'learn' }),
  }));
  await fireEvent(learn, 'longPress');
  expect(emit).toHaveBeenLastCalledWith({ type: 'tabLongPress', target: 'learn-key' });

  const notifications = view.getAllByRole('tab')[4];
  expect(notifications).toBe(view.getByRole('tab', { name: 'Notifications, 2 unread' }));
  expect(view.getByText('2')).toBeTruthy();
  await fireEvent.press(notifications);
  expect(dispatch).toHaveBeenLastCalledWith(expect.objectContaining({
    target: 'tab-navigator',
    payload: expect.objectContaining({ name: 'notifications' }),
  }));
});

it('caps numeric unread badge at 99+', async () => {
  const routes = [
    { key: 'index-key', name: 'index' },
    { key: 'notifications-key', name: 'notifications' },
  ];
  const view = await render(
    <LinkingContext.Provider value={{}}>
      <ModernTabBar
        blurTarget={null}
        hasUnread
        unreadCount={142}
        state={{
          stale: false,
          type: 'tab',
          key: 'tab-navigator',
          index: 0,
          routeNames: routes.map((route) => route.name),
          routes,
          history: [{ type: 'route', key: 'index-key' }],
          preloadedRouteKeys: [],
        }}
        descriptors={Object.fromEntries(routes.map((route) => [
          route.key,
          { options: { title: route.name } },
        ])) as BottomTabBarProps['descriptors']}
        navigation={{ emit: jest.fn(() => ({ defaultPrevented: false })), dispatch: jest.fn() } as unknown as BottomTabBarProps['navigation']}
        insets={{ top: 24, bottom: 24, right: 0, left: 0 }}
      />
    </LinkingContext.Provider>,
  );
  expect(view.getByText('99+')).toBeTruthy();
});

it('reserves space for scaled labels and the bottom system inset', () => {
  const base = getTabBarSizing(360, 1, 0);
  const scaled = getTabBarSizing(360, 1.6, 0);
  const withSystemBar = getTabBarSizing(360, 1.6, 30);

  expect(base.labelLines).toBe(1);
  expect(scaled.labelLines).toBe(2);
  expect(scaled.height).toBeGreaterThan(base.height);
  expect(withSystemBar.height - scaled.height).toBe(30);
});
