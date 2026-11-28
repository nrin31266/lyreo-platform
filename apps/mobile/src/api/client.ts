import type { QueryClient } from '@tanstack/react-query';
import type { SessionEndReason, TokenRefreshFn } from '@/auth/session-events';
import {
  ApiError,
  RequestTimeoutError,
  apiErrorFromRequestFailure,
  apiErrorFromResponse,
  isLockedSessionResponse,
  parseRetryAfter,
  unauthorizedApiError,
} from './errors';
import {
  runFullPurgePipeline,
  trackInFlightController,
} from './full-purge';
import {
  RateLimitTracker,
  detectRateLimitBucket,
  sharedRateLimitTracker,
  type RateLimitBucket,
} from './rate-limit';

export type TimeoutTier = 'json' | 'chat' | 'upload';

export const TIMEOUT_TIERS_MS: Record<TimeoutTier, number> = {
  json: 15_000,
  chat: 45_000,
  upload: 60_000,
};

export type ApiRequestInit = RequestInit & {
  timeoutTier?: TimeoutTier;
  timeoutMs?: number;
  idempotencyKey?: string;
  correlationId?: string;
};

export type MultipartRequestOptions = Omit<ApiRequestInit, 'body'> & {
  method?: 'POST' | 'PUT' | 'PATCH';
};

export type ApiRawResponse = {
  status: number;
  ok: boolean;
  notModified: boolean;
  headers: Headers;
  etag?: string;
  location?: string;
  data?: ArrayBuffer;
};

export type CoreApiClient = {
  request: <T>(path: string, init?: ApiRequestInit) => Promise<T>;
  requestMultipart: <T>(
    path: string,
    createFormData: () => FormData,
    options?: MultipartRequestOptions,
  ) => Promise<T>;
  requestRaw: (path: string, init?: ApiRequestInit) => Promise<ApiRawResponse>;
  getAuthorizedHeaders: (extraHeaders?: HeadersInit) => Promise<Record<string, string>>;
  getRateLimitCooldownUntil: (bucket: RateLimitBucket) => number | undefined;
  clearRateLimits: () => void;
};

/**
 * Backward-compatible hook surface so existing test mocks of `useApiClient()`
 * providing only `{ request }` continue to typecheck while full runtime
 * instances expose all methods.
 */
export type ApiClient = {
  request: <T>(path: string, init?: ApiRequestInit) => Promise<T>;
  requestMultipart?: CoreApiClient['requestMultipart'];
  requestRaw?: CoreApiClient['requestRaw'];
  getAuthorizedHeaders?: CoreApiClient['getAuthorizedHeaders'];
  getRateLimitCooldownUntil?: CoreApiClient['getRateLimitCooldownUntil'];
  clearRateLimits?: CoreApiClient['clearRateLimits'];
};

export type ApiClientDependencies = {
  baseUrl: string;
  getValidAccessToken: () => Promise<string | null>;
  refreshSession: TokenRefreshFn;
  invalidateSession: () => Promise<void>;
  fetchImplementation?: typeof fetch;
  queryClient?: QueryClient | null;
  now?: () => number;
};

function generateUuid(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expoCrypto = require('expo-crypto') as { randomUUID?: () => string };
    const candidate = typeof expoCrypto?.randomUUID === 'function'
      ? expoCrypto.randomUUID()
      : undefined;
    if (typeof candidate === 'string' && candidate.length > 0) {
      return candidate;
    }
  } catch {
    // Fallback for Node logic tests where expo-crypto native transform is absent.
  }
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const rand = Math.floor(Math.random() * 16);
    const val = ch === 'x' ? rand : (rand & 0x3) | 0x8;
    return val.toString(16);
  });
}

export function generateIdempotencyKey(): string {
  return generateUuid();
}

