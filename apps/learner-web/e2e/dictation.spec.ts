import { expect, test } from '@playwright/test';
import { button, isolatedAccounts, signIn } from './isolated';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
isolatedAccounts();
const lesson = '/lessons/81000000-0000-4000-8000-000000000007';
const activity = lesson + '/activities/84000000-0000-4000-8000-000000000072';

test('keeps answers masked, checks with a stable server check and reveals only after Core response', async ({ page }) => {
  await page.goto(activity);
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  const answer = page.getByLabel('Your answer', { exact: true });
  await expect(answer).toBeVisible();
  await expect(answer).not.toHaveValue('Meet me by the bank.');
  await expect(page.getByLabel('Word pool')).toBeVisible();
  await answer.fill('Meet me by the bank.');
  const response = page.waitForResponse('**/dictation/check-progress');
  await button(page, 'Check answer').click();
  const result = await response;
  expect(result.status()).toBe(200);
  await expect(page.getByText(/Correct|Keep listening/)).toBeVisible();
  await page.reload();
  await expect(answer).toHaveValue('Meet me by the bank.');
  await page.goto(activity.replace('000000000072', '000000000071'));
  await expect(page.getByText('Meet me by the bank.').first()).toBeVisible();
  await expect(page.getByLabel('Your answer', { exact: true })).toHaveCount(0);
});
