import type { User } from 'oidc-client-ts';
import { expect, it, vi } from 'vitest';
import { learnerIssuer } from '@/env';
import { destination } from './destination';
import { SessionCredentials } from './credentials';
import { identify, readProfile } from './profile';
import { ApiClient } from '@/api/client';

it('accepts only local application destinations, including after URL normalization', () => {
  for (const value of [undefined, false, 'javascript:alert(1)', 'https://example.org', '//example.org',
    '//' + location.host + '/lesson', '/%2fexample.org', '/foo/..//example.org', '/\\example.org',
    '/%5cexample.org', '/%zz', '/auth/callback', '/login?next=/', '/api/v1/me', '/%61uth/logout']) {
    expect(destination(value)).toBe('/');
  }
  expect(destination('/help/shortcuts?q=abc#main')).toBe('/help/shortcuts?q=abc#main');
});

it('refuses remote HTTP, credentials and query strings in issuer configuration', () => {
  for (const value of ['http://example.org/realms/a', 'https://u:p@x/realms/a', 'https://x/realms/a?client=1']) {
    expect(() => learnerIssuer(value)).toThrow('VITE_KEYCLOAK_ISSUER');
  }
  expect(learnerIssuer('https://id.example.org/realms/a')).toBe('https://id.example.org/realms/a');
});

function user(access_token = 'old', sub = 'learner') {
  return { access_token, refresh_token: 'fixture', expires_in: 180, profile: { sub } } as User;
}

function setup() {
  const manager = { signinSilent: vi.fn().mockResolvedValue(user('fresh')), removeUser: vi.fn() };
  const expired = vi.fn();
  const auth = new SessionCredentials(user(), manager, expired);
  return { auth, manager, expired };
}

it('rotates once for concurrent requests and ignores a late 401 for an older token', async () => {
  const { auth, manager } = setup();
  expect(await Promise.all([auth.token('old'), auth.token('old'), auth.token()])).toEqual(['fresh', 'fresh', 'fresh']);
  expect(await auth.token('old')).toBe('fresh');
  expect(manager.signinSilent).toHaveBeenCalledTimes(1);
});

it('preserves retry on a connection failure but expires an invalid grant', async () => {
  const { auth, manager, expired } = setup();
  manager.signinSilent.mockRejectedValueOnce(new TypeError()).mockRejectedValueOnce({ error: 'invalid_grant' });
  await expect(auth.token('old')).rejects.toThrow();
  expect(auth.signal.aborted).toBe(false);
  await expect(auth.token('old')).rejects.toMatchObject({ error: 'invalid_grant' });
  expect(auth.signal.aborted).toBe(true);
  expect(expired).toHaveBeenCalledTimes(1);
});

it('rejects identity changes and late renewals after logout', async () => {
  const { auth, manager, expired } = setup();
  manager.signinSilent.mockResolvedValue(user('fresh', 'other'));
  await expect(auth.token('old')).rejects.toThrow();
  expect(expired).toHaveBeenCalledOnce();
  const session = setup();
  const pending = session.auth.token('old');
  session.auth.close();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  expect(session.manager.removeUser).toHaveBeenCalledOnce();
});

it('requires a verified subject, an exact role and matching profile identifiers', async () => {
  const api = new ApiClient(setup().auth);
  const me = { id: 'a', subject: 'subject', email: '', roles: ['LEARNER', 'ADMIN'] };
  const request = vi.spyOn(api, 'request').mockResolvedValue(me);
  await expect(identify(api, 'other')).rejects.toMatchObject({ status: 403 });
  for (const roles of [['ADMIN'], ['ROLE_LEARNER'], 'LEARNER']) {
    request.mockResolvedValueOnce({ ...me, roles });
    await expect(identify(api, 'subject')).rejects.toMatchObject({ status: 403 });
  }
  const account = await identify(api, 'subject');
  for (const result of [
    { userId: 'b', onboarded: false, profile: null },
    { userId: 'a', onboarded: true, profile: null },
    { userId: 'a', onboarded: true, profile: { learnerId: 'b' } },
  ]) {
    request.mockResolvedValueOnce(result);
    await expect(readProfile(account)).rejects.toMatchObject({ status: 403 });
  }
});
