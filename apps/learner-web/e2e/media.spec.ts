import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { button, isolatedAccounts, signIn } from './isolated';

test.use({
  screenshot: 'off', trace: 'off', video: 'off',
  channel: 'chromium', // Full headless Chromium provides WebRTC capture. Headless Shell does not.
  launchOptions: { args: ['--use-fake-device-for-media-stream'] },
});
isolatedAccounts();
const path = '/settings/audio';
const id = '80000000-0000-4000-8000-000000000005';
const endpoint = '/api/v1/lessons/' + id + '/audio';
const qa = process.env.LEARNER_QA_DIR;

async function open(page: Page, url = path) {
  await page.goto(url);
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  await expect(page).toHaveTitle('Sound check · Lyreo');
}
async function inspect(page: Page, suffix: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (qa) await page.screenshot({ path: join(qa, test.info().project.name + '-' + suffix + '.png'), fullPage: true });
}

test('offset, loop, keyboard, real browser capture with synthetic input and playback', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['microphone'], { origin: baseURL });
  await open(page);
  const seek = page.getByRole('slider', { name: 'Position' });
  const audio = page.locator('audio:not([hidden])');
  const time = () => audio.evaluate(el => (el as HTMLAudioElement).currentTime);
  await expect(seek).toHaveAttribute('max', '9000');
  await expect.poll(time).toBeCloseTo(1.2);
  await page.getByRole('combobox', { name: 'Speed' }).selectOption('1.5');
  await seek.press('ArrowRight');
  await expect.poll(time).toBeCloseTo(1.3);
  await button(page, 'Set A').press('Enter');
  for (let i = 0; i < 6; i++) await seek.press('ArrowRight');
  await button(page, 'Set B').press('Enter');
  await expect(page.getByText('Repeat from 0:00.1 to 0:00.7')).toBeVisible();
  await inspect(page, 'loop');
  await seek.press('Space');
  await expect(button(page, 'Pause')).toBeVisible();
  expect(await audio.evaluate(el => (el as HTMLAudioElement).playbackRate)).toBe(1.5);
  await expect.poll(time, { intervals: [40] }).toBeGreaterThan(1.6);
  await expect.poll(time, { intervals: [40] }).toBeLessThan(1.6);
  await seek.press('Space');
  await button(page, 'Clear loop').press('Enter');
  const input = page.getByRole('combobox', { name: 'Input device' });
  await expect.poll(() => input.locator('option').count()).toBeGreaterThan(1);
  await input.selectOption({ index: 1 });
  await button(page, 'Play').press('Enter');
  await button(page, 'Start recording').press('Enter');
  const stop = button(page, 'Stop recording');
  await expect(stop).toBeFocused();
  await expect(audio).toHaveJSProperty('paused', true);
  await expect(page.getByText('2 of 10 seconds')).toBeVisible();
  await stop.press('Enter');
  const play = button(page, 'Play recording');
  await expect(play).toBeFocused();
  await expect(page.getByText(/audio\/webm/)).toBeVisible();
  if (qa && test.info().project.name === 'desktop') {
    const bytes = await page.locator('audio[hidden]').evaluate(async el =>
      Array.from(new Uint8Array(await (await fetch((el as HTMLAudioElement).src)).arrayBuffer())));
    await mkdir(qa, { recursive: true });
    await writeFile(join(qa, 'mic.webm'), Buffer.from(bytes), { flag: 'wx', mode: 0o600 });
  }
  if (test.info().project.use.hasTouch) await play.tap();
  else await play.press('Enter');
  await expect.poll(() => page.locator('audio[hidden]').evaluate(el => (el as HTMLAudioElement).currentTime)).toBeGreaterThan(0);
  await button(page, 'Play').press('Enter');
  await expect(play).toBeVisible();
  await button(page, 'Delete recording').press('Enter');
  await expect(page.locator('audio[hidden]')).not.toHaveAttribute('src');
  await page.getByRole('combobox', { name: 'Language' }).selectOption('vi');
  await expect(page.getByRole('heading', { name: 'Kiểm tra âm thanh' })).toBeVisible();
  await inspect(page, 'vi');
  await page.evaluate(() => { document.documentElement.style.zoom = '2'; });
  await inspect(page, 'zoom');
});

test('Core Range, access recovery, switching sources, embed failure and manual fallback', async ({ page }) => {
  await page.route(endpoint, route => route.fulfill({ status: 403 }), { times: 1 });
  await open(page, path + '?lessonId=' + id);
  await expect(page.getByRole('alert')).toContainText('access');
  const loading = page.waitForResponse(r => r.url().endsWith(endpoint) && r.status() === 206);
  await button(page, 'Try again').click();
  const response = await loading;
  expect(response.request().headers().range).toBe('bytes=0-');
  expect(response.headers()['cache-control']).toContain('no-store');
  const slider = page.getByRole('slider');
  await expect(slider).toHaveAttribute('max', '4000');
  const audio = page.locator('audio:not([hidden])');
  await expect(audio).toHaveJSProperty('currentTime', 0);
  await audio.evaluate(el => {
    const node = el as HTMLAudioElement;
    const play = node.play.bind(node);
    node.play = () => {
      node.play = play;
      return Promise.reject(new DOMException('', 'NotAllowedError'));
    };
  });
  await slider.press('Space');
  await expect(page.getByRole('alert')).toContainText('Press Play');
  await button(page, 'Play').press('Enter');
  await expect.poll(() => audio.evaluate(el => (el as HTMLAudioElement).currentTime)).toBeGreaterThan(0);
  await button(page, 'Audio sample').click();
  await expect(slider).toHaveAttribute('max', '9000');
  await button(page, 'YouTube clip').click();
  await expect(page.getByRole('alert')).toContainText('YouTube');
  await expect(audio).toHaveCount(0);
  await page.reload();
  await expect(slider).toHaveAttribute('max', '4000');
});

test('permission denial, recovery, disconnected track and hidden page', async ({ page, context, baseURL }) => {
  await context.grantPermissions([], { origin: baseURL });
  await open(page);
  const start = button(page, 'Start recording');
  await start.click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Microphone access is off');
  await context.grantPermissions(['microphone'], { origin: baseURL });
  await page.evaluate(() => {
    const media = navigator.mediaDevices;
    const original = media.getUserMedia.bind(media);
    media.getUserMedia = async constraints => {
      const stream = await original(constraints);
      document.addEventListener('unplug', () => stream.getAudioTracks()[0].dispatchEvent(new Event('ended')), { once: true });
      return stream;
    };
  });
  await start.click();
  const stop = button(page, 'Stop recording');
  await expect(stop).toBeVisible();
  await page.evaluate(() => { document.dispatchEvent(new Event('unplug')); });
  await expect(alert).toContainText('disconnected');
  await start.click();
  await expect(stop).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(alert).toContainText('cleared');
  await expect(page.locator('audio[hidden]')).not.toHaveAttribute('src');
  await page.reload();
  await start.click();
  await expect(stop).toBeVisible();
  await context.clearPermissions();
  await context.grantPermissions([], { origin: baseURL });
  await expect(alert).toContainText(/access is off|disconnected/);
  await expect(start).toBeVisible();
});
