import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
test.skip(process.env.LEARNER_AUTH_E2E !== 'isolated', 'Requires the disposable local Keycloak + Core stack');

const issuer = 'http://localhost:18081';
const profile = '/api/v1/learner/profile';
const onboarding = '/api/v1/learner/onboarding';
const saved = { goal: 'TOEIC', currentLevel: 'B2', dailyMinutes: 20, toeicTargetScore: 750 };
const home = (page: Page) => page.getByRole('heading', { name: 'Your study plan', level: 1 });
const firstStep = (page: Page) => page.getByRole('heading', { name: 'Why are you learning English?', level: 1 });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function activate(target: Locator, key = 'Enter') {
  if (test.info().project.use.hasTouch) await target.tap();
  else await target.press(key);
}

async function checkStep(page: Page, state: string) {
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const directory = process.env.LEARNER_QA_DIR;
  if (directory) {
    await page.locator('form.study-plan').screenshot({
      path: join(directory, `${test.info().project.name}-onboarding-${state}.png`),
    });
  }
}

test('register, retry onboarding, sync another tab and read the saved plan after reload', async ({
  page, context, baseURL,
}) => {
  test.setTimeout(90_000);
  const app = new URL(baseURL!);
  expect(['localhost', '127.0.0.1']).toContain(app.hostname);
  await context.route('**/*', route => {
    const origin = new URL(route.request().url()).origin;
    return origin === app.origin || origin === issuer ? route.continue() : route.abort();
  });

  await page.goto('/login?returnTo=' + encodeURIComponent('/?from=setup'));
  await expect(page.locator('#kc-form-login')).toBeVisible();
  await page.locator('#kc-registration a').click();
  await page.waitForURL(url => url.origin === issuer && url.pathname.startsWith('/realms/'));
  const form = page.locator('#kc-register-form');
  await expect(form).toBeVisible();
  // Do not enter credentials if either the registration page or its submission target is remote.
  expect(new URL(page.url()).origin).toBe(issuer);
  expect(await form.evaluate(element => new URL((element as HTMLFormElement).action).origin)).toBe(issuer);
  const email = `test-${randomUUID()}@example.invalid`;
  await form.locator('#firstName').fill('Learner');
  await form.locator('#email').fill(email);
  await expect(form.locator('#username')).toHaveCount(0);
  await expect(form.locator('input:visible')).toHaveCount(4); // email, display name, password and confirmation
  // Keep the disposable secret inside the form, outside Playwright arguments and logs.
  await form.evaluate((element, expectedOrigin) => {
    if (location.origin !== expectedOrigin) throw new Error('Unexpected registration origin');
    const password = `Test!${crypto.randomUUID()}9`;
    for (const selector of ['#password', '#password-confirm']) {
      const input = element.querySelector<HTMLInputElement>(selector);
      if (!input) throw new Error('Missing registration field');
      input.value = password;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }, issuer);

  let resume!: () => void;
  const waiting = new Promise<void>(resolve => { resume = resolve; });
  await page.route(profile, async route => {
    await waiting;
    await route.continue();
  }, { times: 1 });
  const loading = page.waitForRequest(profile);
  const firstProfile = page.waitForResponse(profile);
  try {
    await activate(form.locator('[type=submit]'));
    await loading;
    await expect(page.getByRole('status').filter({ hasText: 'Loading your profile…' })).toBeVisible();
    await expect(firstStep(page)).toHaveCount(0);
    await expect(home(page)).toHaveCount(0);
  } finally {
    resume();
  }
  expect(await (await firstProfile).json()).toMatchObject({ onboarded: false, profile: null });
  await expect(firstStep(page)).toBeVisible();

  const other = await context.newPage();
  await other.goto('/');
  await activate(button(other, 'Sign in'));
  await expect(firstStep(other)).toBeVisible({ timeout: 15_000 });
  // Hold an old server response in flight while another tab completes setup.
  const slow = await context.newPage();
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  let pending!: () => void;
  const captured = new Promise<void>(resolve => { pending = resolve; });
  await slow.route(profile, async route => {
    const response = await route.fetch();
    expect((await response.json()).onboarded).toBe(false);
    pending();
    await delayed;
    await route.fulfill({ response });
  }, { times: 1 });
  await slow.goto('/');
  await activate(button(slow, 'Sign in'));
  await captured;
  await page.bringToFront();

  const goal = page.getByRole('radio', { name: 'TOEIC preparation' });
  const level = page.getByRole('radio', { name: /B2/ });
  await activate(goal, 'Space');
  await activate(button(page, '750'));
  await checkStep(page, 'goal');
  await activate(button(page, 'Continue'));
  await activate(level, 'Space');
  await checkStep(page, 'level');
  await page.goBack();
  await expect(goal).toBeChecked();
  await expect(page.getByLabel('Target TOEIC score')).toHaveValue('750');
  await activate(button(page, 'Continue'));
  await expect(level).toBeChecked();
  await activate(button(page, 'Continue'));
  await activate(button(page, '20'));
  await expect(page.getByText('140 minutes a week')).toBeVisible();
  await checkStep(page, 'time');
  await page.keyboard.press('?');
  await expect(page).toHaveURL('/?from=setup');
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(button(page, 'Sign out')).toBeVisible();

  await page.route(onboarding, route => route.fulfill({ status: 503 }), { times: 1 });
  await activate(button(page, 'Save and start'));
  await expect(page.getByRole('alert').filter({ hasText: 'couldn’t confirm' })).toBeVisible();
  await expect(page.getByLabel('Minutes per day')).toHaveValue('20');
  await expect(firstStep(other)).toBeVisible();
  const response = page.waitForResponse(onboarding);
  await activate(button(page, 'Try again'));
  const result = await response;
  expect(result.request().method()).toBe('PUT');
  expect(result.request().postDataJSON()).toEqual(saved);
  expect(result.status()).toBe(200);
  expect(await result.json()).toMatchObject(saved);
  await expect(home(page)).toBeVisible();
  await other.bringToFront();
  await expect(home(other)).toBeVisible({ timeout: 15_000 });
  await expect(firstStep(other)).toHaveCount(0);
  release();
  await expect(home(slow)).toBeVisible({ timeout: 15000 });

  await page.bringToFront();
  const afterReload = page.waitForResponse(profile);
  await page.reload();
  await expect(home(page)).toBeVisible({ timeout: 15_000 });
  expect(await (await afterReload).json()).toMatchObject({ onboarded: true, profile: saved });
  await expect(home(page)).toBeVisible();
  await expect(firstStep(page)).toHaveCount(0);
});
