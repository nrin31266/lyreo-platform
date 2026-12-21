import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { button, isolatedAccounts, signIn } from './isolated';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
isolatedAccounts();

test('WEB-28 submits a lesson rating, reopens the ticket and updates the rating', async ({ page }) => {
  const message = 'Feedback QA ' + randomUUID();
  await page.goto('/lessons/81000000-0000-4000-8000-000000000007');
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  await page.getByRole('link', { name: 'Rate or report this lesson' }).click();
  await page.getByRole('combobox', { name: 'Stars' }).selectOption('4');
  await page.getByRole('combobox', { name: 'Difficulty' }).selectOption('RIGHT');
  await page.getByRole('textbox', { name: 'Message' }).fill(message);
  await button(page, 'Send feedback').click();
  const card = page.getByRole('article').filter({ hasText: message });
  await card.getByRole('link', { name: 'Open ticket' }).click();
  await expect(page).toHaveURL(/\/feedback\/[a-f0-9-]+$/);
  await button(page, 'Edit feedback').click();
  await page.getByRole('combobox', { name: 'Stars' }).selectOption('5');
  await button(page, 'Save changes').click();
  await expect(card).toContainText('5 ★');
  await page.reload();
  await expect(card).toContainText('5 ★');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
