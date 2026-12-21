import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { button, isolatedAccounts, signIn } from './isolated';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
isolatedAccounts();

async function start(page: Page, path = '/lessons') {
  await page.goto(path);
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  await expect(page.getByRole('heading', { name: 'Lessons', exact: true, level: 1 })).toBeVisible();
}
const card = (page: Page, name: string) => page.getByRole('article', { name, exact: true });
const filter = (page: Page, name: string) => page.getByRole('combobox', { name, exact: true });
async function inspect(page: Page, label: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const dir = process.env.LEARNER_QA_DIR;
  if (dir) await page.screenshot({ path: join(dir, test.info().project.name + '-' + label + '.png') });
}

test('three pages, progress, locked lessons, view choice, Back focus and scroll', async ({ page }) => {
  await start(page);
  const next = button(page, 'Next page');
  await expect(card(page, 'Morning coffee')).toContainText('Completed');
  await expect(card(page, 'At the station')).toContainText('In progress');
  const locked = card(page, 'City commute');
  await expect(locked.getByRole('link', { name: 'Check plan' })).toHaveAttribute('href', '/account/entitlements');
  await expect(locked.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('article')).toHaveCount(12);
  await inspect(page, 'catalog');
  if (test.info().project.use.hasTouch) await next.tap();
  else await next.press('Enter');
  await expect(page.getByText('Page 2 of 3')).toBeVisible();
  await expect(card(page, 'An early flight')).toBeVisible();
  await button(page, 'List view').click();
  await expect(page).toHaveURL(/page=2&view=list/);
  const title = page.getByRole('link', { name: 'Weather forecast' });
  await title.scrollIntoViewIfNeeded();
  await title.focus();
  const top = await page.evaluate(() => window.scrollY);
  await title.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Weather forecast' })).toBeVisible();
  await page.goBack();
  await expect(title).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(top, 0);
  await expect(button(page, 'List view')).toHaveAttribute('aria-pressed', 'true');
  await next.click();
  await expect(card(page, 'A winter holiday')).toBeVisible();
  await expect(next).toBeDisabled();
  await button(page, 'Previous page').click();
  await expect(page.getByText('Page 2 of 3')).toBeVisible();
});

test('combine five filters, remember across reload and localize', async ({ page }) => {
  await start(page, '/lessons?page=2');
  const toggle = button(page, 'Filters');
  if (await toggle.isVisible()) await toggle.click();
  await filter(page, 'Level').selectOption('B1');
  await filter(page, 'Source').selectOption('YOUTUBE');
  await filter(page, 'Topic').selectOption('82000000-0000-4000-8000-000000000001');
  await filter(page, 'Channel').selectOption('qa-journeys');
  await filter(page, 'Activity').selectOption('SHADOWING');
  await expect(page.getByRole('article')).toHaveCount(4);
  await expect(card(page, 'At the station')).toBeVisible();
  expect(new URL(page.url()).searchParams.has('page')).toBe(false);
  await button(page, 'Save filters').click();
  await button(page, 'Reset filters').click();
  await expect(page.getByRole('article')).toHaveCount(12);
  await page.reload();
  await expect(page.getByRole('searchbox')).toBeVisible();
  if (await toggle.isVisible()) await toggle.click();
  await button(page, 'Apply saved filters').press('Enter');
  await expect(page.getByRole('article')).toHaveCount(4);
  await button(page, 'Remove saved filters').click();
  await filter(page, 'Language').selectOption('vi');
  await expect(card(page, 'At the station')).toContainText('Du lịch');
  await inspect(page, 'catalog-vi');
  await page.evaluate(() => { document.documentElement.style.zoom = '2'; });
  await inspect(page, 'catalog-zoom');
});

test('old results cannot replace a newer query, empty results, failed read and invalid page', async ({ page }) => {
  await start(page, '/lessons?page=999');
  await button(page, 'First page').click();
  await expect(card(page, 'Morning coffee')).toBeVisible();
  const search = page.getByRole('searchbox');
  let finish!: () => void;
  const delayed = new Promise<void>(resolve => { finish = resolve; });
  const train = '**/api/v1/lessons?q=train&*';
  await page.route(train, async route => {
    const response = await route.fetch();
    await delayed;
    await route.fulfill({ response });
  }, { times: 1 });
  const first = page.waitForRequest(train);
  await search.fill('train');
  await first;
  try {
    await search.fill('station');
    await expect(card(page, 'At the station')).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(1);
  } finally { finish(); }
  await expect(card(page, 'The last train')).toHaveCount(0);
  await page.route('**/api/v1/lessons?q=zzz&*', route => route.fulfill({ status: 403 }), { times: 1 });
  await search.fill('zzz');
  await button(page, 'Try again').click();
  await expect(page.getByText('No lessons match these filters.')).toBeVisible();
  await page.goto('/lessons?cefr=Z7');
  await expect(page.getByRole('alert')).toContainText('invalid');
  await button(page, 'Reset filters').press('Enter');
  await expect(card(page, 'Morning coffee')).toBeVisible();
  await page.goto('/lessons/not-a-uuid');
  await expect(page.getByRole('alert')).toContainText('Check the lesson link');
});
