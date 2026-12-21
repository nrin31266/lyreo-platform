import { expect, test } from '@playwright/test';
import { button, isolatedAccounts, signIn } from './isolated';

test.use({ screenshot: 'off', video: 'off', trace: 'off' });
isolatedAccounts();

const entry = '80000000-0000-4000-8000-000000000006';
const dictionary = '/dictionary?entryId=' + entry;
const pronunciations = '/api/v1/lexicon/' + entry + '/pronunciations/';
const us = pronunciations + '80000000-0000-4000-8000-000000000063';
const playback = us + '/playback';
const audio = us + '/audio';

test('the UK reading stays silent and the US recording plays only on request through Core', async ({ page, request }) => {
  for (const path of [playback, audio]) {
    const anonymous = await request.get(path, { maxRedirects: 0 });
    expect(anonymous.status()).toBe(401);
  }

  const paths: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith(pronunciations)) paths.push(path);
  });
  await page.goto(dictionary);
  await signIn(page, process.env.LEARNER_QA_DICT_EMAIL!);
  await expect(page.getByRole('heading', { name: 'Pronunciation', exact: true })).toBeVisible();
  await expect(page.getByText('/bæŋk/', { exact: true })).toBeVisible();
  await expect(page.getByText('/baŋk/', { exact: true })).toBeVisible();
  await expect(page.getByText('UK · Recording unavailable', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Play recording .*UK/ })).toHaveCount(0);
  const play = button(page, 'Play recording 1 · US · bank');
  const pause = button(page, 'Pause recording 1 · US · bank');
  await expect(play).toBeEnabled();
  expect(paths).toEqual([]);

  const prepared = page.waitForResponse(playback);
  const streamed = page.waitForResponse(audio);
  if (test.info().project.use.hasTouch) await play.tap();
  else await play.press('Enter');
  const descriptor = await prepared;
  expect(descriptor.status()).toBe(200);
  expect(await descriptor.json()).toMatchObject({
    audioEndpoint: audio, audioVersion: '80000000-0000-4000-8000-000000000065', attribution: null,
  });
  const response = await streamed;
  for (const result of [descriptor, response]) {
    expect((await result.request().headerValue('authorization'))?.startsWith('Bearer ')).toBe(true);
    expect(result.headers()['cache-control']).toContain('no-store');
  }
  expect(response.status()).toBe(206);
  expect(await response.request().headerValue('range')).toBe('bytes=0-');
  expect(response.headers()['content-type']).toContain('audio/wav');
  expect(response.headers()['content-range']).toMatch(/^bytes 0-\d+\/\d+$/);
  await expect(pause).toBeVisible();
  await pause.click();
  await expect(play).toBeVisible();
  await play.click();
  await expect(pause).toBeVisible();
  await pause.click();
  expect(paths).toEqual([playback, audio]);
});
