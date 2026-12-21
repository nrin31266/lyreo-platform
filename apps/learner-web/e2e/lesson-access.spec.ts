import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { isolatedAccounts, signIn } from './isolated';

isolatedAccounts();

const project = process.env.LEARNER_QA_PROJECT ?? '';
const lesson = '81000000-0000-4000-8000-000000000001';
const endpoint = '/api/v1/lessons/' + lesson;

function update(values: string) {
  if (!/^lyreoqa[a-f0-9]{10,16}$/.test(project)) throw new Error('Expected an isolated QA stack');
  const sql = `UPDATE lesson_metadata SET ${values} WHERE lesson_id='${lesson}' AND title='Morning coffee' RETURNING lesson_id`;
  const output = execFileSync('docker', ['exec', project + '-postgres', 'psql', '-U', 'lyreo_qa',
    '-d', 'lyreo_qa', '-v', 'ON_ERROR_STOP=1', '-qAtc', sql], { encoding: 'utf8' });
  expect(output.trim()).toBe(lesson);
}

test('Core withdraws access, hides a lesson, then restores it', async ({ page }) => {
  test.skip(!project || test.info().project.name !== 'desktop', 'Run once on disposable fixture');
  await page.goto('/lessons/' + lesson);
  await signIn(page, process.env.LEARNER_QA_EMAIL!);
  const title = page.getByRole('heading', { name: 'Morning coffee', exact: true });
  await expect(title).toBeVisible();
  const refresh = async (status: number) => {
    const result = page.waitForResponse(endpoint);
    await page.reload();
    expect((await result).status()).toBe(status);
    await expect(title).toBeHidden();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByText('Practice history')).toBeHidden();
  };
  try {
    update("access_mode='FEATURE',required_feature_key='lesson.plus-lessons'");
    await refresh(403);
    update("visible=false,access_mode='PUBLIC',required_feature_key=NULL");
    await refresh(404);
  } finally {
    update("visible=true,access_mode='PUBLIC',required_feature_key=NULL");
  }
  await page.reload();
  await expect(title).toBeVisible();
});
