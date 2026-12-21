import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const display = '/settings/display';
const shortcuts = '/help/shortcuts';

async function snapshot(page: Page, state: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const directory = process.env.LEARNER_QA_DIR;
  if (directory) {
    await page.screenshot({
      path: join(directory, `${test.info().project.name}-${state}.png`),
      fullPage: true,
    });
  }
}

test('appearance follows the system until a choice is saved', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(display);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Appearance');
  const root = page.locator('html');
  const system = page.getByRole('radio', { name: 'System', exact: true });
  const light = page.getByRole('radio', { name: 'Light', exact: true });
  const dark = page.getByRole('radio', { name: 'Dark', exact: true });
  await expect(system).toBeChecked();
  await expect(root).toHaveCSS('color-scheme', 'light');
  await snapshot(page, 'appearance-light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(root).toHaveCSS('color-scheme', 'dark');
  await light.click();
  await expect(root).toHaveCSS('color-scheme', 'light');
  await page.reload();
  await expect(light).toBeChecked();
  await expect(root).toHaveCSS('color-scheme', 'light');
  await dark.click();
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(root).toHaveCSS('color-scheme', 'dark');
  await page.reload();
  await expect(dark).toBeChecked();
  await expect(root).toHaveCSS('color-scheme', 'dark');
  await snapshot(page, 'appearance-dark');
  await system.click();
  await expect(root).toHaveCSS('color-scheme', 'light');
  await page.reload();
  await expect(system).toBeChecked();
});

test('command search returns focus on Escape and opens the selected destination on Enter', async ({ page }) => {
  await page.goto('/help/connection');
  const account = page.getByRole('button', { name: 'Account menu' });
  await account.focus();
  const dialog = page.getByRole('dialog');
  const command = dialog.getByRole('combobox');
  await page.keyboard.press('Control+k');
  await expect(command).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(account).toBeFocused();
  await page.keyboard.press('Meta+k');
  await expect(command).toBeFocused();
  await command.fill('keyboard');
  await expect(dialog.getByText('Keyboard shortcuts', { exact: true })).toBeVisible();
  await snapshot(page, 'commands');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(shortcuts);
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Keyboard shortcuts');
  await snapshot(page, 'shortcuts');
});

test('global commands leave composition and search input alone', async ({ page }) => {
  await page.goto(display);
  const account = page.getByRole('button', { name: 'Account menu' });
  await account.focus();
  await account.dispatchEvent('keydown', { key: 'k', ctrlKey: true, isComposing: true });
  await account.dispatchEvent('keydown', { key: '?', isComposing: true });
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page).toHaveURL(display);
  await page.keyboard.press('?');
  await expect(page).toHaveURL(shortcuts);
  const input = page.getByRole('searchbox');
  await input.fill('phát âm');
  await page.keyboard.press('Control+k');
  await page.keyboard.press('Meta+k');
  await input.dispatchEvent('keydown', { key: 'F', altKey: true, shiftKey: true });
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(account).toBeVisible();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('phát âm?');
});

test('navigation adapts to the viewport and focus mode hides account controls', async ({ page }, { project }) => {
  await page.goto(display);
  const account = page.getByRole('button', { name: 'Account menu' });
  await expect(account).toBeVisible();
  if (project.use.hasTouch) {
    const open = page.getByRole('button', { name: 'Open navigation' });
    await open.tap();
    const drawer = page.getByRole('dialog');
    await expect(drawer.getByRole('link', { name: 'Appearance' })).toBeVisible();
    await snapshot(page, 'drawer');
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(open).toBeFocused();
  } else {
    const collapse = page.getByRole('button', { name: 'Collapse sidebar' });
    await collapse.click();
    await page.getByRole('button', { name: 'Expand sidebar' }).click();
    await expect(collapse).toBeVisible();
  }
  await page.keyboard.press('Alt+Shift+f');
  await expect(account).toBeHidden();
  const exit = page.getByRole('button', { name: 'Exit focus mode' });
  await expect(exit).toBeVisible();
  await snapshot(page, 'focus');
  await exit.click();
  await expect(account).toBeVisible();
});

