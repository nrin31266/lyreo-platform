import { expect, test } from '@playwright/test';
import { signIn } from './isolated';

test.describe.configure({ mode: 'serial' });
test('starts and checks a real grammar study session', async ({ page }) => {
  await page.goto('/grammar');
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  await page.waitForURL(/\/grammar/);
  await expect(page.getByRole('heading', { name: 'Grammar practice' })).toBeVisible();
  const start = page.getByRole('button', { name: 'Start session' }).first();
  await expect(start).toBeEnabled();
  await start.click();
  await expect(page.getByRole('heading', { name: 'Grammar session' })).toBeVisible();
  const option = page.getByRole('button', { name: /^[A-D]\. / }).first();
  await option.click();
  await page.getByRole('button', { name: 'Check answer' }).first().click();
  await expect(page.getByText(/Correct|Incorrect/).first()).toBeVisible();
});
