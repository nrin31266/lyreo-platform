import * as AuthSession from 'expo-auth-session';

import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  discoverOidc,
  endOidcSession,
  exchangeAuthorizationCode,
  getAuthRequestConfig,
  isInvalidOidcRefreshError,
  isOidcAccessTokenFresh,
  refreshOidcTokens,
} from './oidc';
import {
  resolveAuthorizationCallback,
  selectPendingAuthorizationRequest,
  type AuthorizationCallbackParams,
} from './authorization-callback';
import { sessionEvents } from './session-events';
import {
  SessionManager,
  SessionUnavailableError,
  type SessionSnapshot,
  type SessionStatus,
} from './session-manager';
import {
  clearPkceRequest,
  readPkceRequest,
  secureSessionStorage,
  writePkceRequest,
  type PersistedPkceRequest,
} from './session-storage';

export type SessionErrorCode =
  | 'authenticationFailed'
  | 'identityUnavailable'
  | 'sessionExpired'
  | 'accountLocked'
  | 'learnerRoleRequired';

type SessionContextValue = {
  status: SessionStatus;
  initializing: boolean;
  exchanging: boolean;
  callbackReady: boolean;
  error: SessionErrorCode | null;
  signInReady: boolean;
  signIn: () => Promise<void>;
  completeAuthorizationCallback: (params: AuthorizationCallbackParams) => Promise<void>;
  signOut: () => Promise<void>;
  getValidAccessToken: () => Promise<string | null>;
  refreshSession: (failedAccessToken?: string) => Promise<string | null>;
  invalidateSession: () => Promise<void>;
  retryInitialization: () => Promise<void>;
  clearError: () => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: PropsWithChildren) {
  const discoveryRef = useRef<AuthSession.DiscoveryDocument | null>(null);
  const managerRef = useRef<SessionManager | null>(null);
  if (!managerRef.current) {
    managerRef.current = new SessionManager({
      storage: secureSessionStorage,
      refreshTokens: async refreshToken => {
        if (!discoveryRef.current) throw new Error('OIDC discovery is unavailable');
        return refreshOidcTokens(refreshToken, discoveryRef.current);
      },
      isAccessTokenFresh: isOidcAccessTokenFresh,
      isInvalidRefreshError: isInvalidOidcRefreshError,
    });
  }
  const manager = managerRef.current;

  const [snapshot, setSnapshot] = useState<SessionSnapshot>(() => manager.getSnapshot());
  const [discovery, setDiscovery] = useState<AuthSession.DiscoveryDocument | null>(null);
  const [pkceHydrated, setPkceHydrated] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [exchanging, setExchanging] = useState(false);
  const [error, setError] = useState<SessionErrorCode | null>(null);
  const initializeInFlight = useRef<Promise<void> | null>(null);
  const persistedPkceRef = useRef<PersistedPkceRequest | null>(null);
  const handledResponse = useRef<AuthSession.AuthSessionResult | null>(null);
  const handledCallbacks = useRef(new Set<string>());

  const [request, response, promptAsync] = AuthSession.useAuthRequest(
    getAuthRequestConfig(),
    discovery,
  );

  useEffect(() => manager.subscribe(setSnapshot), [manager]);

  useEffect(() => sessionEvents.onSessionEnded(reason => {
    if (reason === 'logout') {
      setError(null);
      return;
    }
    persistedPkceRef.current = null;
    void clearPkceRequest().catch(() => undefined);
    void manager.invalidate().catch(() => undefined);
    if (reason === 'account_locked') {
      setError('accountLocked');
    } else if (reason === 'forbidden_role') {
      setError('learnerRoleRequired');
    } else if (reason === 'expired') {
      setError('sessionExpired');
    }
  }), [manager]);

  const initialize = useCallback((): Promise<void> => {
    if (initializeInFlight.current) return initializeInFlight.current;
    setInitializing(true);
    setError(null);

    const operation = (async () => {
      try {
        const persistedPkce = await readPkceRequest().catch(() => null);
        persistedPkceRef.current = persistedPkce;
        setPkceHydrated(true);

        const document = await discoverOidc();
        discoveryRef.current = document;
        setDiscovery(document);
        const result = await manager.bootstrap();
        if (result === 'invalid') setError('sessionExpired');
        if (result === 'unavailable') setError('identityUnavailable');
      } catch {
        manager.suspend();
        setError('identityUnavailable');
      } finally {
        setInitializing(false);
      }
    })();

    initializeInFlight.current = operation;
    void operation.then(
      () => { if (initializeInFlight.current === operation) initializeInFlight.current = null; },
      () => { if (initializeInFlight.current === operation) initializeInFlight.current = null; },
    );
    return operation;
  }, [manager]);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  const completeAuthorizationCallback = useCallback(async (
    params: AuthorizationCallbackParams,
  ): Promise<void> => {
    const activeDiscovery = discoveryRef.current ?? discovery;
    const pendingRequest = selectPendingAuthorizationRequest(
      params.state,
      request,
      persistedPkceRef.current,
    );
    const resolution = resolveAuthorizationCallback(params, pendingRequest);
    if (resolution.type !== 'exchange' || !activeDiscovery) {
      persistedPkceRef.current = null;
      await clearPkceRequest().catch(() => undefined);
      setError('authenticationFailed');
      return;
    }
    if (handledCallbacks.current.has(resolution.key)) return;
    handledCallbacks.current.add(resolution.key);

    setExchanging(true);
    setError(null);
    try {
      const tokens = await exchangeAuthorizationCode(
        resolution.code,
        resolution.codeVerifier,
        activeDiscovery,
      );
      await manager.acceptTokenSet(tokens);
    } catch {
      setError('authenticationFailed');
    } finally {
      persistedPkceRef.current = null;
      await clearPkceRequest().catch(() => undefined);
      setExchanging(false);
    }
  }, [discovery, manager, request]);

  useEffect(() => {
    if (!response || handledResponse.current === response) return;
    handledResponse.current = response;

    if (response.type === 'cancel' || response.type === 'dismiss') {
      persistedPkceRef.current = null;
      void clearPkceRequest().catch(() => undefined);
      return;
    }
    if (response.type === 'error') {
      void completeAuthorizationCallback({
        error: response.params.error ?? response.error?.code ?? 'authorization_error',
        state: response.params.state,
      });
      return;
    }
    if (response.type === 'success') {
      void completeAuthorizationCallback({
        code: response.params.code,
        state: response.params.state,
      });
    }
  }, [completeAuthorizationCallback, response]);

  const signIn = useCallback(async () => {
    setError(null);
    if (!request || !discovery) {
      setError('identityUnavailable');
      return;
    }
    try {
      if (request.state && request.codeVerifier) {
        const pkce: PersistedPkceRequest = {
          state: request.state,
          codeVerifier: request.codeVerifier,
          createdAt: Date.now(),
        };
        persistedPkceRef.current = pkce;
        await writePkceRequest(pkce);
      }
      await promptAsync();
    } catch {
      persistedPkceRef.current = null;
      await clearPkceRequest().catch(() => undefined);
      setError('authenticationFailed');
    }
  }, [discovery, promptAsync, request]);

  const getValidAccessToken = useCallback(async () => {
    const wasAuthenticated = manager.getSnapshot().status === 'authenticated';
    try {
      const token = await manager.getValidAccessToken();
      if (!token && wasAuthenticated) setError('sessionExpired');
      return token;
    } catch (err) {
      if (err instanceof SessionUnavailableError) setError('identityUnavailable');
      throw err;
    }
  }, [manager]);

  const refreshSession = useCallback(async (failedAccessToken?: string) => {
    const wasAuthenticated = manager.getSnapshot().status === 'authenticated';
    try {
      const token = await manager.refreshSession(failedAccessToken);
      if (!token && wasAuthenticated) setError('sessionExpired');
      return token;
    } catch (err) {
      if (err instanceof SessionUnavailableError) setError('identityUnavailable');
      throw err;
    }
  }, [manager]);

  const invalidateSession = useCallback(async () => {
    persistedPkceRef.current = null;
    await Promise.all([
      manager.invalidate().catch(() => undefined),
      clearPkceRequest().catch(() => undefined),
    ]);
  }, [manager]);

  const signOut = useCallback(async () => {
    const idToken = manager.getIdToken();
    const refreshToken = manager.getRefreshToken();
    setError(null);
    persistedPkceRef.current = null;
    await Promise.all([
      manager.invalidate().catch(() => undefined),
      clearPkceRequest().catch(() => undefined),
    ]);
    if (discovery) {
      await endOidcSession(discovery, { refreshToken, idToken }).catch(() => undefined);
    }
    sessionEvents.emitSessionEnded('logout');
  }, [discovery, manager]);

  const clearError = useCallback(() => setError(null), []);
  const status: SessionStatus = initializing || exchanging ? 'bootstrapping' : snapshot.status;
  const callbackReady = Boolean(discovery) && pkceHydrated;

  const value = useMemo<SessionContextValue>(() => ({
    status,
    initializing,
    exchanging,
    callbackReady,
    error,
    signInReady: Boolean(request && discovery),
    signIn,
    completeAuthorizationCallback,
    signOut,
    getValidAccessToken,
    refreshSession,
    invalidateSession,
    retryInitialization: initialize,
    clearError,
  }), [
    status,
    initializing,
    exchanging,
    callbackReady,
    error,
    request,
    discovery,
    signIn,
    completeAuthorizationCallback,
    signOut,
    getValidAccessToken,
    refreshSession,
    invalidateSession,
    initialize,
    clearError,
  ]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
