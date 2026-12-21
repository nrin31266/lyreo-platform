import { expect, test } from '@playwright/test';
import { button, isolatedAccounts, signIn } from './isolated';

test.use({
  screenshot: 'off', trace: 'off', video: 'off',
  channel: 'chromium',
  launchOptions: { args: ['--use-fake-device-for-media-stream'] },
});
isolatedAccounts();

const activity = '/lessons/81000000-0000-4000-8000-000000000007/activities/84000000-0000-4000-8000-000000000073';

test('records, uploads with Core constraints and can cancel an assessment', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['microphone'], { origin: baseURL });
  await page.goto(activity);
  await signIn(page, process.env.LEARNER_QA_EMAIL!);

  await expect(page.getByText(/Maximum recording length|Thời lượng bản thu tối đa/)).toBeVisible();
  await button(page, 'Start recording').click();
  const stop = button(page, 'Stop recording');
  await expect(stop).toBeVisible();
  await page.waitForTimeout(750);
  await stop.click();
  await expect(page.getByText(/audio\/webm/)).toBeVisible();

  const upload = page.waitForResponse(response => response.url().includes('/shadowing/sentences/') && response.url().includes('/attempts') && response.request().method() === 'POST');
  await button(page, 'Submit recording').click();
  const accepted = await upload;
  expect(accepted.status()).toBe(202);
  await expect(page.getByText(/Attempt (QUEUED|RUNNING)/)).toBeVisible();

  const cancel = page.waitForResponse(response => response.url().includes('/shadowing-attempts/') && response.url().endsWith('/cancel') && response.request().method() === 'POST');
  await button(page, 'Cancel processing').click();
  const cancelled = await cancel;
  expect(cancelled.status()).toBe(202);
  await expect(page.getByText(/Attempt CANCELLED/)).toBeVisible();
});
