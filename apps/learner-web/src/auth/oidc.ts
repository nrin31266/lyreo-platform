import { InMemoryWebStorage, UserManager, WebStorageStateStore } from 'oidc-client-ts';
import { learnerIssuer } from '@/env';

export function createManager() {
  const base = window.location.origin;
  return new UserManager({
    authority: learnerIssuer(),
    client_id: 'lyreo-learner-web',
    redirect_uri: base + '/auth/callback',
    post_logout_redirect_uri: base + '/auth/logout',
    scope: 'openid profile email',
    response_type: 'code',
    response_mode: 'fragment',
    disablePKCE: false,
    userStore: new WebStorageStateStore({ store: new InMemoryWebStorage() }),
    stateStore: new WebStorageStateStore({ store: sessionStorage, prefix: 'lyreo.oidc.' }),
    automaticSilentRenew: false,
    requestTimeoutInSeconds: 15,
    silentRequestTimeoutInSeconds: 15,
  });
}