test('Back restores pane width, the activating link and scroll position', async ({ page }) => {
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: viewport.width, height: 480 });
  await page.goto(display);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Appearance');
  const separator = page.locator('[role="separator"][aria-valuenow]');
  let resized: string | null = null;
  if (viewport.width >= 960) {
    await expect(separator).toBeVisible();
    await separator.press('Home');
    await expect(separator).toHaveAttribute('aria-valuenow', '30');
    await separator.press('ArrowRight');
    await expect(separator).toHaveAttribute('aria-valuenow', '35');
    await separator.scrollIntoViewIfNeeded();
    const box = (await separator.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = (Math.max(0, box.y) + Math.min(480, box.y + box.height)) / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 90, y, { steps: 8 });
    await page.mouse.up();
    resized = await separator.getAttribute('aria-valuenow');
    expect(Number(resized)).toBeGreaterThan(35);
  } else if (viewport.width < 720) {
    await expect(separator).toBeHidden();
  }

  const link = page.locator('[data-focus-key="display-shortcuts"]');
  await link.focus();
  await link.scrollIntoViewIfNeeded();
  const scroll = await page.evaluate(() => window.scrollY);
  expect(scroll).toBeGreaterThan(0);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(shortcuts);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.goBack();
  await expect(page).toHaveURL(display);
  await expect(link).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scroll);
  if (resized) await expect(separator).toHaveAttribute('aria-valuenow', resized);
});

test('Vietnamese display controls, confirmation, search and recovery at narrow widths', async ({ page }, { project }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  if (project.name === 'phone') await page.setViewportSize({ width: 360, height: 740 });
  if (project.name === 'laptop') await page.setViewportSize({ width: 640, height: 360 });
  await page.goto(display);
  await page.getByRole('combobox', { name: 'Language' }).selectOption('vi');
  await page.getByRole('button', { name: 'Tăng cỡ chữ' }).click();
  await page.getByRole('switch').click();
  await page.reload();
  await expect(page.getByRole('switch')).toBeChecked();
  await expect(page.getByText('110%')).toBeVisible();
  await expect(page.getByText('/ˈkjʊəriəs/')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await snapshot(page, 'vi');
  const reset = page.getByRole('button', { name: 'Đặt lại giao diện' });
  await reset.click();
  await page.keyboard.press('Escape');
  await expect(reset).toBeFocused();
  await expect(page.getByRole('switch')).toBeChecked();
  await reset.click();
  await page.getByRole('button', { name: 'Đặt lại', exact: true }).click();
  await expect(page.getByRole('switch')).not.toBeChecked();
  await expect(page.getByText('100%')).toBeVisible();
  await page.getByRole('button', { name: 'Menu tài khoản' }).click();
  await page.getByRole('menuitem', { name: 'Phím tắt' }).click();
  await expect(page).toHaveTitle('Phím tắt · Lyreo');
  await page.getByRole('searchbox').fill('xxxnomatch');
  await expect(page.locator('[data-slot=empty]')).toBeVisible();
  await page.locator('[data-slot=empty] button').click();
  await expect(page.getByRole('searchbox')).toBeFocused();
  await expect(page.getByRole('searchbox')).toHaveValue('');
  await snapshot(page, 'vi-shortcuts');
  await page.goBack();
  await expect(page).toHaveURL(display);
  await page.goForward();
  await expect(page).toHaveURL(shortcuts);
  expect(errors).toEqual([]);
});

test('reading at double scale keeps navigation and content within reach', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(display);
  await page.getByRole('combobox', { name: 'Language' }).selectOption('vi');
  await page.addStyleTag({ content: 'html { zoom: 2; }' });
  const menu = page.getByRole('button', { name: 'Mở điều hướng' });
  await expect(menu).toBeVisible();
  await snapshot(page, 'double');
  await menu.click();
  await page.getByRole('dialog').getByRole('link', { name: 'Phím tắt' }).click();
  await expect(page.getByRole('searchbox')).toBeVisible();
  await snapshot(page, 'double-shortcuts');
});

test('a failed lazy page shows a safe fallback and reload recovers', async ({ page }) => {
  const chunk = /\/assets\/shortcuts-[^/]+\.js$/;
  await page.route(chunk, route => route.abort());
  await page.goto(shortcuts);
  await expect(page.getByRole('alert')).toContainText('Something went wrong');
  await page.unroute(chunk);
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Keyboard shortcuts');
});
