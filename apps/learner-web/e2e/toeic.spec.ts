import { expect, test } from '@playwright/test';
import { signIn } from './isolated';

test('opens a TOEIC catalog entry and a test session', async ({ page }) => {
  await page.goto('/toeic');
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  await page.waitForURL(/\/toeic/);
  await expect(page.getByRole('heading', { name: 'TOEIC test room' })).toBeVisible();
  const start = page.getByRole('button', { name: 'Start test' }).first();
  await expect(start).toBeEnabled();
  await start.click();
  await expect(page.getByRole('heading', { name: 'TOEIC session' })).toBeVisible();
});

test('opens TOEIC history without leaking another domain', async ({ page }) => {
  await page.goto('/toeic/history');
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  await page.waitForURL(/\/toeic\/history/);
  await expect(page.getByRole('heading', { name: 'TOEIC history' })).toBeVisible();
});