export function createApiClient(dependencies: ApiClientDependencies): CoreApiClient {
  const fetchImplementation = dependencies.fetchImplementation ?? fetch;
  const rateLimitTracker = dependencies.now
    ? new RateLimitTracker(dependencies.now)
    : sharedRateLimitTracker;

  let tokenEpoch = 0;
  let lastRefreshedToken: string | null = null;
  let activeRefresh: { failedToken: string; promise: Promise<string | null> } | null = null;

  function recordRateLimitIfNeeded(path: string, response: Response): void {
    if (response.status !== 429) return;
    const bucket = detectRateLimitBucket(path);
    const retryAfter = parseRetryAfter(response.headers.get('Retry-After'));
    rateLimitTracker.recordCooldown(bucket, retryAfter);
    if (rateLimitTracker !== sharedRateLimitTracker) {
      sharedRateLimitTracker.recordCooldown(bucket, retryAfter);
    }
  }

  async function triggerPurge(reason: SessionEndReason): Promise<void> {
    tokenEpoch += 1;
    lastRefreshedToken = null;
    activeRefresh = null;
    await runFullPurgePipeline({
      reason,
      invalidateSession: dependencies.invalidateSession,
      queryClient: dependencies.queryClient,
      clearRateLimits: () => rateLimitTracker.clear(),
    });
  }

  async function refreshSingleFlight(
    failedAccessToken: string,
    capturedEpoch: number,
  ): Promise<string | null> {
    if (capturedEpoch < tokenEpoch && lastRefreshedToken) {
      return lastRefreshedToken;
    }
    if (activeRefresh && activeRefresh.failedToken === failedAccessToken) {
      return activeRefresh.promise;
    }

    const refreshPromise = Promise.resolve()
      .then(() => dependencies.refreshSession(failedAccessToken))
      .then((nextToken) => {
        tokenEpoch += 1;
        lastRefreshedToken = nextToken ?? null;
        return nextToken ?? null;
      });

    const entry = { failedToken: failedAccessToken, promise: refreshPromise };
    activeRefresh = entry;
    try {
      return await refreshPromise;
    } finally {
      if (activeRefresh === entry) {
        activeRefresh = null;
      }
    }
  }

  async function executeAttempt(
    path: string,
    token: string,
    requestInit: ApiRequestInit,
    buildInit: (headers: Headers) => RequestInit,
    defaultTier: TimeoutTier,
    correlationId: string,
    idempotencyKey?: string,
  ): Promise<Response> {
    const callerSignal = requestInit.signal;
    if (callerSignal?.aborted) {
      throw apiErrorFromRequestFailure(callerSignal.reason ?? createAbortError());
    }

    const headers = new Headers(requestInit.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (!headers.has('X-Correlation-Id')) {
      headers.set('X-Correlation-Id', correlationId);
    }
    if (idempotencyKey && !headers.has('Idempotency-Key')) {
      headers.set('Idempotency-Key', idempotencyKey);
    }

    const timeoutMs = requestInit.timeoutMs ?? TIMEOUT_TIERS_MS[requestInit.timeoutTier ?? defaultTier];
    const attemptController = new AbortController();
    const untrack = trackInFlightController(attemptController);
    let timedOut = false;

    const onCallerAbort = () => {
      attemptController.abort(callerSignal?.reason);
    };
    callerSignal?.addEventListener('abort', onCallerAbort, { once: true });

    const timeoutHandle = timeoutMs > 0 && Number.isFinite(timeoutMs)
      ? setTimeout(() => {
          timedOut = true;
          attemptController.abort(new RequestTimeoutError(timeoutMs));
        }, timeoutMs)
      : undefined;

    try {
      const fetchInit = buildInit(headers);
      const response = await fetchImplementation(`${dependencies.baseUrl}${normalizePath(path)}`, {
        ...fetchInit,
        headers,
        signal: attemptController.signal,
      });
      recordRateLimitIfNeeded(path, response);
      return response;
    } catch (error) {
      throw apiErrorFromRequestFailure(error, { timedOut });
    } finally {
      if (timeoutHandle !== undefined) {
        clearTimeout(timeoutHandle);
      }
      callerSignal?.removeEventListener('abort', onCallerAbort);
      untrack();
    }
  }

  async function sendWithAuthRetry(
    path: string,
    requestInit: ApiRequestInit,
    buildInit: (headers: Headers) => RequestInit,
    defaultTier: TimeoutTier,
  ): Promise<Response> {
    if (requestInit.signal?.aborted) {
      throw apiErrorFromRequestFailure(requestInit.signal.reason ?? createAbortError());
    }

    const existingHeaders = new Headers(requestInit.headers);
    const correlationId = requestInit.correlationId
      ?? existingHeaders.get('X-Correlation-Id')
      ?? generateUuid();
    const idempotencyKey = requestInit.idempotencyKey
      ?? existingHeaders.get('Idempotency-Key')
      ?? undefined;

    let accessToken: string | null;
    let capturedEpoch: number;
    try {
      capturedEpoch = tokenEpoch;
      accessToken = await dependencies.getValidAccessToken();
    } catch (error) {
      throw apiErrorFromRequestFailure(error);
    }
    if (!accessToken) throw unauthorizedApiError();

    let response = await executeAttempt(
      path,
      accessToken,
      requestInit,
      buildInit,
      defaultTier,
      correlationId,
      idempotencyKey,
    );

    if (response.status === 401) {
      if (isLockedSessionResponse(response)) {
        const error = await apiErrorFromResponse(response);
        await triggerPurge('account_locked');
        throw error;
      }

      let refreshedToken: string | null;
      try {
        refreshedToken = await refreshSingleFlight(accessToken, capturedEpoch);
      } catch (error) {
        throw apiErrorFromRequestFailure(error);
      }

      if (!refreshedToken) {
        const error = await apiErrorFromResponse(response);
        await triggerPurge('expired');
        throw error;
      }

      response = await executeAttempt(
        path,
        refreshedToken,
        requestInit,
        buildInit,
        defaultTier,
        correlationId,
        idempotencyKey,
      );

      if (response.status === 401) {
        const retryError = await apiErrorFromResponse(response);
        await triggerPurge(isLockedSessionResponse(response) ? 'account_locked' : 'expired');
        throw retryError;
      }
    }

    return response;
  }

  return {
    async request<T>(path: string, init: ApiRequestInit = {}): Promise<T> {
      const response = await sendWithAuthRetry(
        path,
        init,
        (headers) => {
          if (!headers.has('Accept')) {
            headers.set('Accept', 'application/json, application/problem+json');
          }
          if (typeof init.body === 'string' && !headers.has('Content-Type')) {
            headers.set('Content-Type', 'application/json');
          }
          return stripApiRequestOptions(init);
        },
        'json',
      );

      if (!response.ok) throw await apiErrorFromResponse(response);
      if (response.status === 204) return undefined as T;

      const text = await response.text();
      if (!text) return undefined as T;
      try {
        return JSON.parse(text) as T;
      } catch (error) {
        throw apiErrorFromRequestFailure(error);
      }
    },

    async requestMultipart<T>(
      path: string,
      createFormData: () => FormData,
      options: MultipartRequestOptions = {},
    ): Promise<T> {
      const response = await sendWithAuthRetry(
        path,
        options,
        (headers) => {
          headers.delete('Content-Type');
          if (!headers.has('Accept')) {
            headers.set('Accept', 'application/json, application/problem+json');
          }
          return {
            ...stripApiRequestOptions(options),
            method: options.method ?? 'POST',
            body: createFormData(),
          };
        },
        'upload',
      );

      if (!response.ok) throw await apiErrorFromResponse(response);
      if (response.status === 204) return undefined as T;

      const text = await response.text();
      if (!text) return undefined as T;
      try {
        return JSON.parse(text) as T;
      } catch (error) {
        throw apiErrorFromRequestFailure(error);
      }
    },

    async requestRaw(path: string, init: ApiRequestInit = {}): Promise<ApiRawResponse> {
      const response = await sendWithAuthRetry(
        path,
        init,
        () => stripApiRequestOptions(init),
        'json',
      );

      const etag = response.headers.get('ETag') ?? undefined;
      const location = response.headers.get('Location') ?? undefined;

      if (response.status === 304) {
        return {
          status: 304,
          ok: true,
          notModified: true,
          headers: response.headers,
          etag,
          location,
          data: undefined,
        };
      }

      if (!response.ok) throw await apiErrorFromResponse(response);

      if (response.status === 204) {
        return {
          status: 204,
          ok: true,
          notModified: false,
          headers: response.headers,
          etag,
          location,
          data: undefined,
        };
      }

      const data = await response.arrayBuffer();
      return {
        status: response.status,
        ok: true,
        notModified: false,
        headers: response.headers,
        etag,
        location,
        data,
      };
    },

    async getAuthorizedHeaders(extraHeaders?: HeadersInit): Promise<Record<string, string>> {
      let accessToken: string | null;
      try {
        accessToken = await dependencies.getValidAccessToken();
      } catch (error) {
        throw apiErrorFromRequestFailure(error);
      }
      if (!accessToken) throw unauthorizedApiError();

      const result: Record<string, string> = {};
      if (extraHeaders instanceof Headers) {
        extraHeaders.forEach((value, key) => {
          result[key] = value;
        });
      } else if (Array.isArray(extraHeaders)) {
        for (const [key, value] of extraHeaders) {
          result[key] = value;
        }
      } else if (extraHeaders) {
        Object.assign(result, extraHeaders);
      }
      for (const key of Object.keys(result)) {
        if (key.toLowerCase() === 'authorization' && key !== 'Authorization') {
          delete result[key];
        }
      }
      result.Authorization = `Bearer ${accessToken}`;
      const hasCorrelationId = Object.keys(result).some(
        (key) => key.toLowerCase() === 'x-correlation-id',
      );
      if (!hasCorrelationId) {
        result['X-Correlation-Id'] = generateUuid();
      }
      return result;
    },

    getRateLimitCooldownUntil(bucket: RateLimitBucket): number | undefined {
      return rateLimitTracker.getCooldownUntil(bucket);
    },

    clearRateLimits(): void {
      rateLimitTracker.clear();
    },
  };
}

function stripApiRequestOptions(init: ApiRequestInit): RequestInit {
  const {
    timeoutTier: _timeoutTier,
    timeoutMs: _timeoutMs,
    idempotencyKey: _idempotencyKey,
    correlationId: _correlationId,
    ...rest
  } = init;
  return rest;
}

function normalizePath(path: string): string {
  return path.startsWith('/') ? path : `/${path}`;
}

function createAbortError(): Error {
  const error = new Error('The operation was aborted');
  error.name = 'AbortError';
  return error;
}
