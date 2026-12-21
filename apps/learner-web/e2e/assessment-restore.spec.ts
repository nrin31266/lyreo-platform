import { expect, test } from '@playwright/test';
import { button, isolatedAccounts, issuer, signIn } from './isolated';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
isolatedAccounts();

for (const domain of ['grammar', 'toeic'] as const) {
  test('WEB-30 ' + domain + ' restores in an independent context and rejects a late save', async ({ page, browser, baseURL }) => {
    await page.goto('/' + domain);
    await signIn(page, process.env.LEARNER_QA_EMAIL!);
    if (domain === 'grammar') await page.getByRole('combobox', { name: 'Mode' }).selectOption('PRACTICE');
    await button(page, domain === 'grammar' ? 'Start session' : 'Start test').first().click();
    await expect(page).toHaveURL(/\?session=[a-f0-9-]+/);
    const questions = page.getByRole('article');
    await questions.first().getByRole('button').first().click();
    await expect(page.getByText(/^Saved at /)).toBeVisible();
    const second = await browser.newContext({ baseURL, locale: 'en-US' });
    try {
      const origin = new URL(baseURL!).origin;
      await second.route('**/*', route => [origin, issuer].includes(new URL(route.request().url()).origin)
        ? route.continue() : route.abort());
      const other = await second.newPage();
      await other.goto(page.url());
      await signIn(other, process.env.LEARNER_QA_EMAIL!);
      const restored = other.getByRole('article');
      const first = restored.first().getByRole('button').first();
      await expect(first).toHaveAttribute('aria-pressed', 'true');
      if (await restored.count() > 1) {
        await restored.nth(1).getByRole('button').first().click();
        await expect(other.getByText(/^Saved at /)).toBeVisible();
        await other.reload();
        await expect(first).toHaveAttribute('aria-pressed', 'true');
        await expect(restored.nth(1).getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
      }
      await button(other, domain === 'grammar' ? 'Submit session' : 'Submit test').click();
      await expect(other.getByText('SUBMITTED', { exact: true })).toBeVisible();
      const late = page.waitForResponse(response => response.request().method() === 'PUT' && response.url().endsWith('/answers'));
      await questions.first().getByRole('button').nth(1).click();
      expect((await late).status()).toBe(409);
      await expect(page.getByText(/This session changed or closed/)).toBeVisible();
      page.once('dialog', dialog => dialog.accept());
      await button(page, 'Reload session').click();
      await expect(page.getByText('SUBMITTED', { exact: true })).toBeVisible();
      await expect(questions.first().getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
      await expect(questions.first().getByRole('button').first()).toBeDisabled();
    } finally {
      await second.close();
    }
  });
}
