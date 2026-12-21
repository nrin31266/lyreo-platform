import { expect, test } from '@playwright/test';
import { button, isolatedAccounts, signIn } from './isolated';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
isolatedAccounts();

test('buys a trial in the disposable catalog and restores the receipt, room and timer', async ({ page }, info) => {
  test.skip(process.env.LEARNER_SHOP_QA !== 'isolated', 'Requires a seeded QA wallet and draft offers enabled in QA');
  await page.goto('/shop');
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  const item = page.getByRole('article').filter({ hasText: 'Ocean pass' });
  await expect(item).toBeVisible();
  const star = item.getByRole('button', { name: 'Favorite Ocean pass' });
  const before = await star.getAttribute('aria-pressed');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', String(before !== 'true'));
  await page.reload();
  await expect(star).toHaveAttribute('aria-pressed', String(before !== 'true'));
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', await page.evaluate(() => innerWidth));
  await page.screenshot({ path: info.outputPath('shop.png'), fullPage: true });
  await item.getByRole('button', { name: 'Preview and buy' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Remaining balance');
  const result = page.waitForResponse(r => r.url().includes('/purchase?'));
  await button(page, 'Confirm purchase').click();
  const receipt = await (await result).json();
  await expect(dialog).toContainText('Purchase complete');
  await expect(dialog).toContainText(receipt.id);
  await button(page, 'Return to shop').click();
  await page.reload();
  await expect(page.locator('details').filter({ hasText: receipt.id })).toHaveCount(1);
  await page.getByRole('link', { name: 'Equip or activate' }).first().click();
  const trial = page.getByRole('button', { name: /Use a one-hour Ocean trial/ });
  await expect(trial).toBeVisible();
  if (await trial.isEnabled()) {
    page.once('dialog', d => d.accept());
    await trial.click();
    await expect(page.locator('html')).toHaveAttribute('data-cosmetic', 'ocean');
    await page.reload();
    await expect(page.getByText('Trial history')).toBeVisible();
  }
  const plant = page.getByRole('combobox', { name: 'Plant' });
  const next = await plant.inputValue() === 'RIGHT' ? 'LEFT' : 'RIGHT';
  await plant.selectOption(next);
  await button(page, 'Save layout').click();
  await expect(button(page, 'Save layout')).toBeDisabled();
  await button(page, 'Reset').click();
  await expect(page.getByRole('button', { name: /Start|Continue/ })).toBeEnabled();
  await page.getByRole('button', { name: /Start|Continue/ }).click();
  await expect(button(page, 'Pause')).toBeEnabled();
  await page.reload();
  await expect(plant).toHaveValue(next);
  await button(page, 'Pause').click();
  await expect(page.getByRole('button', { name: /Start|Continue/ })).toBeEnabled();
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', await page.evaluate(() => innerWidth));
  await page.screenshot({ path: info.outputPath('room.png'), fullPage: true });
});
