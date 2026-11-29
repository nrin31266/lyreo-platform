import { QueryClient } from '@tanstack/react-query';
import { act, render, waitFor } from '@testing-library/react-native';
import { createApiClient } from '@/api/client';
import { registerPurgeHandler } from '@/api/purge-registry';
import { setActiveQueryClient } from '@/api/query-client';
import { SessionProvider, useSession } from './session-provider';

jest.mock('@/config/env', () => ({
  getMobileEnv: () => ({ coreApiUrl: 'https://core.example.test' }),
}));

jest.mock('expo-secure-store', () => ({
  deleteItemAsync: jest.fn().mockResolvedValue(undefined),
  getItemAsync: jest.fn().mockResolvedValue(null),
  setItemAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-image', () => ({
  Image: {
    clearMemoryCache: jest.fn().mockResolvedValue(true),
    clearDiskCache: jest.fn().mockResolvedValue(true),
  },
}));

const baseUrl = 'https://core.example.test';
const tokens = { accessToken: 'access', refreshToken: 'refresh', expiresIn: 300, tokenType: 'Bearer' };
const respond = (body: object, status = 200) => new Response(JSON.stringify(body), { status });

async function mountSession() {
  let session!: ReturnType<typeof useSession>;
  function Probe() {
    session = useSession();
    return null;
  }

  const view = await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(session.status).toBe('unauthenticated'));
  return { view, getSession: () => session };
}

afterEach(() => {
  setActiveQueryClient(null);
  jest.restoreAllMocks();
});

it('posts register, refresh, and logout to Core without a bearer header', async () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(respond(tokens, 201))
    .mockResolvedValueOnce(respond({ ...tokens, accessToken: 'rotated-access', refreshToken: 'rotated-refresh' }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  const { view, getSession } = await mountSession();

  await act(async () => getSession().register('new@example.test', 'Passw0rd!', 'New Learner'));
  expect(getSession().status).toBe('authenticated');

  await act(async () => {
    expect(await getSession().refreshSession('access')).toBe('rotated-access');
  });
  await act(async () => getSession().signOut());

  expect(getSession().status).toBe('unauthenticated');
  expect(fetchMock.mock.calls.map(([url, request]) => [
    url,
    request?.method,
    new Headers(request?.headers).get('Authorization'),
    JSON.parse(String(request?.body)),
  ])).toEqual([
    [`${baseUrl}/api/v1/auth/register`, 'POST', null, {
      email: 'new@example.test', password: 'Passw0rd!', displayName: 'New Learner',
    }],
    [`${baseUrl}/api/v1/auth/refresh`, 'POST', null, { refreshToken: 'refresh' }],
    [`${baseUrl}/api/v1/auth/logout`, 'POST', null, { refreshToken: 'rotated-refresh' }],
  ]);
  await view.unmount();
});

it.each(['preemptive', '401 retry'])('purges an invalid refresh exactly once during %s', async (path) => {
  const fetchMock = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(respond(tokens))
    .mockResolvedValueOnce(respond({ code: 'INVALID_REFRESH_TOKEN' }, 401));
  const queryClient = new QueryClient();
  setActiveQueryClient(queryClient);
  const purgeHandler = jest.fn();
  const unregister = registerPurgeHandler('auth-expiry-test', purgeHandler);
  const { view, getSession } = await mountSession();

  try {
    await act(async () => getSession().login('learner', 'Passw0rd!'));
    expect(getSession().status).toBe('authenticated');
    expect(fetchMock).toHaveBeenNthCalledWith(1, `${baseUrl}/api/v1/auth/login`, expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ identifier: 'learner', password: 'Passw0rd!' }),
    }));

    queryClient.setQueryData(['learner-private'], 'stale value');
    const protectedFetch = jest.fn(async () => respond({ code: 'AUTHENTICATION_REQUIRED' }, 401));
    const client = createApiClient({
      baseUrl,
      getValidAccessToken: getSession().getValidAccessToken,
      refreshSession: getSession().refreshSession,
      invalidateSession: getSession().invalidateSession,
      fetchImplementation: protectedFetch,
      queryClient,
    });

    if (path === 'preemptive') jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 301_000);
    await act(async () => {
      await expect(client.request('/api/v1/me')).rejects.toMatchObject({ code: 'INVALID_REFRESH_TOKEN' });
    });
    expect(getSession().status).toBe('unauthenticated');
    expect(getSession().error).toBe('sessionExpired');
    expect(queryClient.getQueryData(['learner-private'])).toBeUndefined();
    expect(purgeHandler).toHaveBeenCalledTimes(1);
    expect(protectedFetch).toHaveBeenCalledTimes(path === 'preemptive' ? 0 : 1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  } finally {
    unregister();
    await view.unmount();
  }
});

it.each([
  ['INVALID_CREDENTIALS', 'invalidCredentials', 'login'],
  ['EMAIL_ALREADY_REGISTERED', 'emailAlreadyRegistered', 'register'],
  ['WEAK_PASSWORD', 'weakPassword', 'register'],
  ['ACCOUNT_LOCKED', 'accountLocked', 'login'],
  ['LEARNER_ROLE_REQUIRED', 'learnerRoleRequired', 'login'],
] as const)('maps Core auth failure %s to SessionErrorCode %s', async (code, expectedError, mode) => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(respond({ code }, 401));
  const { view, getSession } = await mountSession();

  try {
    await act(async () => {
      if (mode === 'login') {
        await getSession().login('learner@example.test', 'Passw0rd!');
      } else {
        await getSession().register('learner@example.test', 'weak', 'Learner');
      }
    });
    expect(getSession().status).toBe('unauthenticated');
    expect(getSession().error).toBe(expectedError);
  } finally {
    await view.unmount();
  }
});

it.each([
  ['ACCOUNT_LOCKED', 'accountLocked'],
  ['LEARNER_ROLE_REQUIRED', 'learnerRoleRequired'],
] as const)('purges session and surfaces %s when refresh is rejected with %s', async (code, expectedError) => {
  jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(respond(tokens))
    .mockResolvedValueOnce(respond({ code }, 403));
  const queryClient = new QueryClient();
  setActiveQueryClient(queryClient);
  const purgeHandler = jest.fn();
  const unregister = registerPurgeHandler('refresh-rejection-test', purgeHandler);
  const { view, getSession } = await mountSession();

  try {
    await act(async () => getSession().login('learner', 'Passw0rd!'));
    queryClient.setQueryData(['learner-private'], 'cached');
    await act(async () => {
      await expect(getSession().refreshSession('access')).rejects.toMatchObject({ code });
    });
    expect(getSession().status).toBe('unauthenticated');
    expect(getSession().error).toBe(expectedError);
    expect(queryClient.getQueryData(['learner-private'])).toBeUndefined();
    expect(purgeHandler).toHaveBeenCalledTimes(1);
  } finally {
    unregister();
    await view.unmount();
  }
});
