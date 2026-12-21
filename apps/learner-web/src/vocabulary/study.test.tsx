import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { i18n } from '@/i18n';
import { Component } from './study';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/auth/gate', () => ({ useLearner: () => ({ api: { request, signal: new AbortController().signal }, me: { id: 'learner' } }) }));

const pack = { id: 'pack', titleEn: 'Basics', entryCount: 1, unitCount: 1, completedEntries: 0 };
const unit = { id: 'unit', position: 1, title: 'Greetings', entryCount: 1, completedEntries: 0, entries: [{ id: 'entry', term: 'hello', content: { senses: [{ meaningVi: 'xin chào', definitionEn: 'a greeting' }] } }] };
const deck = { packId: 'pack', unitId: 'unit', scope: 'DUE_AND_NEW', counts: { dueCount: 1, newCount: 0 }, items: [{ ...unit.entries[0], entryId: 'entry', reviewCount: 0, nextReviewAt: null }] };

beforeEach(async () => {
  await i18n.changeLanguage('en');
  request.mockReset().mockImplementation(async (path: string, init?: RequestInit & { idempotencyKey?: string }) => {
    if (path === '/api/v1/vocabulary/packs') return [pack];
    if (path === '/api/v1/vocabulary/packs/pack') return { pack, units: [{ ...unit, entries: undefined }] };
    if (path === '/api/v1/vocabulary/units/unit') return unit;
    if (path.includes('/flashcards')) return deck;
    if (path.includes('/flashcard-review')) return { reviewCount: 1 };
    throw new Error(`unexpected ${path} ${init?.method ?? 'GET'}`);
  });
});

function renderAt(entry: string) {
  return render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[entry]}><Component /></MemoryRouter></QueryClientProvider>);
}

it('loads real pack and unit data', async () => {
  const user = userEvent.setup();
  renderAt('/vocabulary');
  expect(await screen.findByRole('heading', { name: 'Vocabulary packs' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: /Basics/ }));
  expect(await screen.findByRole('heading', { name: 'Basics' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: /Unit 1/ }));
  expect(await screen.findByRole('heading', { name: 'Greetings' })).toBeVisible();
  expect(screen.getByText('hello')).toBeVisible();
});

it('flips with Space and sends a rated review with idempotency', async () => {
  const user = userEvent.setup();
  renderAt('/vocabulary?pack=pack&unit=unit&review=1');
  expect(await screen.findByRole('button', { name: 'Show answer' })).toBeVisible();
  fireEvent.keyDown(window, { code: 'Space', key: ' ' });
  expect(screen.getByText('xin chào')).toBeVisible();
  await user.keyboard('1');
  await waitFor(() => expect(request.mock.calls.some(([path]) => String(path).includes('/flashcard-review'))).toBe(true));
  const [, init] = request.mock.calls.find(([path]) => String(path).includes('/flashcard-review')) as [string, { body: string; idempotencyKey: string }];
  expect(JSON.parse(init.body)).toMatchObject({ rating: 'AGAIN', expectedReviewCount: 0 });
  expect(init.idempotencyKey).toMatch(/[0-9a-f-]{36}/);
});
