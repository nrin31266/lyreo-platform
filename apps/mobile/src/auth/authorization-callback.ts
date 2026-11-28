export type AuthorizationCallbackParams = {
  code?: string;
  error?: string;
  state?: string;
};

export type PendingAuthorizationRequest = {
  state: string;
  codeVerifier?: string;
};

export type AuthorizationCallbackResolution =
  | { type: 'exchange'; code: string; codeVerifier: string; key: string }
  | { type: 'provider-error' }
  | { type: 'invalid' };

/**
 * Selects the in-memory PKCE request when its state matches, falling back to
 * a persisted request when the OS killed the app during the browser handoff.
 */
export function selectPendingAuthorizationRequest(
  state: string | undefined,
  inMemoryRequest: PendingAuthorizationRequest | null,
  persistedRequest: PendingAuthorizationRequest | null,
): PendingAuthorizationRequest | null {
  if (state && inMemoryRequest?.state === state && inMemoryRequest.codeVerifier) {
    return inMemoryRequest;
  }
  if (state && persistedRequest?.state === state && persistedRequest.codeVerifier) {
    return persistedRequest;
  }
  return inMemoryRequest ?? persistedRequest;
}

export function resolveAuthorizationCallback(
  params: AuthorizationCallbackParams,
  request: PendingAuthorizationRequest | null,
): AuthorizationCallbackResolution {
  if (params.error) return { type: 'provider-error' };
  if (
    !params.code
    || !params.state
    || !request?.codeVerifier
    || params.state !== request.state
  ) {
    return { type: 'invalid' };
  }

  return {
    type: 'exchange',
    code: params.code,
    codeVerifier: request.codeVerifier,
    key: `${params.state}:${params.code}`,
  };
}
