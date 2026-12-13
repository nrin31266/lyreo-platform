import type { PropsWithChildren, ReactElement } from 'react';
import { PortalHost } from '@rn-primitives/portal';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useApiClient } from '@/api/api-provider';
import { runRegisteredPurgeHandlers } from '@/api/purge-registry';
import { learnerId } from './toeic-fixtures';

export const mockPush = jest.fn();
export const mockReplace = jest.fn();
export const mockBack = jest.fn();
const mockStore = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItem: jest.fn(async (key: string, value: string) => { mockStore.set(key, value); }),
  removeItem: jest.fn(async (key: string) => { mockStore.delete(key); }),
  getAllKeys: jest.fn(async () => [...mockStore.keys()]),
  multiRemove: jest.fn(async (keys: string[]) => keys.forEach((key) => mockStore.delete(key))),
}));
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/auth/use-session', () => ({
  useSession: () => ({
    status: 'signedIn',
    getValidAccessToken: jest.fn(async () => 'test-token'),
    refreshSession: jest.fn(async () => null),
    invalidateSession: jest.fn(async () => undefined),
  }),
}));
jest.mock('@/config/env', () => ({ getMobileEnv: () => ({ coreApiUrl: 'http://local' }) }));
jest.mock('@/features/account/learner-gate', () => ({
  useOptionalLearnerGate: () => ({ status: 'ready', me: { id: require('./toeic-fixtures').learnerId }, profile: { profile: { toeicTargetScore: 750 } } }),
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ canGoBack: () => false, push: mockPush, replace: mockReplace, back: mockBack, navigate: mockPush }),
  useFocusEffect: (fn: () => void) => jest.requireActual('react').useEffect(fn, [fn]),
}));
jest.mock('expo-router/react-navigation', () => ({
  useIsFocused: () => true,
}));
jest.mock('@/media/use-audio-player', () => ({
  useAudioPlayer: () => ({
    isPlaying: false,
    isLoading: false,
    positionMs: 0,
    durationMs: 0,
    playbackRate: 1,
    loopRange: null,
    error: null,
    localUri: null,
    didJustFinish: false,
    play: jest.fn(async () => undefined),
    pause: jest.fn(async () => undefined),
    seekTo: jest.fn(async () => undefined),
    setRate: jest.fn(async () => undefined),
    setLoopRange: jest.fn(),
    clearLoopRange: jest.fn(),
    retry: jest.fn(),
  }),
}));
jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(async () => undefined), notificationAsync: jest.fn(async () => undefined),
  NotificationFeedbackType: { Success: 'success', Warning: 'warning' },
}));
jest.mock('@/components/ui/screen', () => ({ Screen: ({ children }: PropsWithChildren) => children }));
jest.mock('@/components/ui/mascot', () => ({ Mascot: () => null }));
jest.mock('@/features/vocabulary/save-word-button', () => ({ SaveWordButton: () => null }));
jest.mock('../components/toeic-audio-bar', () => ({
  ToeicAudioBar: ({ assetId, variant, title }: { assetId: string; variant: string; title?: string }) => {
    const { Text } = require('react-native');
    return <Text accessibilityLabel={title}>{`Audio ${assetId} ${variant}`}</Text>;
  },
}));
jest.mock('../components/toeic-image-viewer', () => ({
  ToeicImageViewer: ({ assetId }: { assetId: string }) => {
    const { Text } = require('react-native');
    return <Text>{`Image ${assetId}`}</Text>;
  },
}));
jest.mock('@shopify/flash-list', () => ({
  FlashList: ({ renderItem, data, ListHeaderComponent, ListEmptyComponent, ListFooterComponent }: {
    renderItem: (item: unknown) => ReactElement; data?: unknown[]; ListHeaderComponent?: ReactElement;
    ListEmptyComponent?: ReactElement; ListFooterComponent?: ReactElement;
  }) => {
    const { Fragment } = require('react');
    return <>{ListHeaderComponent}{data?.length ? data.map((item, index) =>
      <Fragment key={index}>{renderItem({ item, index })}</Fragment>) : ListEmptyComponent}{ListFooterComponent}</>;
  },
}));
jest.mock('@/components/ui/sheet', () => ({
  Sheet: ({ open, title, children }: PropsWithChildren<{ open: boolean; title: string }>) => {
    const { Text, View } = require('react-native');
    return open ? <View accessibilityLabel={title}><Text>{title}</Text>{children}</View> : null;
  },
}));
jest.mock('@/components/ui/dialog', () => ({
  Dialog: ({ open, title, children, footer }: PropsWithChildren<{ open: boolean; title: string; footer: ReactElement }>) => {
    const { Text, View } = require('react-native');
    return open ? <View accessibilityLabel={title}><Text>{title}</Text>{children}{footer}</View> : null;
  },
}));

const mockT = (key: string, values?: Record<string, unknown>) => {
  const [namespace, path] = key.includes(':') ? key.split(':', 2) : ['mobile', key];
  const resource = require('@lyreo/i18n').mobileI18nResources.en[namespace!];
  const phrase = path!.split('.').reduce((value, part) => value?.[part], resource);
  return typeof phrase === 'string' ? phrase.replace(/\{\{(\w+)\}\}/g, (_match, field) => String(values?.[field] ?? '')) : key;
};
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT, i18n: { language: 'en' } }) }));

const clients: QueryClient[] = [];

export function renderToeic(node: ReactElement, request: jest.Mock) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  clients.push(client);
  jest.mocked(useApiClient).mockReturnValue({ request } as ReturnType<typeof useApiClient>);
  return render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, bottom: 0, right: 0 } }}>
    <QueryClientProvider client={client}>{node}<PortalHost /></QueryClientProvider>
  </SafeAreaProvider>);
}

beforeEach(async () => {
  await runRegisteredPurgeHandlers();
  mockStore.clear();
  jest.clearAllMocks();
});
afterEach(() => clients.splice(0).forEach((client) => client.clear()));

export const storageScope = ['http://local', learnerId] as const;
