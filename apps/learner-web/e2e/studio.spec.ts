import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { button, isolatedAccounts, signIn } from './isolated';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
isolatedAccounts();
const lesson = '/lessons/81000000-0000-4000-8000-000000000007';
const watch = lesson + '/activities/84000000-0000-4000-8000-000000000071';

async function inspect(page: Page, tag: string) {
  const dir = process.env.LEARNER_QA_DIR;
  if (dir) await page.screenshot({ path: join(dir, tag + '-' + test.info().project.name + '.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test('Listen, search and seek with Core audio across a silent gap', async ({ page }) => {
  await page.goto(lesson);
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  const audio = page.waitForResponse('/api/v1' + lesson + '/audio');
  await page.getByRole('link', { name: 'Open studio' }).press('Enter');
  await expect(page).toHaveURL(watch);
  expect([200, 206]).toContain((await audio).status());
  await page.locator('.play-speed select').first().selectOption('1');
  const slider = page.getByRole('slider', { name: 'Position' });
  await expect(slider).toHaveAttribute('max', '4000');
  const transcript = page.locator('.studio-transcript');
  const first = transcript.locator('li').first();
  const bank = first.locator('[lang=en]').getByRole('button', { name: 'bank', exact: true });
  await expect(bank).toBeVisible();
  await first.locator('summary').click();
  await expect(first.getByText(/By means next to here/)).toBeVisible();
  await bank.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Quick lookup' })).toBeVisible();
  const source = await page.locator('audio').getAttribute('src');
  await button(page, 'Pin beside page').click();
  const panel = page.getByRole('complementary', { name: 'Quick lookup' });
  const size = panel.getByRole('slider', { name: /Lookup (width|height)/ });
  await expect(size).toBeVisible();
  await size.press('ArrowRight');
  await expect(page.locator('audio')).toHaveAttribute('src', source!);
  await page.keyboard.press('Escape');
  await expect(bank).toBeFocused();
  const search = page.getByRole('searchbox', { name: 'Search transcript' });
  await search.fill('train');
  await expect(transcript.locator('li')).toHaveCount(1);
  await button(page, 'Pin 0:02').click();
  await search.fill('missing words');
  await expect(page.getByText('No matching sentences')).toBeVisible();
  await page.getByRole('navigation', { name: 'Pinned sentences' }).getByRole('button').click();
  await expect(page.locator('.studio-caption')).toContainText("Don't miss the train!");
  await button(page, 'Pause').click();
  await slider.press('Home');
  await expect(first).toHaveAttribute('aria-current', 'true');
  const settings = page.getByText('Listening and captions', { exact: true });
  await settings.click();
  await page.getByLabel('Play continuously').uncheck();
  await page.getByLabel('Pronunciation (IPA)').check();
  await page.getByLabel('Select a word').selectOption('seek');
  await expect(first).toContainText('bæŋk');
  await settings.click();
  await inspect(page, 'studio');
  await bank.click();
  await expect(slider).toHaveValue('1600');
  await expect(button(page, 'Play')).toBeVisible();
  await expect(page.locator('.studio-caption')).toHaveCount(0);
  await expect(transcript.locator('li[aria-current]')).toHaveCount(0);
  const listen = button(page, 'Listen without text');
  if (test.info().project.use.hasTouch) await listen.tap();
  else await listen.press('Enter');
  await expect(transcript).toHaveCount(0);
  await slider.press('Home');
  await expect(page.locator('.transcript-line')).toHaveCount(0);
  await expect(page.getByText('Transcript hidden while listening')).toBeVisible();
  await listen.click();
  await expect(bank).toBeVisible();
  await settings.click();
  await button(page, 'Reset studio').click();
  await expect(page.getByLabel('Play continuously')).toBeChecked();
  await expect(page.getByLabel('Pronunciation (IPA)')).not.toBeChecked();
  await page.locator('.language select').selectOption('vi');
  await page.evaluate(() => { document.documentElement.style.zoom = '2'; });
  await inspect(page, 'studio-vi-zoom');
});

test('Core completion survives a dropped response and a page reload', async ({ page }) => {
  const n = { desktop: 10, laptop: 13, tablet: 16, phone: 19 }[test.info().project.name]!;
  const path = lesson.slice(0, -2) + n + '/activities/84000000-0000-4000-8000-000000000' + n + '1';
  await page.goto(path);
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  const complete = button(page, 'Mark as watched');
  const done = page.getByText('Watch completed', { exact: true });
  await expect(complete.or(done)).toBeVisible();
  if (await complete.isVisible()) {
    const keys: string[] = [];
    const results: unknown[] = [];
    await page.route('**' + path + '/complete', async route => {
      keys.push(route.request().headers()['idempotency-key']);
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      results.push(await response.json());
      if (keys.length === 1) await route.abort();
      else await route.fulfill({ response });
    });
    await complete.dblclick();
    await button(page, 'Try again').click();
    await expect(done).toBeVisible();
    expect(keys[0]).toBeTruthy();
    expect(keys).toEqual([keys[0], keys[0]]);
    expect(results[0]).toMatchObject({ activityCompleted: true, status: 'COMPLETED' });
    expect(results[1]).toEqual(results[0]);
  }
  await page.reload();
  await expect(done).toBeVisible();
  await expect(complete).toHaveCount(0);
  await page.goto('/lessons/81000000-0000-4000-8000-000000000002/activities/84000000-0000-4000-8000-000000000021');
  await expect(page.getByText(/doesn’t have access/)).toBeVisible();
  await expect(page.locator('.studio-transcript,audio')).toHaveCount(0);
});
