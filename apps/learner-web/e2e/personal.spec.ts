import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { button, isolatedAccounts, signIn } from './isolated';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
isolatedAccounts();

const mine = '/api/v1/lessons/mine';
const create = '/lessons/create';
const fixture = 'QAcreate008';

async function check(page: Page, video: string) {
  await page.getByLabel('YouTube link', { exact: true }).fill('youtu.be/' + video + '?si=tracking');
  const result = page.waitForResponse(mine + '/inspect');
  await button(page, 'Check video').press('Enter');
  const response = await result;
  expect(response.request().postDataJSON()).toEqual({ link: 'https://youtu.be/' + video });
  expect(response.status()).toBe(200);
}

async function inspectLayout(page: Page, tag: string) {
  const dir = process.env.LEARNER_QA_DIR;
  if (dir) await page.screenshot({ path: join(dir, tag + '-' + test.info().project.name + '.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test('rejects invalid sources, compares accessible segments, and opens the private lesson after reload', async ({ page }) => {
  await page.goto('/lessons?tab=mine');
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  await button(page, 'Create lesson').click();
  const input = page.getByLabel('YouTube link', { exact: true });
  await input.fill('https://youtu.be.bad.example/' + fixture);
  await expect(button(page, 'Check video')).toBeDisabled();
  await check(page, 'QAblocked08');
  await expect(page.getByText(/Choose an embeddable/)).toBeVisible();
  await check(page, 'QAclip00003');
  await expect(page.getByRole('link', { name: 'At the station' })).toBeVisible();
  await expect(page.getByText(/0:01.200 – 0:31.200 · Public lesson/)).toBeVisible();
  await check(page, 'QAclip00027');
  await expect(page.getByText(/Your private lesson/)).toBeVisible();
  await page.getByLabel('From', { exact: true }).fill('0:01.200');
  await page.getByLabel('To', { exact: true }).fill('0:31.200');
  await expect(page.getByText('Clip length · 0:30')).toBeVisible();
  await expect(page.getByText(/Resets /)).toBeVisible();
  await inspectLayout(page, 'compare');
  await page.getByRole('combobox', { name: 'Language' }).selectOption('vi');
  await page.evaluate(() => { document.documentElement.style.zoom = '2'; });
  await expect(page.getByText('Độ dài đoạn · 0:30')).toBeVisible();
  await inspectLayout(page, 'zoom');
  await page.evaluate(() => { document.documentElement.style.zoom = '1'; });
  await page.locator('.language select').selectOption('en');
  await button(page, 'Create lesson').click();
  await expect(page.getByText('Lesson ready', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('link', { name: 'Choose activity' }).click();
  await expect(page.getByRole('heading', { name: 'My train ride' })).toBeVisible();
});

async function choose(page: Page, from: number) {
  await check(page, fixture);
  const submit = button(page, 'Create lesson');
  const to = page.getByLabel('To', { exact: true });
  await to.fill('12:00.001');
  await expect(submit).toBeDisabled();
  await to.fill('0:29.999');
  await expect(submit).toBeDisabled();
  await page.getByLabel('From', { exact: true }).fill(from + ':00');
  await to.fill(from + ':30');
  await expect(submit).toBeEnabled();
  await expect(page.getByText('Daily builds left · 2/2')).toBeVisible();
  return submit;
}

test('two tabs share one build, recover a dropped stream, reload and cancel without spending quota', async ({ page, context }, info) => {
  const from = ['desktop', 'laptop', 'tablet', 'phone'].indexOf(info.project.name);
  await page.goto(create);
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  const first = await choose(page, from);
  const other = await context.newPage();
  await other.goto(create);
  await button(other, 'Sign in').click();
  const second = await choose(other, from);
  await page.route('**/mine/*/stream', route => route.abort(), { times: 1 });
  const stream = page.waitForResponse(response => response.url().endsWith('/stream'));
  const submitted = [page, other].map(tab => tab.waitForResponse(response =>
    response.request().method() === 'POST' && new URL(response.url()).pathname === mine));
  await Promise.all([first.click(), second.click()]);
  const [one, two] = await Promise.all(submitted);
  expect([one.status(), two.status()]).toEqual([202, 202]);
  const { id } = await one.json();
  expect(await two.json()).toEqual({ id });
  expect(one.request().postDataJSON()).toMatchObject({ startMs: from * 60000, endMs: from * 60000 + 30000 });
  await expect(page.getByText('Reconnecting to live updates…')).toBeVisible();
  expect((await stream).status()).toBe(200);
  await expect(page.getByText('Reconnecting to live updates…')).toBeHidden();
  await other.close();
  await expect(page.getByText('Waiting in queue')).toBeVisible();
  transition(id, 'RUNNING');
  await page.reload();
  await expect(page.getByText('Preparing your lesson')).toBeVisible();
  await inspectLayout(page, 'progress');
  await page.getByRole('link', { name: 'Back to my lessons' }).click();
  await button(page, 'Create lesson').click();
  await expect(page.getByText('Daily builds left · 1/2')).toBeVisible();
  await page.getByRole('link', { name: 'Back to my lessons' }).click();
  await page.locator('a[href="/lessons/personal/' + id + '"]').click();
  await button(page, 'Cancel creation').click();
  await button(page, 'Confirm').click();
  await expect(page).toHaveURL('/lessons?tab=mine');
  await button(page, 'Create lesson').click();
  await expect(page.getByText('Daily builds left · 2/2')).toBeVisible();
});

// Only advance the disposable queue. No production worker, downloader or inference is called.
function transition(id: string, state: 'RUNNING' | 'FAILED') {
  const project = process.env.LEARNER_QA_PROJECT ?? '';
  if (!/^lyreoqa[a-f0-9]{10,16}$/.test(project) || !/^[a-f0-9-]{36}$/.test(id)) throw new Error('Missing QA fixture');
  const sql = `UPDATE background_job SET status='${state}',current_step='TRANSCRIBING',progress_percent=42,
    started_at=now(), error_code=${state === 'FAILED' ? "'NOT_ENGLISH'" : 'NULL'}
    FROM lesson_community_state c WHERE c.lesson_id='${id}' AND c.video_id='QAcreate008'
    AND background_job.id=c.active_job_id AND background_job.status='QUEUED' RETURNING c.lesson_id`;
  expect(execFileSync('docker', ['exec', project + '-postgres', 'psql', '-U', 'lyreo_qa', '-d', 'lyreo_qa',
    '-v', 'ON_ERROR_STOP=1', '-qAtc', sql], { encoding: 'utf8' }).trim()).toBe(id);
}

test('failed builds retain the clip for retry and can be removed separately', async ({ page }, info) => {
  const from = 5 + ['desktop', 'laptop', 'tablet', 'phone'].indexOf(info.project.name);
  await page.goto(create);
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  const submit = await choose(page, from);
  await submit.click();
  await expect(page.getByText('Waiting in queue')).toBeVisible();
  const path = new URL(page.url()).pathname;
  transition(path.split('/').at(-1)!, 'FAILED');
  await page.reload();
  await expect(page.getByText(/detect enough English/)).toBeVisible();
  await page.getByRole('link', { name: 'Retry' }).click();
  await expect(page.getByLabel('From', { exact: true })).toHaveValue(from + ':00');
  await expect(page.getByText('Daily builds left · 2/2')).toBeVisible();
  await page.goBack();
  await button(page, 'Delete lesson').click();
  await button(page, 'Confirm').click();
  await expect(page).toHaveURL('/lessons?tab=mine');
  await expect(page.locator('a[href="' + path + '"]')).toHaveCount(0);
  await page.goto(path);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText('Crossing the river')).toHaveCount(0);
});

test('another learner cannot open a private progress link or discover the range', async ({ page }) => {
  await page.goto('/lessons/personal/81000000-0000-4000-8000-000000000027');
  await signIn(page, process.env.LEARNER_QA_SECOND_EMAIL!);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText('My train ride')).toHaveCount(0);
  await page.goto(create);
  await check(page, 'QAclip00027');
  await expect(page.getByText('No lessons available for this link yet.')).toBeVisible();
  await expect(page.getByText(/Your private lesson/)).toHaveCount(0);
});
