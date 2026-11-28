import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { getMobileEnv } from '@/config/env';
import type { TokenSet } from './session-manager';

WebBrowser.maybeCompleteAuthSession();

export const oidcRedirectUri = AuthSession.makeRedirectUri({
  scheme: 'lyreo',
  path: 'auth/callback',
});

export function getAuthRequestConfig(): AuthSession.AuthRequestConfig {
  return {
    clientId: getMobileEnv().oidcClientId,
    responseType: AuthSession.ResponseType.Code,
    scopes: ['openid', 'profile', 'email', 'offline_access'],
    redirectUri: oidcRedirectUri,
    usePKCE: true,
  };
}

export function discoverOidc(): Promise<AuthSession.DiscoveryDocument> {
  return AuthSession.fetchDiscoveryAsync(getMobileEnv().oidcIssuer);
}

export async function exchangeAuthorizationCode(
  code: string,
  codeVerifier: string,
  discovery: AuthSession.DiscoveryDocument,
): Promise<TokenSet> {
  const response = await AuthSession.exchangeCodeAsync({
    clientId: getMobileEnv().oidcClientId,
    code,
    redirectUri: oidcRedirectUri,
    extraParams: { code_verifier: codeVerifier },
  }, discovery);
  return toTokenSet(response);
}

export async function refreshOidcTokens(
  refreshToken: string,
  discovery: AuthSession.DiscoveryDocument,
): Promise<TokenSet> {
  const response = await AuthSession.refreshAsync({
    clientId: getMobileEnv().oidcClientId,
    refreshToken,
  }, discovery);
  return toTokenSet(response);
}

export function isOidcAccessTokenFresh(token: TokenSet): boolean {
  return AuthSession.TokenResponse.isTokenFresh(token, -45);
}

export function isInvalidOidcRefreshError(error: unknown): boolean {
  return error instanceof AuthSession.TokenError
    && (error.code === 'invalid_grant' || error.code === 'invalid_token');
}

export type EndOidcSessionOptions = {
  refreshToken?: string;
  idToken?: string;
};

export async function endOidcSession(
  discovery: AuthSession.DiscoveryDocument,
  options?: EndOidcSessionOptions,
): Promise<void> {
  const clientId = getMobileEnv().oidcClientId;
  const refreshToken = options?.refreshToken;
  const idToken = options?.idToken;

  if (discovery.endSessionEndpoint && (refreshToken || idToken)) {
    const body = new URLSearchParams();
    body.set('client_id', clientId);
    if (refreshToken) body.set('refresh_token', refreshToken);
    if (idToken) body.set('id_token_hint', idToken);

    await fetch(discovery.endSessionEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    return;
  }

  if (discovery.revocationEndpoint && refreshToken) {
    const body = new URLSearchParams();
    body.set('client_id', clientId);
    body.set('token', refreshToken);
    body.set('token_type_hint', 'refresh_token');

    await fetch(discovery.revocationEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
  }
}

function toTokenSet(response: AuthSession.TokenResponse): TokenSet {
  return {
    accessToken: response.accessToken,
    expiresIn: response.expiresIn,
    issuedAt: response.issuedAt,
    refreshToken: response.refreshToken,
    idToken: response.idToken,
  };
}
