import { QueryClientProvider } from '@tanstack/react-query';
import {
  createContext,
  type PropsWithChildren,
  useContext,
  useEffect,
  useMemo,
} from 'react';
import { sessionEvents } from '@/auth/session-events';
import { useSession } from '@/auth/use-session';
import { getMobileEnv } from '@/config/env';
import { createApiClient, type ApiClient, type CoreApiClient } from './client';
import { runFullPurgePipeline } from './full-purge';
import {
  attachMobileQueryListeners,
  createMobileQueryClient,
  setActiveQueryClient,
} from './query-client';

const ApiContext = createContext<CoreApiClient | null>(null);

export function ApiProvider({ children }: PropsWithChildren) {
  const { getValidAccessToken, refreshSession, invalidateSession } = useSession();
  const queryClient = useMemo(() => createMobileQueryClient(), []);

  useEffect(() => {
    setActiveQueryClient(queryClient);
    const detachListeners = attachMobileQueryListeners();
    const detachSessionListener = sessionEvents.onSessionEnded((reason) => {
      if (reason === 'forbidden_role') {
        void runFullPurgePipeline({
          reason,
          queryClient,
          emitEvent: false,
        });
      }
    });
    return () => {
      detachListeners();
      detachSessionListener();
    };
  }, [queryClient]);

  const client = useMemo(
    () =>
      createApiClient({
        baseUrl: getMobileEnv().coreApiUrl,
        getValidAccessToken,
        refreshSession,
        invalidateSession,
        queryClient,
      }),
    [getValidAccessToken, invalidateSession, queryClient, refreshSession],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ApiContext.Provider value={client}>{children}</ApiContext.Provider>
    </QueryClientProvider>
  );
}

export function useApiClient(): ApiClient {
  const value = useContext(ApiContext);
  if (!value) throw new Error('useApiClient must be used inside ApiProvider');
  return value;
}

export function useOptionalApiClient(): ApiClient | null {
  return useContext(ApiContext);
}

export function useCoreApiClient(): CoreApiClient {
  const value = useContext(ApiContext);
  if (!value) throw new Error('useCoreApiClient must be used inside ApiProvider');
  return value;
}
