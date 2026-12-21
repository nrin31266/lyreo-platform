import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { button, isolatedAccounts, signIn } from './isolated';

test.use({ screenshot: 'off', video: 'off', trace: 'off' });
isolatedAccounts();

const prefs = '/api/v1/learner/preferences';
const entitlements = '/api/v1/entitlements';
const study = '/settings/study';
const select = (page: Page, name: string) => page.getByRole('combobox', { name, exact: true });
const signInReady = (page: Page) => signIn(page, process.env.LEARNER_QA_EMAIL!);

async function screenshot(page: Page, name: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const dir = process.env.LEARNER_QA_DIR;
  if (dir) await page.screenshot({ path: join(dir, test.info().project.name + '-' + name + '.png'), fullPage: true });
}

test('serial edits, lost response after commit, reload, session overrides and conflict recovery', async ({ page }) => {
  await page.goto(study);
  await signInReady(page);
  const accent = select(page, 'Pronunciation accent');
  const speed = select(page, 'Playback speed');
  await expect(accent).toBeVisible();
  await expect(page).toHaveTitle('Study preferences · Lyreo');
  await screenshot(page, 'study');
  const next = (await accent.inputValue()) === 'US' ? 'UK' : 'US';
  const targetSpeed = (await speed.inputValue()) === '1.25' ? '1.5' : '1.25';
  const writes: Array<{ preferredAccent: string; defaultPlaybackSpeed: number }> = [];
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  await page.route(prefs, async route => {
    if (route.request().method() !== 'PUT') return route.continue();
    writes.push(route.request().postDataJSON());
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    if (writes.length === 1) await wait;
    if (writes.length === 2) return route.abort('connectionreset');
    return route.fulfill({ response });
  });
  try {
    await accent.selectOption(next);
    await expect(page.getByRole('status')).toHaveText('Saving…');
    await speed.selectOption(targetSpeed);
    await expect.poll(() => writes.length).toBe(1);
  } finally { release(); }
  await expect(page.getByRole('status')).toHaveText('Not synced');
  expect(writes).toHaveLength(2);
  expect(writes[1]).toMatchObject({ preferredAccent: next, defaultPlaybackSpeed: Number(targetSpeed) });
  await expect(page.getByRole('alert')).toContainText('Reference');
  await button(page, 'Try again').press('Enter');
  await expect(page.getByRole('status')).toHaveText('Saved');
  expect(writes[2]).toEqual(writes[1]);
  await page.getByText('This session', { exact: true }).click();
  await speed.selectOption('2');
  await expect(button(page, 'Clear session changes')).toBeVisible();
  await page.getByRole('radio', { name: 'This session' }).press('ArrowLeft');
  await expect(speed).toHaveValue(targetSpeed);
  expect(writes).toHaveLength(3);
  const confirmed = page.waitForResponse(prefs);
  await page.reload();
  await expect(speed).toHaveValue(targetSpeed);
  expect((await (await confirmed).json()).preferredAccent).toBe(next);
  await expect(button(page, 'Clear session changes')).toHaveCount(0);
  await page.route(prefs, route => route.fulfill({ status: 409, json: { code: 'STALE_REVISION', currentRevision: 2 } }), { times: 1 });
  await speed.selectOption('2');
  await expect(page.getByRole('alert')).toContainText('changed elsewhere');
  await expect(speed).toBeDisabled();
  await button(page, 'Reload account defaults').click();
  await expect(speed).toHaveValue(targetSpeed);
  await expect(accent).toHaveValue(next);
  await select(page, 'Language').selectOption('vi');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tùy chọn học tập');
  await screenshot(page, 'study-vi');
});

