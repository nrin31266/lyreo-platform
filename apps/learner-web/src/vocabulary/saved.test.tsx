import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HttpError, type ApiClient, type ApiOptions } from '@/api/client';
import { i18n } from '@/i18n';
import type { LexiconEntry, LexiconSense } from '@/lexicon/types';
import { SavedSenses, SaveSense } from './index';
import { endpoint, readCards, saveInput } from './saved';

vi.mock('@/auth/gate', async () => ({
  useLearner: (await import('react-router-dom')).useOutletContext,
}));

const senses: LexiconSense[] = ['finance', 'river'].map((id, position) => ({
  id, itemId: 'noun', position, partOfSpeech: 'noun', definitionEn: id,
  translationVi: position ? null : 'ngân hàng', translationStatus: 'UNVERIFIED', rawGlosses: [],
  examples: [{ text: ' ' }, { text: 'A river bank.', translation: 'Một bờ sông.' }], tags: [],
  matchedQualifier: null, definitions: {}, sourceContext: {},
}));
const entry: LexiconEntry = {
  id: 'bank', headwordId: 'headword', canonicalForm: 'bank', normalizedForm: 'bank', type: 'WORD', language: 'en',
  readingModes: ['en-vi', 'en-en'], sourceMetadataJson: null, licenseText: null, items: [], forms: [],
  senses, pronunciations: [], pronunciationVariants: [], translations: [],
};

beforeEach(async () => { await i18n.changeLanguage('en'); });
afterEach(cleanup);

