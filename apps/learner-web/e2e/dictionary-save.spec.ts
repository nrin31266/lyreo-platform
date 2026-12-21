import { expect, test, type Page, type Request } from '@playwright/test';
import { button, isolatedAccounts, signIn } from './isolated';

test.use({ screenshot: 'off', video: 'off', trace: 'off' });
isolatedAccounts();

const entry = '80000000-0000-4000-8000-000000000006';
const dictionary = '/dictionary?entryId=' + entry;
const endpoint = '/api/v1/vocabulary/saved-items';
const meanings = [
  {
    lexiconSenseId: '80000000-0000-4000-8000-000000000061',
    definitionEn: 'A place to keep money.', meaningVi: 'ngân hàng',
    contextSentence: 'I put my savings in the bank.', contextTranslationVi: 'Tôi gửi tiền tiết kiệm vào ngân hàng.',
  },
  {
    lexiconSenseId: '80000000-0000-4000-8000-000000000062',
    definitionEn: 'The land beside a river.', meaningVi: 'bờ sông',
    contextSentence: 'We sat on the river bank.', contextTranslationVi: 'Chúng tôi ngồi trên bờ sông.',
  },
];
const targets = meanings.map(({ lexiconSenseId }) => ({ type: 'LEXICON_SENSE', lexiconSenseId }));

async function removeSaved(page: Page) {
  const saved = button(page, 'Saved');
  for (let count = await saved.count(); count > 0; count--) {
    await saved.first().click();
    const dialog = page.getByRole('dialog', { name: 'Remove this meaning?' });
    const deleted = page.waitForResponse(response => response.request().method() === 'DELETE'
      && new URL(response.url()).pathname.startsWith('/api/v1/vocabulary/cards/'));
    await dialog.getByRole('button', { name: 'Remove from notebook' }).click();
    expect((await deleted).status()).toBe(204);
    await expect(saved).toHaveCount(count - 1);
    await expect(dialog).toBeHidden();
  }
  await expect(button(page, 'Save meaning')).toHaveCount(2);
}

test('save each bank meaning once, reopen both cards in a single batch, then remove them', async ({ page }) => {
  const reads: Request[] = [];
  const writes: Request[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path === endpoint + '/status') reads.push(request);
    if (path === endpoint) writes.push(request);
  });
  await page.goto(dictionary);
  await signIn(page, process.env.LEARNER_QA_DICT_EMAIL!);
  const save = button(page, 'Save meaning');
  const saved = button(page, 'Saved');
  await expect(save.or(saved)).toHaveCount(2);
  expect(reads.map(request => request.postDataJSON())).toEqual([{ targets }]);
  // A previous interrupted run may have left cards in this dedicated disposable account.
  if (await saved.count()) await removeSaved(page);

  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(endpoint, async route => {
    await pending;
    await route.continue();
  }, { times: 1 });
  try {
    await save.first().dblclick();
    await expect(button(page, 'Saving…')).toBeDisabled();
  } finally {
    release();
  }
  await expect(saved).toHaveCount(1);
  await expect(save).toHaveCount(1);
  if (test.info().project.use.hasTouch) await save.tap();
  else await save.press('Enter');
  await expect(saved).toHaveCount(2);
  expect(writes).toHaveLength(2);
  for (const [index, request] of writes.entries()) {
    expect(request.method()).toBe('POST');
    expect(request.postDataJSON()).toMatchObject({
      ...meanings[index], term: 'bank', partOfSpeech: 'noun', sourceContextType: 'LEXICON', sourceContextId: entry,
    });
    expect(request.headers()['idempotency-key']).toBeTruthy();
  }
  expect(writes[0].headers()['idempotency-key']).not.toBe(writes[1].headers()['idempotency-key']);

  reads.length = 0;
  await page.reload();
  await expect(saved).toHaveCount(2, { timeout: 15000 });
  expect(reads.map(request => request.postDataJSON())).toEqual([{ targets }]);
  const batch = await reads[0].response();
  expect(batch?.status()).toBe(200);
  const { statuses } = await batch!.json();
  expect(statuses).toEqual(targets.map(target => ({ target: { ...target, sourceEntryId: null, senseIndex: null }, saved: true, cardId: expect.any(String) })));
  expect(statuses[0].cardId).not.toBe(statuses[1].cardId);
  expect(writes).toHaveLength(2);
  await removeSaved(page);
});

test('a full notebook reports the Core quota without marking a meaning saved', async ({ page }) => {
  await page.goto(dictionary);
  await signIn(page, process.env.LEARNER_QA_QUOTA_EMAIL!);
  const save = button(page, 'Save meaning');
  await expect(save).toHaveCount(2);
  const response = page.waitForResponse(endpoint);
  await save.first().click();
  const denied = await response;
  expect(denied.status()).toBe(403);
  const { code, limit } = await denied.json();
  expect(code).toBe('QUOTA_EXCEEDED');
  await expect(page.getByRole('alert')).toContainText('You’ve reached the limit for this feature.');
  await expect(page.getByText(`Your notebook can hold up to ${limit} meanings.`)).toBeVisible();
  await expect(page.getByRole('link', { name: 'View plan limits' })).toHaveAttribute('href', '/account/entitlements');
  await expect(button(page, 'Saved')).toHaveCount(0);
  await expect(save).toHaveCount(2);
});
