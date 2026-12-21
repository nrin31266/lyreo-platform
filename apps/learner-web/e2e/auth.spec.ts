import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { button, isolatedAccounts, signIn } from './isolated';

test.use({ screenshot: 'off', video: 'off', trace: 'off' });


const me = '/api/v1/me';
const profile = '/api/v1/learner/profile';
const plan = (page: Page) => page.getByRole('heading', { name: 'Your study plan' });

test('invalid callback is scrubbed, does not reflect private errors and offers recovery', async ({ page }) => {
  await page.goto('/auth/callback#error=access_denied&state=wrong&error_description=private');
  await expect(page.getByRole('alert')).toContainText('sign-in link is invalid');
  await expect(page.locator('body')).not.toContainText('private');
  await expect(page).toHaveURL('/');
  await expect(button(page, 'Sign in')).toBeVisible();
  await page.getByRole('combobox', { name: 'Language' }).selectOption('vi');
  await expect(button(page, 'Tạo tài khoản')).toBeVisible();
  const directory = process.env.LEARNER_QA_DIR;
  if (directory) await page.screenshot({ path: join(directory, test.info().project.name + '-welcome.png'), fullPage: true });
  await page.evaluate(() => { document.documentElement.style.zoom = '2'; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('a failed sign-in request leaves an accessible retry path', async ({ page }) => {
  await page.route('**/.well-known/openid-configuration', route => route.abort());
  await page.goto('/');
  await button(page, 'Sign in').press('Enter');
  await expect(page.getByRole('alert')).toContainText('couldn’t open sign-in');
  await expect(button(page, 'Sign in')).toBeEnabled();
});

test.describe('isolated accounts', () => {
  isolatedAccounts();

  test('PKCE, renewal, profile retry, same learner as Mobile, logout and switch to a non-learner', async ({
    page, request,
  }) => {
    const email = process.env.LEARNER_QA_EMAIL!;
    const mobile = 'http://127.0.0.1:18080/api/v1/auth/';
    await page.goto('/login?returnTo=' + encodeURIComponent('//outside.invalid/a'));
    let refreshes = 0;
    page.on('request', req => {
      if (req.url().endsWith('/token') && req.postData()?.includes('grant_type=refresh_token')) refreshes++;
    });
    await page.route(me, route => route.fulfill({ status: 401 }), { times: 1 });
    await page.route(profile, route => route.fulfill({ status: 503 }), { times: 1 });
    await signIn(page, email);
    await expect(page.getByRole('alert')).toContainText('couldn’t load your profile');
    await expect(plan(page)).toHaveCount(0);
    expect(refreshes).toBe(1);
    const identity = page.waitForResponse(me);
    const loaded = page.waitForResponse(profile);
    await button(page, 'Try again').click();
    await expect(plan(page)).toBeVisible();
    await expect(page).toHaveURL('/');
    await expect(page.getByText('English for work')).toBeVisible();
    const browserIdentity = await (await identity).json();
    const sent = await (await identity).request().headerValue('authorization');
    const claims = JSON.parse(Buffer.from(sent!.split('.')[1], 'base64url').toString());
    expect([claims.aud].flat()).toContain('lyreo-core-service');
    expect(claims.azp).toBe('lyreo-learner-web');
    expect(await page.evaluate(() => [sessionStorage, localStorage].some(store =>
      /access_token|id_token|refresh_token|code_verifier/i.test(JSON.stringify(store))))).toBe(false);
    const login = await request.post(mobile + 'login', {
      data: { identifier: email, password: process.env.LEARNER_QA_PASSWORD }, maxRedirects: 0,
    });
    expect(login.status()).toBe(200);
    const { accessToken, refreshToken } = await login.json();
    try {
      const options = { headers: { Authorization: 'Bearer ' + accessToken }, maxRedirects: 0 };
      const fromMobile = await (await request.get(me, options)).json();
      expect(fromMobile.id === browserIdentity.id && fromMobile.subject === browserIdentity.subject).toBe(true);
      const mobilePlan = await (await request.get(profile, options)).json();
      expect(mobilePlan).toEqual(await (await loaded).json());
    } finally {
      expect((await request.post(mobile + 'logout', { data: { refreshToken }, maxRedirects: 0 })).status()).toBe(204);
    }
    await button(page, 'Account menu').click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(button(page, 'Sign in')).toBeVisible({ timeout: 15000 });
    await signIn(page, process.env.LEARNER_QA_WRONG_EMAIL!);
    await expect(page.getByRole('alert')).toContainText('can’t access learner activities');
    await expect(plan(page)).toHaveCount(0);
    await expect(page.getByText('English for work')).toHaveCount(0);
  });

  test('Core rejects a locked account even while identity provider sync is pending', async ({ page }) => {
    await page.goto('/');
    const response = page.waitForResponse(me);
    await signIn(page, process.env.LEARNER_QA_LOCKED_EMAIL!);
    expect((await response).status()).toBe(401);
    await expect(page.getByRole('alert')).toContainText('session ended');
    await expect(plan(page)).toHaveCount(0);
    await expect(button(page, 'Sign in')).toBeVisible();
  });

  test('internal link survives sign-in and reload, without replaying the callback', async ({ page }) => {
    const path = '/help/shortcuts?from=account#main';
    await page.goto('/login?returnTo=' + encodeURIComponent(path));
    await signIn(page, process.env.LEARNER_QA_EMAIL!, true);
    await expect(page).toHaveURL(path);
    await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible();
    await expect(page).toHaveURL(path);
    await button(page, 'Account menu').click();
    await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeVisible();
  });
});