test('live quotas, refresh, no private data after 403, cooldown and empty state', async ({ page }) => {
  await page.goto('/account/entitlements');
  const loaded = page.waitForResponse(entitlements);
  await signInReady(page);
  const response = await loaded;
  expect(response.status()).toBe(200);
  const data = await response.json();
  expect(data.entitlements).toContainEqual(expect.objectContaining({ featureKey: 'vocabulary.saved-cards' }));
  const cards = page.getByRole('heading', { name: 'Saved vocabulary' });
  await expect(cards).toBeVisible();
  await expect(page.getByText('Requires Plus').first()).toBeVisible();
  await expect(page.getByText(/chat tutor/i)).toHaveCount(0);
  await screenshot(page, 'quotas');
  await page.route(entitlements, route => route.fulfill({ status: 403, headers: { 'X-Correlation-Id': 'forbidden-check' },
    json: { code: 'ACCESS_DENIED', detail: 'sensitive detail' } }), { times: 1 });
  await button(page, 'Refresh').click();
  await expect(page.getByRole('alert')).toContainText('Reference forbidden-check');
  await expect(cards).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('sensitive detail');
  await page.route(entitlements, route => route.fulfill({ status: 429, headers: { 'Retry-After': '2' },
    json: { code: 'RATE_LIMITED' } }), { times: 1 });
  await button(page, 'Try again').click();
  await expect(page.getByRole('button', { name: /Try again/ })).toBeDisabled();
  await page.route(entitlements, route => route.fulfill({ json: { ...data, entitlements: [] } }), { times: 1 });
  await button(page, 'Try again').click();
  await expect(page.getByText('No features to show yet.')).toBeVisible();
  await button(page, 'Refresh').click();
  await expect(cards).toBeVisible();
  await select(page, 'Language').selectOption('vi');
  await screenshot(page, 'quotas-vi');
  await page.evaluate(() => { document.documentElement.style.zoom = '2'; });
  await screenshot(page, 'quotas-zoom');
});

test('logout during a write clears account data even when going Back', async ({ page }) => {
  await page.goto(study);
  await signInReady(page);
  const speed = select(page, 'Playback speed');
  await expect(speed).toBeVisible();
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  let committed!: () => void;
  const ready = new Promise<void>(resolve => { committed = resolve; });
  await page.route(prefs, async route => {
    if (route.request().method() !== 'PUT') return route.continue();
    const response = await route.fetch();
    expect(response.status()).toBe(200);
    committed();
    await wait;
    await route.fulfill({ response }).catch(() => {});
  });
  try {
    await speed.selectOption((await speed.inputValue()) === '2' ? '1.75' : '2');
    await ready;
    await button(page, 'Account menu').click();
    await page.getByRole('menuitem', { name: 'Plan & usage' }).click();
    await expect(page.getByRole('heading', { name: 'Saved vocabulary' })).toBeVisible();
    await button(page, 'Account menu').click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(button(page, 'Sign in')).toBeVisible();
  } finally { release(); }
  await signIn(page, process.env.LEARNER_QA_SECOND_EMAIL!);
  await expect(page.getByRole('heading', { name: 'Your study plan' })).toBeVisible();
  await button(page, 'Account menu').click();
  await page.getByRole('menuitem', { name: 'Study preferences' }).click();
  await expect(speed).toHaveValue('1');
  await page.goBack();
  await expect(speed).toHaveCount(0);
  await page.goForward();
  await expect(speed).toHaveValue('1');
});

test('offline edits can be recovered without overwriting the account on reconnect', async ({ page, context }) => {
  await page.goto(study);
  await signInReady(page);
  const toggle = page.getByRole('switch', { name: 'Thought groups' });
  await expect(toggle).toBeVisible();
  const before = await toggle.isChecked();
  await context.setOffline(true);
  try {
    if (test.info().project.use.hasTouch) await toggle.tap();
    else await toggle.press('Space');
    await expect(page.getByRole('status')).toHaveText('Not synced');
    await expect(page.getByRole('alert')).toContainText('offline');
  } finally { await context.setOffline(false); }
  await expect(toggle).toBeChecked({ checked: !before });
  const saved = page.waitForResponse(response => response.url().endsWith(prefs) && response.request().method() === 'PUT');
  await button(page, 'Try again').click();
  expect((await (await saved).json()).thoughtGroups).toBe(!before);
  await expect(page.getByRole('status')).toHaveText('Saved');
  await page.reload();
  await expect(toggle).toBeChecked({ checked: !before });
});
