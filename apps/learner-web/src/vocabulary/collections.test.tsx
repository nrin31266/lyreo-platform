import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { i18n } from '@/i18n';
import { Component } from './collections';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/auth/gate', () => ({ useLearner: () => ({ api: { request } }) }));

beforeEach(async () => {
  await i18n.changeLanguage('en');
  request.mockReset().mockImplementation(async (path: string, init?: RequestInit & { idempotencyKey?: string }) => {
    if (path === '/api/v1/vocabulary/collections') return [{ id: 'col', name: 'Saved', isDefault: true, coverPreset: 'BLUE_BOOK', itemCount: 1, dueCount: 1 }];
    if (path.startsWith('/api/v1/vocabulary/collections/col/items')) return { items: [{ id: 'card', term: 'schedule', partOfSpeech: 'noun', meaningVi: 'lịch trình', definitionEn: 'a plan', contextSentence: null, srsState: 'DUE', nextReviewAt: null, collectionIds: ['col'] }], page: 0, size: 50, total: 1, hasMore: false };
    throw new Error(`unexpected ${path} ${init?.method ?? 'GET'}`);
  });
});

it('loads a collection, searches its cards and exposes remove action', async () => {
  const user = userEvent.setup();
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={['/vocabulary/collections?collection=col']}><Component /></MemoryRouter></QueryClientProvider>);
  expect(await screen.findByRole('heading', { name: 'My vocabulary collections' })).toBeVisible();
  expect(await screen.findByRole('heading', { name: 'schedule' })).toBeVisible();
  await user.type(screen.getByRole('textbox', { name: 'Search saved words' }), 'sched');
  await waitFor(() => expect(request.mock.calls.some(([path]) => String(path).includes('q=sched'))).toBe(true));
  expect(screen.getByRole('button', { name: 'Remove' })).toBeVisible();
});
