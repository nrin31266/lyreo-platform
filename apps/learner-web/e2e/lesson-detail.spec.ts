import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { button, isolatedAccounts, signIn } from './isolated';

test.use({ screenshot: 'off', video: 'off', trace: 'off' });
isolatedAccounts();

const station = '/lessons/81000000-0000-4000-8000-000000000003';
const locked = '/lessons/81000000-0000-4000-8000-000000000002';
const personal = '/lessons/81000000-0000-4000-8000-000000000027';
const sentence = '83000000-0000-4000-8000-000000000031';
const denied = 'Your account doesn’t have access to this feature.';

test('catalog preview restores focus and opens full lesson with paged, filtered history', async ({ page }) => {
  await page.goto('/lessons');
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  const preview = page.getByRole('article', { name: 'At the station' }).getByRole('button', { name: 'Preview' });
  const dialog = page.getByRole('dialog', { name: 'Lesson preview' });
  const detail = page.waitForResponse('/api/v1' + station);
  await preview.click();
  expect((await detail).status()).toBe(200);
  await expect(dialog.getByText('Listening practice: At the station')).toBeVisible();
  await expect(dialog.getByText('Score 95/100', { exact: true })).toBeVisible();
  const dir = process.env.LEARNER_QA_DIR;
  if (dir) await page.screenshot({ path: join(dir, test.info().project.name + '-preview.png') });
  await page.keyboard.press('Escape');
  await expect(preview).toBeFocused();
  await preview.press('Enter');
  await dialog.getByRole('link', { name: 'Open full lesson' }).click();
  await expect(page).toHaveURL(station);
  await expect(page.getByText('Sentences (2)')).toBeVisible();
  await expect(page.getByText('Score 95/100', { exact: true })).toBeVisible();
  if (dir) await page.screenshot({ path: join(dir, test.info().project.name + '-overview.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await button(page, 'Next page').click();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await expect(page.getByText('Score 70/100', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Filter by sentence' }).selectOption(sentence);
  await expect(page.getByText('Where is train?', { exact: true })).toHaveCount(4);
  await expect(page.getByText('Where is my train?', { exact: true })).toHaveCount(4);
  await expect(page.getByText('Score 95/100', { exact: true })).toBeVisible();
  await expect(page.getByText('Score 70/100', { exact: true })).toHaveCount(0);
});

test('replaying a sentence report after reload returns the same sentence', async ({ page }) => {
  await page.goto(station);
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  async function report() {
    const response = page.waitForResponse('/api/v1' + station + '/sentences/' + sentence + '/report');
    await button(page, 'Report sentence 1').click();
    const result = await response;
    expect(result.request().method()).toBe('POST');
    expect(result.status()).toBe(200);
    expect(await result.json()).toEqual({ id: sentence });
    await expect(button(page, 'Reported sentence 1')).toBeDisabled();
  }
  await report();
  await page.reload();
  await report();
});

for (const [path, status, message] of [
  [locked, 403, denied],
  [personal, 404, 'This item is no longer available.'],
] as const) {
  test('direct lesson access returns ' + status + ' without exposing content', async ({ page }) => {
    await page.goto(path);
    const detail = page.waitForResponse('/api/v1' + path);
    await signIn(page, process.env.LEARNER_QA_SECOND_EMAIL!);
    expect((await detail).status()).toBe(status);
    await expect(page.getByRole('alert')).toContainText(message);
    await expect(page.getByText(/City commute|My train ride|Practice history/)).toHaveCount(0);
  });
}

test('a late history denial removes previously visible answers', async ({ page }) => {
  await page.goto(station);
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  await expect(page.getByText('Score 95/100', { exact: true })).toBeVisible();
  // Reuse Core's locked fixture for this page only, leaving concurrent learners unaffected.
  await page.route('/api/v1' + station + '/attempts?*', async route => {
    const response = await route.fetch({ url: route.request().url().replace(station, locked) });
    expect(response.status()).toBe(403);
    await route.fulfill({ response });
  });
  await button(page, 'Next page').click();
  await expect(page.getByRole('alert')).toContainText(denied);
  await expect(page.getByText(/Where is|It leaves|Score 95/)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'View plan limits' })).toBeVisible();
  await expect(button(page, 'Report sentence 1')).toHaveCount(0);
});


test('quick activity selection scopes the preview and its history', async ({ page }) => {
  await page.goto('/lessons?q=station');
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  const article = page.getByRole('article', { name: 'At the station' });
  await article.getByRole('button', { name: 'Shadowing' }).press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Lesson preview' });
  await expect(dialog.getByRole('button', { name: 'Shadowing' })).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByText('No attempts for this selection.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Dictation' }).click();
  await expect(dialog.getByText('Score 95/100', { exact: true })).toBeVisible();
  await dialog.getByRole('link', { name: 'Open full lesson' }).click();
  await expect(page).toHaveURL(/activityId=84000000-0000-4000-8000-000000000032/);
  await button(page, 'Back to lessons').click();
  await expect(page).toHaveURL('/lessons?q=station');
  await expect(article).toBeVisible();
});
