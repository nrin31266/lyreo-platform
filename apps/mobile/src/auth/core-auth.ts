import {
  ApiError,
  apiErrorFromRequestFailure,
  apiErrorFromResponse,
} from '@/api/errors';
import { getMobileEnv } from '@/config/env';
import { SessionAccessRejectedError, type TokenSet } from './session-manager';

type TokenEndpoint = 'login' | 'register' | 'refresh';

const AUTH_TIMEOUT_MS = 15_000;

async function postAuth(
  endpoint: TokenEndpoint | 'logout',
  payload: Record<string, string>,
  signal?: AbortSignal,
): Promise<unknown> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, AUTH_TIMEOUT_MS);

  try {
    const response = await fetch(`${getMobileEnv().coreApiUrl}/api/v1/auth/${endpoint}`, {
      method: 'POST',
      headers: {
        Accept: 'application/json, application/problem+json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!response.ok) throw await apiErrorFromResponse(response);
    if (endpoint === 'logout') return;

    // Keep the timeout active until the token response body has arrived.
    return await response.json();
  } catch (error) {
    throw apiErrorFromRequestFailure(error, { timedOut });
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

async function requestTokens(
  endpoint: TokenEndpoint,
  payload: Record<string, string>,
  signal?: AbortSignal,
): Promise<TokenSet> {
  const issuedAt = Date.now() / 1000;
  const data: unknown = await postAuth(endpoint, payload, signal);
  if (!data || typeof data !== 'object') {
    throw new Error('The auth endpoint returned an invalid token response');
  }
  const { accessToken, refreshToken, expiresIn, tokenType } = data as Partial<
    TokenSet & { tokenType: string }
  >;
  if (
    !accessToken || typeof accessToken !== 'string'
    || !refreshToken || typeof refreshToken !== 'string'
    || typeof expiresIn !== 'number' || !Number.isFinite(expiresIn) || expiresIn <= 0
    || typeof tokenType !== 'string' || tokenType.toLowerCase() !== 'bearer'
  ) {
    throw new Error('The auth endpoint returned an invalid token response');
  }
  return { accessToken, refreshToken, expiresIn, issuedAt };
}

export function loginWithCore(identifier: string, password: string, signal: AbortSignal) {
  return requestTokens('login', { identifier, password }, signal);
}

export function registerWithCore(
  email: string,
  password: string,
  displayName: string,
  signal: AbortSignal,
) {
  return requestTokens('register', { email, password, displayName }, signal);
}

export async function refreshWithCore(refreshToken: string): Promise<TokenSet> {
  try {
    return await requestTokens('refresh', { refreshToken });
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.code === 'ACCOUNT_LOCKED') {
        throw new SessionAccessRejectedError('account_locked', error);
      }
      if (error.code === 'LEARNER_ROLE_REQUIRED') {
        throw new SessionAccessRejectedError('forbidden_role', error);
      }
      if (error.code === 'INVALID_REFRESH_TOKEN') {
        throw new SessionAccessRejectedError('expired', error);
      }
    }
    throw error;
  }
}

export async function logoutWithCore(refreshToken: string): Promise<void> {
  await postAuth('logout', { refreshToken });
}

export function isCoreAccessTokenFresh(token: TokenSet): boolean {
  if (token.expiresIn === undefined) return false;
  const refreshBuffer = Math.min(45, token.expiresIn / 2);
  return Date.now() / 1000 < token.issuedAt + token.expiresIn - refreshBuffer;
}
