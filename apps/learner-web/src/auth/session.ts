import { useSyncExternalStore } from 'react';
import type { UserManager } from 'oidc-client-ts';
import { ApiClient, HttpError } from '@/api/client';
import { i18n } from '@/i18n';
import type { OnboardingInput } from '@/onboarding';
import { SessionCredentials } from './credentials';
import { destination } from './destination';
import { identify, readProfile, type Account, type Learner, type Profile } from './profile';

type Reason = 'unavailable' | 'callback' | 'expired' | 'logoutFailed';
type Session =
  | { status: 'guest'; reason?: Reason }
  | { status: 'loading' | 'denied' | 'failed' | 'redirecting' }
  | { status: 'setup'; account: Account }
  | { status: 'ready'; account: Learner };

const marker = 'lyreo.learner.resume';
const changes = 'lyreo.learner.account-event';
const listeners = new Set<() => void>();
let current: Session = { status: 'guest' };
let manager: UserManager | undefined;
let credentials: SessionCredentials | undefined;
let planChanged = false;
let clearData = () => {};
let loadProfile: (() => Promise<void>) | undefined;

export function useSession() {
  return useSyncExternalStore(subscribe, () => current);
}
function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => { listeners.delete(callback); };
}
function update(session: Session) {
  current = session;
  listeners.forEach(callback => callback());
}

function setResume(enabled: boolean) {
  try {
    if (enabled) sessionStorage.setItem(marker, '1');
    else sessionStorage.removeItem(marker);
  } catch { /* No restore if the user disables tab storage. */ }
}

function clear() {
  credentials?.close();
  credentials = undefined;
  planChanged = false;
  loadProfile = undefined;
  manager = undefined;
  setResume(false);
  clearData();
}

function broadcast(event: 'logout' | 'onboarded') {
  try { localStorage.setItem(changes, event + ':' + crypto.randomUUID()); } catch {
    // The focus handler also checks for an onboarding completed elsewhere.
  }
}

function endLocal(reason?: Reason) {
  const oidc = manager;
  clear();
  void oidc?.removeUser();
  update({ status: 'guest', reason });
}

export async function logout() {
  const oidc = manager;
  clear();
  update({ status: 'redirecting' });
  broadcast('logout');
  try {
    if (!oidc) throw new Error('No session');
    await oidc.signoutRedirect({ redirectMethod: 'replace' });
  } catch {
    await oidc?.removeUser();
    update({ status: 'guest', reason: 'logoutFailed' });
  }
}

export async function login(path: string, intent: 'login' | 'register' | 'resume' | 'google' = 'login') {
  if (current.status !== 'guest') return;
  const prompt = intent === 'register' ? 'create' : intent === 'resume' ? 'none'
    : current.reason ? 'login' : undefined;
  update({ status: 'redirecting' });
  try {
    const oidc = (await import('./oidc')).createManager();
    await oidc.clearStaleState();
    await oidc.signinRedirect({
      prompt, state: destination(path), ui_locales: i18n.language,
      ...(intent === 'google' ? { extraQueryParams: { kc_idp_hint: 'google' } } : {}),
      redirectMethod: intent === 'resume' ? 'replace' : 'assign',
    });
  } catch { endLocal('unavailable'); }
}

export function retryProfile() { return loadProfile?.(); }

async function callback(url: string, replace: (path: string) => Promise<void>) {
  update({ status: 'loading' });
  try {
    const oidc = (await import('./oidc')).createManager();
    manager = oidc;
    const user = await oidc.signinRedirectCallback(url);
    if (manager !== oidc) return;
    const auth = new SessionCredentials(user, oidc, () => endLocal('expired'));
    credentials = auth;
    const api = new ApiClient(auth);
    setResume(true);
    await replace(destination(user.state));
    if (auth.signal.aborted) return;
    loadProfile = async () => {
      update({ status: 'loading' });
      try {
        const account = await identify(api, user.profile.sub);
        planChanged = false;
        let profile = await readProfile(account);
        if (!profile && planChanged) profile = await readProfile(account);
        if (!auth.signal.aborted) update(profile
          ? { status: 'ready', account: { ...account, profile } }
          : { status: 'setup', account });
      } catch (error) {
        if (!auth.signal.aborted) update({ status: error instanceof HttpError && error.status === 403 ? 'denied' : 'failed' });
      }
    };
    await loadProfile();
  } catch (error) {
    const expired = error && typeof error === 'object' && 'error' in error && error.error === 'login_required';
    endLocal(expired ? 'expired' : 'callback');
  }
}

export async function savePlan(account: Account, input: OnboardingInput) {
  const profile = await account.api.request<Profile>('/api/v1/learner/onboarding', {
    method: 'PUT', body: JSON.stringify(input),
  });
  if (profile?.learnerId !== account.me.id) throw new Error('Unexpected owner');
  if (current.status !== 'setup' || current.account !== account) return;
  update({ status: 'ready', account: { ...account, profile } });
  broadcast('onboarded');
}

async function recheckPlan() {
  const session = current;
  if (session.status !== 'setup') return;
  try {
    const profile = await readProfile(session.account);
    if (profile && current === session) update({ status: 'ready', account: { ...session.account, profile } });
  } catch (error) {
    if (current === session && error instanceof HttpError && error.status === 403) update({ status: 'denied' });
    // A transient background failure must not discard answers.
  }
}

// Invoked once outside React. StrictMode and route re-renders must never redeem a code twice.
export function startSession(url: URL, replace: (path: string) => Promise<void>, purge: () => void) {
  clearData = purge;
  window.addEventListener('storage', event => {
    if (event.key !== changes) return;
    if (event.newValue?.startsWith('logout:')) endLocal();
    if (event.newValue?.startsWith('onboarded:')) {
      if (current.status === 'loading') planChanged = true;
      else void recheckPlan();
    }
  });
  window.addEventListener('focus', recheckPlan);
  window.addEventListener('pageshow', event => {
    if (event.persisted) window.location.reload();
  });
  if (url.pathname === '/auth/callback') {
    void callback(url.href, replace);
  } else if (url.pathname === '/auth/logout') {
    endLocal();
  } else {
    try {
      if (sessionStorage.getItem(marker)) void login(url.pathname + url.search + url.hash, 'resume');
    } catch { /* Public routes remain usable without storage. */ }
  }
}
