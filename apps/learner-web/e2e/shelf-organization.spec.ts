import { expect, test } from '@playwright/test';
import { button, isolatedAccounts, signIn } from './isolated';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
isolatedAccounts();

test('organize private and saved lessons together and retain playlist order across reload', async ({ page }) => {
  await page.goto('/lessons');
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  const saved = 'At the station';
  const personal = 'My train ride';
  const row = (name: string) => page.getByRole('listitem').filter({
    has: page.getByRole('link', { name, exact: true }),
  });
  const card = page.getByRole('article', { name: saved, exact: true });
  await card.getByRole('button', { name: 'Save lesson', exact: true }).click();
  await expect(card.getByRole('button', { name: 'Remove from saved' })).toBeEnabled();
  await page.getByRole('link', { name: 'My lessons', exact: true }).click();
  await expect(row(personal).getByRole('link', { name: 'Manage lesson' })).toHaveAttribute(
    'href', '/lessons/personal/81000000-0000-4000-8000-000000000027');

  const edit = (title: string) => row(title).getByRole('button', { name: 'Organize' }).click();
  const apply = async () => {
    await button(page, 'Save changes').click();
    await expect(button(page, 'Save changes')).toHaveCount(0);
  };
  for (const title of [personal, saved]) {
    await edit(title);
    await page.getByRole('textbox', { name: 'Playlists' }).fill('Daily');
    if (title === saved) {
      await page.getByRole('textbox', { name: 'Folder' }).fill('Travel');
      await page.getByRole('textbox', { name: 'Tags' }).fill('Train');
    }
    await apply();
  }
  const playlists = page.getByRole('combobox', { name: 'Playlists' });
  await playlists.selectOption('Daily');
  const up = row(saved).getByRole('button', { name: 'Move up' });
  await up.click();
  await expect(row(personal).getByRole('button', { name: 'Move up' })).toBeEnabled();
  await page.reload();
  await playlists.selectOption('Daily');
  await expect(up).toBeDisabled();
  await page.getByRole('combobox', { name: 'Tags' }).selectOption('Train');
  await expect(row(saved)).toBeVisible();
  await expect(row(personal)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await button(page, 'Clear filters').click();
  await edit(personal);
  await page.getByRole('textbox', { name: 'Playlists' }).clear();
  await apply();
  await row(saved).getByRole('button', { name: 'Remove from saved' }).click();
  await expect(row(saved)).toHaveCount(0);
});
