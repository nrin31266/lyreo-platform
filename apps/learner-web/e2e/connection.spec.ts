import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const connection = '/help/connection';
const health = '/actuator/health';

async function checkLayout(page: Page, state: string) {
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const directory = process.env.LEARNER_QA_DIR;
  if (directory) {
    const name = test.info().project.name;
    await page.screenshot({ path: join(directory, `${name}-${state}.png`), fullPage: true });
  }
}

test('direct navigation and reload reach Core through the preview origin', async ({ page, request }) => {
  const healthResponse = page.waitForResponse(health);
  await page.goto(connection);
  const response = await healthResponse;
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ status: 'UP' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('You’re connected');
  await expect(page).toHaveTitle('Connection check · Lyreo');
  await checkLayout(page, 'online');

  await page.getByRole('combobox', { name: 'Language' }).selectOption('vi');
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
  await page.reload();
  await expect(page).toHaveURL(connection);
  await expect(page.getByRole('combobox', { name: 'Ngôn ngữ' })).toHaveValue('vi');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Đã kết nối');
  await expect(page).toHaveTitle('Kiểm tra kết nối · Lyreo');
  await checkLayout(page, 'vietnamese');

  const profile = await request.get('/api/v1/learner/profile', { maxRedirects: 0 });
  expect(profile.status()).toBe(401);
});

test('unknown deep links offer a working way home', async ({ page }, { project }) => {
  await page.goto('/missing/deep/link');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
  await expect(page).toHaveTitle('Page not found · Lyreo');
  await checkLayout(page, 'missing');
  const back = page.getByRole('link', { name: 'Back to home' });
  await expect(back).toHaveAttribute('href', '/');
  if (project.use.hasTouch) await back.tap();
  else await back.click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
});

test('a pending request shows progress and a keyboard check sends another request', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(health, async route => {
    await pending;
    await route.continue();
  }, { times: 1 });
  const title = page.getByRole('heading', { level: 1 });
  try {
    await page.goto(connection, { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(connection);
    await expect(title).toHaveText('Checking your connection…');
    await checkLayout(page, 'pending');
  } finally {
    release();
  }
  await expect(title).toHaveText('You’re connected');
  await page.getByRole('button', { name: 'Account menu' }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Check again' })).toBeFocused();
  const recheck = page.waitForResponse(health);
  await page.keyboard.press('Enter');
  expect((await recheck).status()).toBe(200);
  await expect(title).toHaveText('You’re connected');
});

test('a failed health request can be retried against live Core', async ({ page }, { project }) => {
  await page.route(health, route => route.abort('connectionrefused'), { times: 1 });
  await page.goto(connection);
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveText('Can’t reach Lyreo');
  await checkLayout(page, 'error');
  const retry = page.getByRole('button', { name: 'Try again' });
  const recovered = page.waitForResponse(health);
  if (project.use.hasTouch) await retry.tap();
  else await retry.click();
  expect((await recovered).status()).toBe(200);
  await expect(title).toHaveText('You’re connected');
});
