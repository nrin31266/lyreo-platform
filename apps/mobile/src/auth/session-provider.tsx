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
import { ApiError } from '@/api/errors';
import { runFullPurgePipeline } from '@/api/full-purge';
import {
  isCoreAccessTokenFresh,
  loginWithCore,
  logoutWithCore,
  refreshWithCore,
  registerWithCore,
} from './core-auth';
import { sessionEvents, type SessionEndReason } from './session-events';
import {
  SessionAccessRejectedError,
  SessionManager,
  SessionUnavailableError,
  type SessionSnapshot,
  type SessionStatus,
  type TokenSet,
} from './session-manager';
import { clearPkceRequest, secureSessionStorage } from './session-storage';

export type SessionErrorCode =
  | 'authenticationFailed'
  | 'registrationFailed'
  | 'identityUnavailable'
  | 'sessionExpired'
  | 'accountLocked'
  | 'learnerRoleRequired'
  | 'invalidCredentials'
  | 'emailAlreadyRegistered'
  | 'weakPassword'
  | 'rateLimited';

type SessionContextValue = {
  status: SessionStatus;
  initializing: boolean;
  authenticating: boolean;
  error: SessionErrorCode | null;
  login: (identifier: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string) => Promise<void>;
  signOut: () => Promise<void>;
  getValidAccessToken: () => Promise<string | null>;
  refreshSession: (failedAccessToken?: string) => Promise<string | null>;
  invalidateSession: () => Promise<void>;
  retryInitialization: () => Promise<void>;
  clearError: () => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

function errorForSessionEnd(reason: SessionEndReason): SessionErrorCode | null {
  switch (reason) {
    case 'account_locked': return 'accountLocked';
    case 'forbidden_role': return 'learnerRoleRequired';
    case 'expired': return 'sessionExpired';
    case 'logout': return null;
  }
}

function errorForAuthFailure(error: unknown, fallback: SessionErrorCode): SessionErrorCode {
  if (!(error instanceof ApiError)) return fallback;

  switch (error.code) {
    case 'INVALID_CREDENTIALS': return 'invalidCredentials';
    case 'EMAIL_ALREADY_REGISTERED': return 'emailAlreadyRegistered';
    case 'WEAK_PASSWORD': return 'weakPassword';
    case 'ACCOUNT_LOCKED': return 'accountLocked';
    case 'LEARNER_ROLE_REQUIRED': return 'learnerRoleRequired';
  }

  if (error.kind === 'rateLimited') return 'rateLimited';
  if (error.kind === 'network' || error.kind === 'timeout' || error.kind === 'server') {
    return 'identityUnavailable';
  }
  return fallback;
}

export function SessionProvider({ children }: PropsWithChildren) {
  const [error, setError] = useState<SessionErrorCode | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [authenticating, setAuthenticating] = useState(false);
  const initializeInFlight = useRef<Promise<void> | null>(null);
  const activeAuth = useRef<AbortController | null>(null);
  const sessionCleanup = useRef<Promise<void> | null>(null);
  const managerRef = useRef<SessionManager | null>(null);

  if (!managerRef.current) {
    managerRef.current = new SessionManager({
      storage: secureSessionStorage,
      refreshTokens: refreshWithCore,
      isAccessTokenFresh: isCoreAccessTokenFresh,
      onAccessRejected: async (rejection, invalidateSession) => {
        // This refresh owns the purge. ApiClient must see the original denial as an error.
        if (sessionCleanup.current) {
          await sessionCleanup.current;
          return;
        }
        const cleanup = runFullPurgePipeline({
          reason: rejection.reason,
          invalidateSession,
          emitEvent: false,
        });
        sessionCleanup.current = cleanup;
        try {
          await cleanup;
          setError(errorForSessionEnd(rejection.reason));
        } finally {
          if (sessionCleanup.current === cleanup) sessionCleanup.current = null;
        }
      },
    });
  }
  const manager = managerRef.current;
  const [snapshot, setSnapshot] = useState<SessionSnapshot>(() => manager.getSnapshot());

  useEffect(() => manager.subscribe(setSnapshot), [manager]);
  useEffect(() => sessionEvents.onSessionEnded(reason => {
    setError(errorForSessionEnd(reason));
  }), []);

  const initialize = useCallback((): Promise<void> => {
    if (initializeInFlight.current) return initializeInFlight.current;
    setInitializing(true);
    setError(null);
    const operation = (async () => {
      try {
        await clearPkceRequest().catch(() => undefined);
        const result = await manager.bootstrap();
        if (result === 'invalid') setError('sessionExpired');
        if (result === 'unavailable') setError('identityUnavailable');
      } catch (failure) {
        if (!(failure instanceof SessionAccessRejectedError)) {
          manager.suspend();
          setError('identityUnavailable');
        }
      } finally {
        setInitializing(false);
        initializeInFlight.current = null;
      }
    })();
    initializeInFlight.current = operation;
    return operation;
  }, [manager]);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  const authenticate = useCallback(async (
    requestTokens: (signal: AbortSignal) => Promise<TokenSet>,
    fallback: SessionErrorCode,
  ) => {
    if (activeAuth.current || initializeInFlight.current) return;

    const controller = new AbortController();
    activeAuth.current = controller;
    setAuthenticating(true);
    try {
      await sessionCleanup.current;
      if (controller.signal.aborted) return;
      setError(null);
      const tokens = await requestTokens(controller.signal);
      if (!controller.signal.aborted) await manager.acceptTokenSet(tokens);
    } catch (failure) {
      if (!controller.signal.aborted) setError(errorForAuthFailure(failure, fallback));
    } finally {
      activeAuth.current = null;
      setAuthenticating(false);
    }
  }, [manager]);

  const login = useCallback((identifier: string, password: string) =>
    authenticate(signal => loginWithCore(identifier, password, signal), 'authenticationFailed'),
  [authenticate]);

  const register = useCallback((email: string, password: string, displayName: string) =>
    authenticate(signal => registerWithCore(email, password, displayName, signal), 'registrationFailed'),
  [authenticate]);

  const readAccessToken = useCallback(async (read: () => Promise<string | null>) => {
    try {
      return await read();
    } catch (failure) {
      if (failure instanceof SessionAccessRejectedError) throw failure.cause;
      if (failure instanceof SessionUnavailableError) setError('identityUnavailable');
      throw failure;
    }
  }, []);

  const getValidAccessToken = useCallback(() =>
    readAccessToken(() => manager.getValidAccessToken()), [manager, readAccessToken]);

  const refreshSession = useCallback((failedAccessToken?: string) =>
    readAccessToken(() => manager.refreshSession(failedAccessToken)), [manager, readAccessToken]);

  const invalidateSession = useCallback(async () => {
    activeAuth.current?.abort();
    await manager.invalidate().catch(() => undefined);
  }, [manager]);

  const signOut = useCallback(async () => {
    if (sessionCleanup.current) return sessionCleanup.current;
    const refreshToken = manager.getRefreshToken();
    const cleanup = runFullPurgePipeline({ reason: 'logout', invalidateSession });
    sessionCleanup.current = cleanup;
    try {
      await Promise.all([
        cleanup,
        refreshToken ? logoutWithCore(refreshToken).catch(() => undefined) : undefined,
      ]);
    } finally {
      if (sessionCleanup.current === cleanup) sessionCleanup.current = null;
    }
  }, [invalidateSession, manager]);

  const clearError = useCallback(() => setError(null), []);
  const status = initializing ? 'bootstrapping' : snapshot.status;
  const value = useMemo<SessionContextValue>(() => ({
    status,
    initializing,
    authenticating,
    error,
    login,
    register,
    signOut,
    getValidAccessToken,
    refreshSession,
    invalidateSession,
    retryInitialization: initialize,
    clearError,
  }), [
    status,
    initializing,
    authenticating,
    error,
    login,
    register,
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