function setup() {
  const cards = new Map<string, string>();
  const client = new QueryClient();
  const lifetime = new AbortController();
  const request = vi.fn(async (path: string, options: ApiOptions): Promise<unknown> => {
    const input = options.body && JSON.parse(String(options.body));
    if (path === endpoint + '/status') {
      return { statuses: input.targets.map((target: { lexiconSenseId: string }) => {
        const id = target.lexiconSenseId;
        return { target, saved: cards.has(id), cardId: cards.get(id) ?? null };
      }) };
    }
    if (options.method === 'DELETE') {
      for (const [id, cardId] of cards) if (path.endsWith('/' + cardId)) cards.delete(id);
      return;
    }
    const sense = input.lexiconSenseId;
    cards.set(sense, 'card-' + sense);
    return { id: cards.get(sense), learnerId: 'learner', dedupKey: 'LEXICON_SENSE:' + sense };
  });
  const api = { signal: lifetime.signal, request };
  const show = () => render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Routes>
          <Route element={<Outlet context={{ api, me: { id: 'learner' } }} />}>
            <Route index element={<SavedSenses entry={entry}>
              {senses.map(sense => <SaveSense key={sense.id} entry={entry} sense={sense}
                context={sense.id === 'finance' ? { sentence: 'Find a bank.' } : undefined} />)}
            </SavedSenses>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const saves = () => request.mock.calls.filter(([path]) => path === endpoint).map(([, options]) => options);
  return { show, cards, api, request, saves, client, lifetime, user: userEvent.setup() };
}

const saveButtons = () => screen.findAllByRole('button', { name: 'Save meaning' });
const saved = () => screen.findByRole('button', { name: 'Saved' });

it('batches once, saves matching senses independently, and does not borrow an unrelated example translation', async () => {
  const { show, request, saves, user } = setup();
  show();
  const buttons = await saveButtons();
  expect(request).toHaveBeenCalledTimes(1);
  expect(buttons).toHaveLength(2);
  await user.dblClick(buttons[0]);
  await saved();
  expect(saves()).toHaveLength(1);
  expect(JSON.parse(String(saves()[0].body))).toEqual({
    headwordId: 'headword', lexiconSenseId: 'finance', term: 'bank', partOfSpeech: 'noun',
    definitionEn: 'finance', meaningVi: 'ngân hàng', sourceContextType: 'LEXICON',
    sourceContextId: 'bank', contextSentence: 'Find a bank.',
  });
  await user.click((await saveButtons())[0]);
  await waitFor(() => expect(screen.getAllByRole('button', { name: 'Saved' })).toHaveLength(2));
  expect(JSON.parse(String(saves()[1].body))).toMatchObject({
    lexiconSenseId: 'river', contextSentence: 'A river bank.', contextTranslationVi: 'Một bờ sông.',
  });
  expect(saves()[0].idempotencyKey).not.toBe(saves()[1].idempotencyKey);
});

it('recovers an acknowledged save after a dropped response through a read only', async () => {
  const { show, request, saves, user, cards } = setup();
  show();
  const [button] = await saveButtons();
  request.mockImplementationOnce(async () => {
    cards.set('finance', 'card-a');
    throw new HttpError(0, 'NETWORK');
  });
  await user.click(button);
  await saved();
  expect(saves()).toHaveLength(1);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('retains the idempotency key on a manual retry after reconciliation finds no card', async () => {
  const { show, request, saves, user } = setup();
  show();
  const [button] = await saveButtons();
  request.mockRejectedValueOnce(new HttpError(0, 'NETWORK'));
  await user.click(button);
  await screen.findByRole('alert');
  await user.click((await saveButtons())[0]);
  await saved();
  expect(saves()).toHaveLength(2);
  expect(saves()[0].idempotencyKey).toBeTruthy();
  expect(saves()[1].idempotencyKey).toBe(saves()[0].idempotencyKey);
});

it('shows quota and a path to the plan without marking the sense as saved', async () => {
  const { show, request, user } = setup();
  show();
  const [button] = await saveButtons();
  request.mockRejectedValueOnce(Object.assign(new HttpError(403, 'QUOTA_EXCEEDED'), { limit: 100 }));
  await user.click(button);
  await screen.findByRole('alert');
  expect(screen.getByRole('link', { name: 'View plan limits' }).getAttribute('href')).toBe('/account/entitlements');
  expect(screen.queryByRole('button', { name: 'Saved' })).toBeNull();
});

it('never removes a card without confirmation, then removes exactly that card', async () => {
  const { show, user, request, cards } = setup();
  cards.set('finance', 'one');
  show();
  await user.click(await saved());
  await user.click(within(screen.getByRole('dialog')).getByText('Cancel'));
  expect(request).toHaveBeenCalledTimes(1);
  await user.click(await saved());
  await user.click(within(screen.getByRole('dialog')).getByText('Remove from notebook'));
  await screen.findByText('Removed from notebook.');
  expect(request).toHaveBeenCalledWith('/api/v1/vocabulary/cards/one', { method: 'DELETE' });
  expect((await saveButtons())).toHaveLength(2);
});

it('rejects incomplete status instead of assuming unsaved, then permits a read retry', async () => {
  const { show, request, user } = setup();
  request.mockResolvedValueOnce({ statuses: [] });
  show();
  await screen.findByRole('alert');
  expect(screen.queryByRole('button', { name: 'Save meaning' })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await saveButtons()).toHaveLength(2);
});

it('uses bounded status requests and refuses to truncate long contexts', async () => {
  const { api, request } = setup();
  const ids = Array.from({ length: 205 }, (_, i) => String(i));
  const result = await readCards(api as unknown as ApiClient, ids, api.signal);
  expect(result.size).toBe(205);
  expect(request.mock.calls.map(([, options]) => JSON.parse(String(options.body)).targets.length)).toEqual([100, 100, 5]);
  expect(saveInput(entry, senses[0], { sentence: 'a'.repeat(1001) })).toBeNull();
});

it('does not publish an in-flight receipt when the session ends', async () => {
  const { show, request, user, lifetime, client } = setup();
  const view = show();
  const [button] = await saveButtons();
  let release!: () => void;
  request.mockImplementationOnce(() => new Promise(resolve => {
    release = () => resolve({ id: 'one', learnerId: 'learner', dedupKey: 'LEXICON_SENSE:finance' });
  }));
  await user.click(button);
  await screen.findByText('Saving…');
  view.unmount();
  lifetime.abort();
  client.clear();
  release();
  await Promise.resolve();
  expect(client.getQueryCache().getAll()).toHaveLength(0);
  expect(request).toHaveBeenCalledTimes(2);
});

it('rejects a mismatched status identity and a saved row with a missing card ID', async () => {
  const { api, request } = setup();
  const target = { type: 'LEXICON_SENSE', lexiconSenseId: 'finance' };
  request.mockResolvedValueOnce({ statuses: [{ target, saved: false, cardId: null }] });
  await expect(readCards(api as unknown as ApiClient, ['river'], api.signal)).rejects.toMatchObject({ status: 502 });
  request.mockResolvedValueOnce({ statuses: [{ target, saved: true, cardId: null }] });
  await expect(readCards(api as unknown as ApiClient, ['finance'], api.signal)).rejects.toMatchObject({ status: 502 });
});
