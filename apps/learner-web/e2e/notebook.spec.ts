import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { button, isolatedAccounts, signIn } from './isolated';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
isolatedAccounts();

test('WEB-22 saves a private journal, searches after reload and restores an older version', async ({ page }) => {
  await page.goto('/notebook');
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  await expect(page.getByRole('heading', { name: 'Notebook', level: 1 })).toBeVisible();
  const title = 'Journal ' + randomUUID();
  const body = page.getByRole('textbox', { name: 'Your own text', exact: true });
  const saved = page.getByText('Saved', { exact: true });
  const original = '<img alt="Unsafe markup" src="invalid"> Morning coffee.';
  await page.getByRole('combobox', { name: 'Practice' }).selectOption('JOURNAL');
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill(title);
  await page.getByRole('textbox', { name: 'Folder', exact: true }).fill('Travel');
  await body.fill(original);
  await expect(saved).toBeVisible();
  await expect(page.getByRole('img', { name: 'Unsafe markup' })).toHaveCount(0);
  await page.reload();
  await page.getByRole('searchbox', { name: 'Search notes, folders and tags' }).fill(title);
  await page.getByRole('button', { name: new RegExp(title) }).click();
  await expect(body).toHaveValue(original);
  await body.fill('Afternoon tea.');
  await button(page, 'Save').click();
  await expect(saved).toBeVisible();
  await page.locator('summary').filter({ hasText: 'Versions' }).click();
  await page.getByRole('button', { name: /^#1 ·/ }).click();
  await button(page, 'Restore as new version').click();
  await expect(page.locator('summary').filter({ hasText: 'Versions' })).toContainText('3');
  await expect(body).toHaveValue(original);
  await page.reload();
  await page.getByRole('button', { name: new RegExp(title) }).click();
  await expect(body).toHaveValue(original);
});
