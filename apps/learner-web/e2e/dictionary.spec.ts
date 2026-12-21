import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { button, isolatedAccounts, signIn } from './isolated';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
isolatedAccounts();
const root = '/dictionary';
const bank = '80000000-0000-4000-8000-000000000006';
const path = root + '?entryId=' + bank;
async function open(page: Page, url = root) {
  await page.goto(url);
  await signIn(page, process.env.LEARNER_QA_DICT_EMAIL!);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dictionary');
}
async function inspect(page: Page, name: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const dir = process.env.LEARNER_QA_DIR;
  await page.evaluate(() => window.scrollTo(0, 0));
  if (dir) await page.screenshot({ path: join(dir, test.info().project.name + '-' + name + '.png'), fullPage: true });
}

test('search by form and phrase, compare, switch modes, check source and reopen a sense', async ({ page }) => {
  await open(page);
  const term = page.getByRole('searchbox');
  const hit = page.getByRole('button', { name: /Matching form · banks/ });
  await term.fill('banks');
  await expect(hit).toBeVisible();
  await term.press('ArrowDown');
  await expect(hit).toBeFocused();
  await hit.press('Enter');
  await expect(page).toHaveURL(path);
  await expect(page.getByRole('heading', { name: 'bank', exact: true })).toBeFocused();
  await page.getByText('Etymology 1').click();
  await expect(page.getByText('From a word for a bench.')).toBeVisible();
  await page.getByText('Word forms (1)').click();
  await expect(page.getByText(/plural/)).toBeVisible();
  await page.getByText('Sources and licence').click();
  await expect(page.getByText('CC0')).toBeVisible();
  await button(page, 'Compare').first().press('Enter');
  await button(page, 'Compare').last().press('Enter');
  await expect(page.getByRole('heading', { name: 'Compare meanings' })).toBeVisible();
  await inspect(page, 'compare');
  await button(page, 'EN–VI').click();
  await expect(page.getByText('ngân hàng', { exact: true })).toBeVisible();
  await expect(page.getByText('The land beside a river.', { exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Open link to this meaning' }).last().click();
  await expect(page).toHaveURL(/senseId=.*0062&mode=en-vi$/);
  await page.reload();
  const selected = page.getByRole('article').filter({ hasText: 'bờ sông' });
  await expect(selected).toBeFocused();
  await term.fill('break the ice');
  const phrase = page.getByRole('button', { name: /break the ice Phrase/ });
  if (test.info().project.use.hasTouch) await phrase.tap();
  else await phrase.click();
  await expect(button(page, 'EN–VI')).toBeDisabled();
  await expect(page.getByText('No Vietnamese meaning is available for this entry.')).toBeVisible();
  await expect(page.getByText('To make a new group feel comfortable.', { exact: true })).toBeVisible();
  await term.clear();
  await expect(button(page, 'Clear history')).toBeVisible();
  await button(page, 'Clear history').click();
  await expect(button(page, 'Clear history')).toBeHidden();
  await page.goBack();
  await expect(selected).toBeVisible();
  await page.getByRole('combobox', { name: 'Language' }).selectOption('vi');
  await expect(page.getByRole('heading', { name: 'Từ điển' })).toBeVisible();
  await inspect(page, 'dictionary-vi');
  await page.evaluate(() => { document.documentElement.style.zoom = '2'; });
  await inspect(page, 'dictionary-zoom');
});

test('only released text opens a lookup, selection context, pin and return focus', async ({ page }) => {
  await open(page, path);
  const sentence = page.getByText('We sat on the river bank.', { exact: true });
  await sentence.evaluate(node => {
    const range = document.createRange();
    const start = node.textContent!.indexOf('bank');
    range.setStart(node.firstChild!, start);
    range.setEnd(node.firstChild!, start + 4);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
  });
  await button(page, 'Look up “bank”').click();
  const dialog = page.getByRole('dialog', { name: 'Quick lookup' });
  await expect(dialog.getByRole('searchbox')).toHaveValue('bank');
  await dialog.getByRole('button', { name: /Exact match · bank/ }).click();
  await expect(dialog.getByText('Example to save')).toBeVisible();
  await button(page, 'Pin beside page').click();
  const aside = page.getByRole('complementary', { name: 'Quick lookup' });
  await expect(aside.getByText('Example to save')).toBeVisible();
  await inspect(page, 'pinned');
  await aside.getByRole('searchbox').press('Escape');
  await expect(aside).toBeHidden();
  await expect(sentence).toBeFocused();
  await page.evaluate(() => window.getSelection()?.removeAllRanges());
  const trigger = button(page, 'Quick lookup');
  await trigger.press('Alt+Shift+d');
  await expect(dialog.getByRole('searchbox')).toBeFocused();
  await dialog.getByRole('searchbox').fill('break');
  await button(page, 'Pin beside page').click();
  await expect(aside.getByRole('searchbox')).toHaveValue('break');
  await button(page, 'Unpin').click();
  await expect(dialog.getByRole('searchbox')).toHaveValue('break');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await page.getByRole('searchbox').press('Alt+Shift+d');
  await expect(dialog).toBeHidden();
});

test('delayed results disappear on clear, handle empty, failure and invalid link', async ({ page }) => {
  await open(page, root + '?entryId=wrong');
  await expect(page.getByRole('alert')).toContainText('Check the dictionary link');
  const term = page.getByRole('searchbox');
  let resume!: () => void;
  const pending = new Promise<void>(resolve => { resume = resolve; });
  const search = '**/api/v1/lexicon/search?*';
  await page.route(search, async route => {
    const response = await route.fetch();
    await pending;
    await route.fulfill({ response });
  }, { times: 1 });
  const started = page.waitForRequest(search);
  await term.fill('banks');
  await started;
  await term.fill('banana');
  await term.clear();
  resume();
  await expect(page.getByText('Try a search')).toBeVisible();
  await page.route(search, route => route.fulfill({ status: 403 }), { times: 1 });
  await term.fill('no-word-here');
  await button(page, 'Try again').click();
  await expect(page.getByText(/No results for/)).toBeVisible();
  await expect(page.getByText(/Matching form/)).toHaveCount(0);
  await term.fill('a'.repeat(121));
  await expect(page.getByText('Enter up to 120 characters.')).toBeVisible();
});
