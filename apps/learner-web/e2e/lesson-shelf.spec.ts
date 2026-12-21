import { expect, test } from '@playwright/test';
import { isolatedAccounts, signIn } from './isolated';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
isolatedAccounts();

test('save a catalog lesson, filter the reloaded shelf and remove the saved copy', async ({ page }) => {
  await page.goto('/lessons');
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  const title = 'At the station';
  const card = page.getByRole('article', { name: title, exact: true });
  const remove = { name: 'Remove from saved', exact: true };
  await card.getByRole('button', { name: 'Save lesson', exact: true }).click();
  await expect(card.getByRole('button', remove)).toBeEnabled();

  await page.getByRole('link', { name: 'My lessons', exact: true }).click();
  await expect(page).toHaveURL('/lessons?tab=mine');
  await page.reload();
  const lesson = page.getByRole('link', { name: title, exact: true });
  await expect(lesson).toHaveAttribute('href', '/lessons/81000000-0000-4000-8000-000000000003');
  const progress = page.getByRole('combobox', { name: 'Progress', exact: true });
  await progress.selectOption('COMPLETED');
  await expect(lesson).toHaveCount(0);
  await progress.selectOption('IN_PROGRESS');
  await expect(lesson).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.getByRole('listitem').filter({ has: lesson }).getByRole('button', remove).click();
  const empty = page.getByText('Save a lesson from the catalog to find it here.');
  await expect(empty).toBeVisible();
  await page.reload();
  await expect(empty).toBeVisible();
  await expect(lesson).toHaveCount(0);
});
