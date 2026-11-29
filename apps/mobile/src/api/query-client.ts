import { QueryClient, focusManager, onlineManager } from '@tanstack/react-query';
import { ApiError } from './errors';

const NON_TRANSIENT_KINDS = new Set([
  'aborted',
  'unauthorized',
  'forbidden',
  'notFound',
  'validation',
  'conflict',
  'payloadTooLarge',
  'rateLimited',
]);

let activeQueryClient: QueryClient | null = null;

export function shouldRetryMobileQuery(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError) {
    if (error.status !== undefined && error.status >= 400 && error.status < 500) {
      return false;
    }
    if (NON_TRANSIENT_KINDS.has(error.kind)) {
      return false;
    }
  }
  return failureCount < 2;
}

export function createMobileQueryClient(): QueryClient {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        retry: shouldRetryMobileQuery,
        refetchOnReconnect: true,
        refetchOnWindowFocus: true,
      },
      mutations: {
        retry: false,
      },
    },
  });
  activeQueryClient = client;
  return client;
}

export function setActiveQueryClient(client: QueryClient | null): void {
  activeQueryClient = client;
}

export function getActiveQueryClient(): QueryClient | null {
  return activeQueryClient;
}

export function attachMobileQueryListeners(): () => void {
  const cleanups: Array<() => void> = [];

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const NetInfo = require('@react-native-community/netinfo') as {
      default?: {
        addEventListener?: (
          listener: (state: { isConnected: boolean | null; isInternetReachable?: boolean | null }) => void,
        ) => () => void;
      };
      addEventListener?: (
        listener: (state: { isConnected: boolean | null; isInternetReachable?: boolean | null }) => void,
      ) => () => void;
    };
    const addListener = NetInfo?.default?.addEventListener ?? NetInfo?.addEventListener;
    if (typeof addListener === 'function') {
      onlineManager.setEventListener((setOnline) => {
        const unsubscribe = addListener((state) => {
          setOnline(Boolean(state.isConnected && state.isInternetReachable !== false));
        });
        return () => unsubscribe();
      });
      cleanups.push(() => onlineManager.setEventListener(() => undefined));
    }
  } catch {
    // NetInfo native module is unavailable in pure Node logic tests.
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const RN = require('react-native') as {
      AppState?: {
        addEventListener?: (
          type: 'change',
          listener: (status: string) => void,
        ) => { remove: () => void };
      };
      Platform?: { OS?: string };
    };
    const appState = RN?.AppState;
    if (RN?.Platform?.OS !== 'web' && typeof appState?.addEventListener === 'function') {
      focusManager.setEventListener((handleFocus) => {
        const subscription = appState.addEventListener!('change', (status) => {
          handleFocus(status === 'active');
        });
        return () => subscription.remove();
      });
      cleanups.push(() => focusManager.setEventListener(() => undefined));
    }
  } catch {
    // React Native AppState is unavailable in pure Node logic tests.
  }

  return () => {
    for (const cleanup of cleanups) {
      cleanup();
    }
  };
}
